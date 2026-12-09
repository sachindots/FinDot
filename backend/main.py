import csv
import io
import json
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from ai_coach import generate_graph_insight, get_graph_guide
from analytics_behavior import get_behavioral_forensics
from analytics_quant import get_quant_overview, simulate_rebalance, sync_price_history
from auth import (
    create_access_token,
    get_optional_user,
    get_user_by_email,
    get_user_by_id,
    hash_password,
    verify_password,
)
from db import db_session
from iifl_connector import sync_iifl_holdings, test_iifl_connection
from ingest import bootstrap_default_files, ingest_holdings, ingest_realized
from learning_engine import (
    generate_personalized_insights,
    get_course_for_user,
    get_daily_brief,
    get_lessons_for_user,
    mark_chapter_complete,
    submit_course_quiz,
    submit_quiz,
)
from market_data import fetch_market_pulse, lookup_nse_stock, refresh_live_quotes
from parsers import detect_broker_and_preview, normalize_instrument
from sample_data import seed_starter_portfolio


@asynccontextmanager
async def lifespan(_app: FastAPI):
    bootstrap_default_files()
    yield


app = FastAPI(
    title="FinDot — Portfolio Analytics & Learning API",
    version="2.0.0",
    lifespan=lifespan,
)

_cors_raw = os.environ.get("CORS_ORIGINS", "*")
_cors_origins = [x.strip() for x in _cors_raw.split(",") if x.strip()] or ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class HoldingUpdate(BaseModel):
    purchase_date: str | None = None
    notes: str | None = None


class SimulationRequest(BaseModel):
    exclude_symbols: list[str] = []
    reallocate_to: str = "nifty"


class RegisterRequest(BaseModel):
    email: str
    name: str
    password: str
    broker_name: str = "Zerodha / Multi-Broker"
    experience_level: str = "beginner"
    load_starter: bool = True


class LoginRequest(BaseModel):
    email: str
    password: str


class AISettingsRequest(BaseModel):
    ai_provider: str = "auto"
    ai_api_key: str | None = None
    ai_base_url: str | None = None
    ai_model: str | None = None


class IIFLSettingsRequest(BaseModel):
    iifl_interactive_key: str | None = None
    iifl_interactive_secret: str | None = None
    iifl_market_key: str | None = None
    iifl_market_secret: str | None = None


class WatchlistAddRequest(BaseModel):
    symbol: str
    added_price: float | None = None
    thesis_note: str = ""


class QuizSubmitRequest(BaseModel):
    answers: list[int]


class GraphInsightRequest(BaseModel):
    chart_id: str
    force_refresh: bool = False


def _compute_triage(net_chg_pct: float, drawdown_52w: float | None, weight_pct: float) -> tuple[str, str]:
    dd = drawdown_52w if drawdown_52w is not None else 0.0
    if net_chg_pct <= -20.0 or (net_chg_pct <= -12.0 and dd <= -30.0):
        return (
            "Critical Laggard",
            f"Down {net_chg_pct:.1f}% vs cost" + (f" and {dd:.1f}% off 52W high" if drawdown_52w is not None else ""),
        )
    if net_chg_pct <= -10.0:
        return (
            "Review / Laggard",
            f"Underperforming ({net_chg_pct:.1f}% vs cost) — check thesis or tax-loss harvest",
        )
    if net_chg_pct < 0:
        return ("Watch", f"Mild loss ({net_chg_pct:.1f}% vs cost)")
    if net_chg_pct >= 25.0:
        return ("Strong Winner", f"Up +{net_chg_pct:.1f}% — consider trailing stop or partial booking")
    if weight_pct >= 6.0:
        return ("Core Holding", f"High conviction weight ({weight_pct:.1f}% of portfolio)")
    return ("Healthy", f"Positive return (+{net_chg_pct:.1f}%)")


def _get_enriched_holdings(owner_id: int = 1) -> list[dict[str, Any]]:
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT
                h.*,
                q.ltp AS live_ltp,
                q.prev_close,
                q.day_change,
                q.day_change_pct,
                q.day_high,
                q.day_low,
                q.volume,
                q.week52_high,
                q.week52_low,
                q.drawdown_from_52w_pct,
                q.sector,
                q.industry,
                q.market_cap,
                q.pe_ratio,
                q.company_name,
                q.source AS quote_source,
                q.fetched_at AS quote_fetched_at
            FROM holdings h
            LEFT JOIN market_quotes q ON h.symbol = q.symbol
            WHERE h.owner_id = ?
            ORDER BY h.invested_value DESC
            """,
            (owner_id,),
        ).fetchall()

    items: list[dict[str, Any]] = []
    total_current = 0.0
    for r in rows:
        d = dict(r)
        ltp = d["live_ltp"] if d["live_ltp"] is not None else d["snapshot_ltp"]
        qty = d["qty"]
        invested = d["invested_value"]
        current_val = ltp * qty
        total_current += current_val
        net_pnl = current_val - invested
        net_chg_pct = (net_pnl / invested * 100.0) if invested else 0.0
        day_chg_unit = d["day_change"] if d["day_change"] is not None else (d["snapshot_day_pnl"] / qty if qty else 0.0)
        day_pnl = day_chg_unit * qty
        day_chg_pct = d["day_change_pct"] if d["day_change_pct"] is not None else d["snapshot_day_chg_pct"]
        since_snapshot = current_val - d["snapshot_current_value"]

        items.append(
            {
                "id": d["id"],
                "instrument": d["instrument"],
                "symbol": d["symbol"],
                "series": d["series"],
                "yahoo_symbol": d["yahoo_symbol"],
                "company_name": d["company_name"] or d["symbol"],
                "sector": d["sector"] or ("InvIT / Infrastructure" if d["series"] == "IV" else "Other"),
                "industry": d["industry"] or "",
                "qty": qty,
                "avg_price": round(d["avg_price"], 2),
                "snapshot_ltp": round(d["snapshot_ltp"], 2),
                "ltp": round(ltp, 2),
                "invested_value": round(invested, 2),
                "current_value": round(current_val, 2),
                "net_pnl": round(net_pnl, 2),
                "net_chg_pct": round(net_chg_pct, 2),
                "day_pnl": round(day_pnl, 2),
                "day_chg_pct": round(day_chg_pct, 2),
                "since_snapshot_pnl": round(since_snapshot, 2),
                "week52_high": round(d["week52_high"], 2) if d["week52_high"] is not None else None,
                "week52_low": round(d["week52_low"], 2) if d["week52_low"] is not None else None,
                "drawdown_from_52w_pct": round(d["drawdown_from_52w_pct"], 2)
                if d["drawdown_from_52w_pct"] is not None
                else None,
                "pe_ratio": round(d["pe_ratio"], 2) if d["pe_ratio"] is not None else None,
                "market_cap": d["market_cap"],
                "volume": d["volume"],
                "purchase_date": d["purchase_date"],
                "notes": d["notes"] or "",
                "quote_source": d["quote_source"] or "snapshot",
                "quote_fetched_at": d["quote_fetched_at"],
            }
        )

    for item in items:
        weight = (item["current_value"] / total_current * 100.0) if total_current else 0.0
        item["weight_pct"] = round(weight, 2)
        status, reason = _compute_triage(item["net_chg_pct"], item["drawdown_from_52w_pct"], weight)
        item["triage_status"] = status
        item["triage_reason"] = reason

    return items


# ---------------------------------------------------------------------------
# Auth Endpoints
# ---------------------------------------------------------------------------

@app.post("/api/auth/register")
def auth_register(payload: RegisterRequest):
    email = payload.email.strip().lower()
    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="Valid email is required")
    if len(payload.password) < 4:
        raise HTTPException(status_code=400, detail="Password must be at least 4 characters")
    if get_user_by_email(email):
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    pw_hash = hash_password(payload.password)
    with db_session() as conn:
        cur = conn.execute(
            """
            INSERT INTO users (email, name, password_hash, broker_name, experience_level, is_demo)
            VALUES (?, ?, ?, ?, ?, 0)
            """,
            (email, payload.name.strip() or email.split("@")[0], pw_hash, payload.broker_name, payload.experience_level),
        )
        new_uid = cur.lastrowid
        conn.execute("INSERT OR IGNORE INTO user_settings (user_id) VALUES (?)", (new_uid,))

    if payload.load_starter:
        seed_starter_portfolio(new_uid)

    user = get_user_by_id(new_uid)
    token = create_access_token(user)
    return {"token": token, "user": user}


@app.post("/api/auth/login")
def auth_login(payload: LoginRequest):
    existing = get_user_by_email(payload.email)
    if not existing or not verify_password(payload.password, existing["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    user = get_user_by_id(existing["id"])
    token = create_access_token(user)
    return {"token": token, "user": user}


@app.post("/api/auth/demo-login")
def auth_demo_login():
    demo = get_user_by_email("demo@ssfa.app")
    if not demo:
        raise HTTPException(status_code=404, detail="Demo account unavailable")
    with db_session() as conn:
        cnt = conn.execute("SELECT COUNT(*) FROM holdings WHERE owner_id = ?", (demo["id"],)).fetchone()[0]
    if cnt == 0:
        seed_starter_portfolio(demo["id"])
    user = get_user_by_id(demo["id"])
    token = create_access_token(user)
    return {"token": token, "user": user}


@app.get("/api/auth/me")
def auth_me(user: dict[str, Any] = Depends(get_optional_user)):
    return {"user": user}


# ---------------------------------------------------------------------------
# Settings & IIFL XTS Connector
# ---------------------------------------------------------------------------

@app.get("/api/settings")
def get_settings(user: dict[str, Any] = Depends(get_optional_user)):
    with db_session() as conn:
        row = conn.execute("SELECT * FROM user_settings WHERE user_id = ?", (user["id"],)).fetchone()
    cfg = dict(row) if row else {}
    return {
        "ai_provider": cfg.get("ai_provider") or "auto",
        "ai_base_url": cfg.get("ai_base_url") or "",
        "ai_model": cfg.get("ai_model") or "",
        "has_ai_key": bool(cfg.get("ai_api_key")),
        "has_iifl_interactive": bool(cfg.get("iifl_interactive_key") and cfg.get("iifl_interactive_secret")),
        "has_iifl_market": bool(cfg.get("iifl_market_key") and cfg.get("iifl_market_secret")),
    }


@app.put("/api/settings/ai")
def save_ai_settings(payload: AISettingsRequest, user: dict[str, Any] = Depends(get_optional_user)):
    with db_session() as conn:
        conn.execute("INSERT OR IGNORE INTO user_settings (user_id) VALUES (?)", (user["id"],))
        existing = conn.execute("SELECT ai_api_key FROM user_settings WHERE user_id = ?", (user["id"],)).fetchone()
        new_key = payload.ai_api_key.strip() if payload.ai_api_key else (existing["ai_api_key"] if existing else None)
        conn.execute(
            """
            UPDATE user_settings
            SET ai_provider = ?, ai_api_key = ?, ai_base_url = ?, ai_model = ?, updated_at = CURRENT_TIMESTAMP
            WHERE user_id = ?
            """,
            (
                payload.ai_provider.strip().lower(),
                new_key,
                (payload.ai_base_url or "").strip() or None,
                (payload.ai_model or "").strip() or None,
                user["id"],
            ),
        )
    return {"status": "saved", "ai_provider": payload.ai_provider}


@app.put("/api/settings/iifl")
def save_iifl_settings(payload: IIFLSettingsRequest, user: dict[str, Any] = Depends(get_optional_user)):
    with db_session() as conn:
        conn.execute("INSERT OR IGNORE INTO user_settings (user_id) VALUES (?)", (user["id"],))
        cur = conn.execute("SELECT * FROM user_settings WHERE user_id = ?", (user["id"],)).fetchone()
        conn.execute(
            """
            UPDATE user_settings
            SET iifl_interactive_key = ?, iifl_interactive_secret = ?,
                iifl_market_key = ?, iifl_market_secret = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE user_id = ?
            """,
            (
                (payload.iifl_interactive_key or "").strip() or cur["iifl_interactive_key"],
                (payload.iifl_interactive_secret or "").strip() or cur["iifl_interactive_secret"],
                (payload.iifl_market_key or "").strip() or cur["iifl_market_key"],
                (payload.iifl_market_secret or "").strip() or cur["iifl_market_secret"],
                user["id"],
            ),
        )
    return {"status": "saved"}


@app.post("/api/iifl/test")
def api_iifl_test(user: dict[str, Any] = Depends(get_optional_user)):
    with db_session() as conn:
        cfg = conn.execute("SELECT * FROM user_settings WHERE user_id = ?", (user["id"],)).fetchone()
    if not cfg:
        return test_iifl_connection(None, None)
    return test_iifl_connection(
        cfg["iifl_interactive_key"],
        cfg["iifl_interactive_secret"],
        cfg["iifl_market_key"],
        cfg["iifl_market_secret"],
    )


@app.post("/api/iifl/sync")
def api_iifl_sync(user: dict[str, Any] = Depends(get_optional_user)):
    with db_session() as conn:
        cfg = conn.execute("SELECT * FROM user_settings WHERE user_id = ?", (user["id"],)).fetchone()
    if not cfg:
        raise HTTPException(status_code=400, detail="Configure IIFL XTS API keys in Settings first.")
    res = sync_iifl_holdings(
        user["id"],
        cfg["iifl_interactive_key"] or "",
        cfg["iifl_interactive_secret"] or "",
    )
    if not res["ok"]:
        raise HTTPException(status_code=400, detail=res["message"])
    refresh_live_quotes(include_metadata=False, owner_id=user["id"])
    return res


# ---------------------------------------------------------------------------
# Portfolio & Health Endpoints (Scoped by owner_id)
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health(user: dict[str, Any] = Depends(get_optional_user)):
    with db_session() as conn:
        meta = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM app_meta").fetchall()}
        h_cnt = conn.execute("SELECT COUNT(*) FROM holdings WHERE owner_id = ?", (user["id"],)).fetchone()[0]
        r_cnt = conn.execute("SELECT COUNT(*) FROM realized_trades WHERE owner_id = ?", (user["id"],)).fetchone()[0]
    return {"status": "ok", "user": user, "holdings_count": h_cnt, "realized_trades_count": r_cnt, "meta": meta}


@app.get("/api/portfolio/summary")
def portfolio_summary(user: dict[str, Any] = Depends(get_optional_user)):
    owner_id = user["id"]
    items = _get_enriched_holdings(owner_id)
    total_invested = sum(x["invested_value"] for x in items)
    total_current = sum(x["current_value"] for x in items)
    total_unrealized = total_current - total_invested
    total_unrealized_pct = (total_unrealized / total_invested * 100.0) if total_invested else 0.0
    total_day_pnl = sum(x["day_pnl"] for x in items)
    prev_total = total_current - total_day_pnl
    total_day_pct = (total_day_pnl / prev_total * 100.0) if prev_total else 0.0
    snapshot_total = sum(x["current_value"] - x["since_snapshot_pnl"] for x in items)
    since_snapshot_delta = total_current - snapshot_total

    winners = [x for x in items if x["net_pnl"] > 0]
    losers = [x for x in items if x["net_pnl"] < 0]

    sector_map: dict[str, dict[str, Any]] = {}
    for x in items:
        sec = x["sector"]
        if sec not in sector_map:
            sector_map[sec] = {
                "sector": sec,
                "count": 0,
                "invested": 0.0,
                "current_value": 0.0,
                "net_pnl": 0.0,
            }
        sector_map[sec]["count"] += 1
        sector_map[sec]["invested"] += x["invested_value"]
        sector_map[sec]["current_value"] += x["current_value"]
        sector_map[sec]["net_pnl"] += x["net_pnl"]

    sectors = []
    for s in sector_map.values():
        s["weight_pct"] = round((s["current_value"] / total_current * 100.0) if total_current else 0.0, 2)
        s["net_chg_pct"] = round((s["net_pnl"] / s["invested"] * 100.0) if s["invested"] else 0.0, 2)
        s["invested"] = round(s["invested"], 2)
        s["current_value"] = round(s["current_value"], 2)
        s["net_pnl"] = round(s["net_pnl"], 2)
        sectors.append(s)
    sectors.sort(key=lambda x: x["current_value"], reverse=True)

    with db_session() as conn:
        r_row = conn.execute(
            """
            SELECT
                COALESCE(SUM(total_pl), 0) AS realized_pl,
                COALESCE(SUM(st_pl), 0) AS st_pl,
                COALESCE(SUM(lt_pl), 0) AS lt_pl
            FROM realized_trades
            WHERE owner_id = ?
            """,
            (owner_id,),
        ).fetchone()
        charges_total = conn.execute(
            "SELECT COALESCE(SUM(amount), 0) FROM charges_summary WHERE owner_id = ?",
            (owner_id,),
        ).fetchone()[0]
        bench = conn.execute("SELECT * FROM benchmark_quotes WHERE symbol='^NSEI'").fetchone()
        meta = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM app_meta").fetchall()}

    realized_pl = float(r_row["realized_pl"])

    return {
        "kpis": {
            "holdings_count": len(items),
            "winners_count": len(winners),
            "losers_count": len(losers),
            "total_invested": round(total_invested, 2),
            "total_current_value": round(total_current, 2),
            "unrealized_pnl": round(total_unrealized, 2),
            "unrealized_pnl_pct": round(total_unrealized_pct, 2),
            "day_pnl": round(total_day_pnl, 2),
            "day_pnl_pct": round(total_day_pct, 2),
            "since_snapshot_delta": round(since_snapshot_delta, 2),
            "realized_pnl": round(realized_pl, 2),
            "realized_st_pnl": round(float(r_row["st_pl"]), 2),
            "realized_lt_pnl": round(float(r_row["lt_pl"]), 2),
            "total_charges": round(float(charges_total), 2),
            "combined_all_time_pnl": round(realized_pl + total_unrealized, 2),
        },
        "benchmark": dict(bench) if bench else None,
        "sectors": sectors,
        "top_winners": sorted(items, key=lambda x: x["net_pnl"], reverse=True)[:5],
        "top_losers": sorted(items, key=lambda x: x["net_pnl"])[:5],
        "meta": meta,
    }


@app.get("/api/holdings")
def list_holdings(user: dict[str, Any] = Depends(get_optional_user)):
    return {"items": _get_enriched_holdings(user["id"])}


@app.patch("/api/holdings/{instrument}")
def update_holding(
    instrument: str,
    payload: HoldingUpdate,
    user: dict[str, Any] = Depends(get_optional_user),
):
    inst = instrument.strip().upper()
    with db_session() as conn:
        row = conn.execute(
            "SELECT id FROM holdings WHERE owner_id = ? AND instrument = ?",
            (user["id"], inst),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"Holding {inst} not found")
        conn.execute(
            "UPDATE holdings SET purchase_date = ?, notes = ? WHERE owner_id = ? AND instrument = ?",
            (payload.purchase_date, payload.notes, user["id"], inst),
        )
    return {"status": "updated", "instrument": inst}


@app.get("/api/laggards")
def laggards_triage(user: dict[str, Any] = Depends(get_optional_user)):
    items = _get_enriched_holdings(user["id"])
    critical = [x for x in items if x["triage_status"] == "Critical Laggard"]
    review = [x for x in items if x["triage_status"] == "Review / Laggard"]
    watch = [x for x in items if x["triage_status"] == "Watch"]
    deep_drawdown = sorted(
        [x for x in items if (x["drawdown_from_52w_pct"] or 0) <= -20.0],
        key=lambda x: x["drawdown_from_52w_pct"] or 0,
    )
    concentration_heavy = sorted(
        [x for x in items if x["weight_pct"] >= 5.0],
        key=lambda x: x["weight_pct"],
        reverse=True,
    )
    tiny_tail = sorted(
        [x for x in items if x["weight_pct"] < 1.0],
        key=lambda x: x["weight_pct"],
    )
    total_loser_drag = round(sum(x["net_pnl"] for x in items if x["net_pnl"] < 0), 2)
    total_winner_gain = round(sum(x["net_pnl"] for x in items if x["net_pnl"] > 0), 2)

    return {
        "summary": {
            "critical_count": len(critical),
            "review_count": len(review),
            "watch_count": len(watch),
            "deep_drawdown_count": len(deep_drawdown),
            "total_loser_drag": total_loser_drag,
            "total_winner_gain": total_winner_gain,
            "tiny_tail_count": len(tiny_tail),
        },
        "critical": sorted(critical, key=lambda x: x["net_pnl"]),
        "review": sorted(review, key=lambda x: x["net_pnl"]),
        "deep_drawdown": deep_drawdown,
        "concentration_heavy": concentration_heavy,
        "tiny_tail": tiny_tail,
    }


@app.get("/api/realized")
def realized_analytics(
    search: str = Query(default="", max_length=60),
    user: dict[str, Any] = Depends(get_optional_user),
):
    owner_id = user["id"]
    with db_session() as conn:
        trades = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM realized_trades WHERE owner_id = ? ORDER BY sell_date DESC, id DESC",
                (owner_id,),
            ).fetchall()
        ]
        charges = [
            dict(r)
            for r in conn.execute(
                "SELECT charge_type, amount FROM charges_summary WHERE owner_id = ?",
                (owner_id,),
            ).fetchall()
        ]

    total_pl = sum(t["total_pl"] for t in trades)
    st_pl = sum(t["st_pl"] for t in trades)
    lt_pl = sum(t["lt_pl"] for t in trades)
    win_trades = [t for t in trades if t["total_pl"] > 0]
    loss_trades = [t for t in trades if t["total_pl"] < 0]
    valid_days = [t["holding_days"] for t in trades if t["holding_days"] is not None]
    avg_days = (sum(valid_days) / len(valid_days)) if valid_days else 0.0

    yearly_map: dict[str, dict[str, Any]] = {}
    for t in trades:
        yr = (t["sell_date"] or "Unknown")[:4]
        if yr not in yearly_map:
            yearly_map[yr] = {"year": yr, "total_pl": 0.0, "st_pl": 0.0, "lt_pl": 0.0, "trades": 0}
        yearly_map[yr]["total_pl"] += t["total_pl"]
        yearly_map[yr]["st_pl"] += t["st_pl"]
        yearly_map[yr]["lt_pl"] += t["lt_pl"]
        yearly_map[yr]["trades"] += 1
    yearly = sorted(
        [
            {
                "year": v["year"],
                "total_pl": round(v["total_pl"], 2),
                "st_pl": round(v["st_pl"], 2),
                "lt_pl": round(v["lt_pl"], 2),
                "trades": v["trades"],
            }
            for v in yearly_map.values()
        ],
        key=lambda x: x["year"],
    )

    scrip_map: dict[str, dict[str, Any]] = {}
    for t in trades:
        s = t["scrip_name"]
        if s not in scrip_map:
            scrip_map[s] = {"scrip_name": s, "total_pl": 0.0, "trades": 0, "buy_value": 0.0, "sell_value": 0.0}
        scrip_map[s]["total_pl"] += t["total_pl"]
        scrip_map[s]["trades"] += 1
        scrip_map[s]["buy_value"] += t["buy_value"]
        scrip_map[s]["sell_value"] += t["sell_value"]
    scrip_list = [
        {
            "scrip_name": v["scrip_name"],
            "total_pl": round(v["total_pl"], 2),
            "trades": v["trades"],
            "buy_value": round(v["buy_value"], 2),
            "sell_value": round(v["sell_value"], 2),
        }
        for v in scrip_map.values()
    ]

    filtered = trades
    if search.strip():
        q = search.strip().lower()
        filtered = [t for t in trades if q in t["scrip_name"].lower() or q in (t["isin"] or "").lower()]

    return {
        "summary": {
            "total_trades": len(trades),
            "unique_scrips": len(scrip_map),
            "total_pl": round(total_pl, 2),
            "st_pl": round(st_pl, 2),
            "lt_pl": round(lt_pl, 2),
            "win_trades": len(win_trades),
            "loss_trades": len(loss_trades),
            "win_rate_pct": round((len(win_trades) / len(trades) * 100.0) if trades else 0.0, 2),
            "avg_holding_days": round(avg_days, 1),
            "total_charges": round(sum(c["amount"] for c in charges), 2),
        },
        "charges": charges,
        "yearly": yearly,
        "top_winners": sorted(scrip_list, key=lambda x: x["total_pl"], reverse=True)[:8],
        "top_losers": sorted(scrip_list, key=lambda x: x["total_pl"])[:8],
        "trades": filtered[:250],
    }


@app.post("/api/refresh")
def trigger_refresh(
    include_metadata: bool = Query(default=False),
    user: dict[str, Any] = Depends(get_optional_user),
):
    return refresh_live_quotes(include_metadata=include_metadata, owner_id=user["id"])


# ---------------------------------------------------------------------------
# Multi-Broker Import & Legacy Upload Endpoints
# ---------------------------------------------------------------------------

@app.post("/api/import/preview")
async def import_preview(file: UploadFile = File(...)):
    content = await file.read()
    preview = detect_broker_and_preview(content, file.filename or "holdings.csv")
    if preview["total_rows"] == 0 and not preview["headers"]:
        raise HTTPException(status_code=400, detail="Could not detect tabular rows in file.")
    return preview


@app.post("/api/import/commit")
async def import_commit(
    file: UploadFile = File(...),
    broker_hint: str = Form(default="generic"),
    column_map: str = Form(default="{}"),
    user: dict[str, Any] = Depends(get_optional_user),
):
    content = await file.read()
    try:
        cmap = json.loads(column_map) if column_map else {}
    except Exception:
        cmap = {}
    count = ingest_holdings(
        content,
        owner_id=user["id"],
        broker_hint=broker_hint,
        column_map=cmap,
        filename=file.filename or "holdings.csv",
    )
    if count == 0:
        raise HTTPException(status_code=400, detail="No valid holdings rows matched the selected columns.")
    refresh_res = refresh_live_quotes(include_metadata=True, owner_id=user["id"])
    return {"imported_holdings": count, "broker": broker_hint, "refresh": refresh_res}


@app.post("/api/import/starter")
def import_starter(user: dict[str, Any] = Depends(get_optional_user)):
    res = seed_starter_portfolio(user["id"])
    refresh_live_quotes(include_metadata=True, owner_id=user["id"])
    return {"status": "seeded", **res}


@app.post("/api/upload/holdings")
async def upload_holdings(
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(get_optional_user),
):
    content = await file.read()
    count = ingest_holdings(content, owner_id=user["id"], filename=file.filename or "holdings.csv")
    if count == 0:
        raise HTTPException(status_code=400, detail="No valid holdings rows found in file.")
    refresh_res = refresh_live_quotes(include_metadata=False, owner_id=user["id"])
    return {"imported_holdings": count, "refresh": refresh_res}


@app.post("/api/upload/realized")
async def upload_realized(
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(get_optional_user),
):
    content = await file.read()
    res = ingest_realized(content, owner_id=user["id"])
    if res["trades_count"] == 0:
        raise HTTPException(status_code=400, detail="No realized trades found in Excel file.")
    return res


# ---------------------------------------------------------------------------
# Quant & Behavioral Endpoints (Scoped by owner_id)
# ---------------------------------------------------------------------------

@app.get("/api/analytics/quant")
def analytics_quant(user: dict[str, Any] = Depends(get_optional_user)):
    return get_quant_overview(owner_id=user["id"])


@app.get("/api/analytics/behavior")
def analytics_behavior(user: dict[str, Any] = Depends(get_optional_user)):
    return get_behavioral_forensics(owner_id=user["id"])


@app.post("/api/analytics/simulate")
def analytics_simulate(
    payload: SimulationRequest,
    user: dict[str, Any] = Depends(get_optional_user),
):
    return simulate_rebalance(payload.exclude_symbols, payload.reallocate_to, owner_id=user["id"])


@app.post("/api/analytics/sync-history")
def analytics_sync_history(user: dict[str, Any] = Depends(get_optional_user)):
    return sync_price_history(force=True, owner_id=user["id"])


# ---------------------------------------------------------------------------
# Market Pulse, Stock Explorer & Watchlist
# ---------------------------------------------------------------------------

@app.get("/api/market/pulse")
def market_pulse(refresh: bool = Query(default=False)):
    return fetch_market_pulse(force_refresh=refresh)


@app.get("/api/market/explore/{symbol}")
def market_explore(symbol: str):
    return lookup_nse_stock(symbol)


@app.get("/api/watchlist")
def list_watchlist(user: dict[str, Any] = Depends(get_optional_user)):
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT w.*, q.ltp, q.day_change_pct, q.sector, q.drawdown_from_52w_pct
            FROM watchlist w
            LEFT JOIN market_quotes q ON w.symbol = q.symbol
            WHERE w.user_id = ?
            ORDER BY w.created_at DESC
            """,
            (user["id"],),
        ).fetchall()
    return {"items": [dict(r) for r in rows]}


@app.post("/api/watchlist")
def add_watchlist(
    payload: WatchlistAddRequest,
    user: dict[str, Any] = Depends(get_optional_user),
):
    symbol, _series, yahoo_sym = normalize_instrument(payload.symbol)
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO watchlist (user_id, symbol, yahoo_symbol, added_price, thesis_note)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_id, symbol) DO UPDATE SET
                thesis_note = excluded.thesis_note,
                added_price = COALESCE(excluded.added_price, watchlist.added_price)
            """,
            (user["id"], symbol, yahoo_sym, payload.added_price, payload.thesis_note),
        )
    return {"status": "saved", "symbol": symbol}


@app.delete("/api/watchlist/{symbol}")
def remove_watchlist(symbol: str, user: dict[str, Any] = Depends(get_optional_user)):
    clean, _, _ = normalize_instrument(symbol)
    with db_session() as conn:
        conn.execute("DELETE FROM watchlist WHERE user_id = ? AND symbol = ?", (user["id"], clean))
    return {"status": "deleted", "symbol": clean}


# ---------------------------------------------------------------------------
# Personalized Brief, Insights, Lessons & AI Graph Coach
# ---------------------------------------------------------------------------

@app.get("/api/brief/today")
def brief_today(user: dict[str, Any] = Depends(get_optional_user)):
    return get_daily_brief(owner_id=user["id"])


@app.get("/api/insights")
def list_insights(user: dict[str, Any] = Depends(get_optional_user)):
    return {"items": generate_personalized_insights(owner_id=user["id"])}


@app.post("/api/insights/{insight_id}/read")
def mark_insight_read(insight_id: int, user: dict[str, Any] = Depends(get_optional_user)):
    with db_session() as conn:
        conn.execute(
            "UPDATE insights_feed SET is_read = 1 WHERE id = ? AND user_id = ?",
            (insight_id, user["id"]),
        )
    return {"status": "read", "id": insight_id}


@app.get("/api/lessons")
def list_lessons(user: dict[str, Any] = Depends(get_optional_user)):
    return get_lessons_for_user(owner_id=user["id"])


@app.post("/api/lessons/{lesson_id}/quiz")
def submit_lesson_quiz(
    lesson_id: str,
    payload: QuizSubmitRequest,
    user: dict[str, Any] = Depends(get_optional_user),
):
    try:
        return submit_quiz(user["id"], lesson_id, payload.answers)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/course")
def get_course(user: dict[str, Any] = Depends(get_optional_user)):
    return get_course_for_user(owner_id=user["id"])


@app.post("/api/course/{chapter_id}/complete")
def complete_course_chapter(
    chapter_id: str,
    user: dict[str, Any] = Depends(get_optional_user),
):
    try:
        return mark_chapter_complete(user["id"], chapter_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/course/{chapter_id}/quiz")
def submit_course_chapter_quiz(
    chapter_id: str,
    payload: QuizSubmitRequest,
    user: dict[str, Any] = Depends(get_optional_user),
):
    try:
        return submit_course_quiz(user["id"], chapter_id, payload.answers)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/ai/graph-guide/{chart_id}")
def ai_graph_guide(chart_id: str):
    return get_graph_guide(chart_id)


@app.post("/api/ai/graph-insight")
def ai_graph_insight(
    payload: GraphInsightRequest,
    user: dict[str, Any] = Depends(get_optional_user),
):
    return generate_graph_insight(
        owner_id=user["id"],
        chart_id=payload.chart_id,
        force_refresh=payload.force_refresh,
    )


# ---------------------------------------------------------------------------
# Power BI Export
# ---------------------------------------------------------------------------

@app.get("/api/export/powerbi.csv")
def export_powerbi_csv(user: dict[str, Any] = Depends(get_optional_user)):
    items = _get_enriched_holdings(user["id"])
    buf = io.StringIO()
    fields = [
        "instrument",
        "symbol",
        "company_name",
        "sector",
        "industry",
        "qty",
        "avg_price",
        "ltp",
        "invested_value",
        "current_value",
        "net_pnl",
        "net_chg_pct",
        "day_pnl",
        "day_chg_pct",
        "weight_pct",
        "week52_high",
        "week52_low",
        "drawdown_from_52w_pct",
        "pe_ratio",
        "purchase_date",
        "triage_status",
        "triage_reason",
        "quote_source",
        "quote_fetched_at",
    ]
    writer = csv.DictWriter(buf, fieldnames=fields)
    writer.writeheader()
    for item in items:
        writer.writerow({k: item.get(k) for k in fields})
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=findot_portfolio_powerbi.csv"},
    )


# Serve built React SPA when deployed as a single container/service
_FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if _FRONTEND_DIST.is_dir():
    _assets_dir = _FRONTEND_DIST / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API route not found")
        candidate = _FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(_FRONTEND_DIST / "index.html")
