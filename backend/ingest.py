import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from db import DATA_DIR, db_session, init_db
from parsers import parse_iifl_realized_xlsx, parse_universal_holdings
from sample_data import seed_starter_portfolio


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def ingest_holdings(
    source: Path | bytes | str,
    owner_id: int = 1,
    broker_hint: str | None = None,
    column_map: dict[str, str] | None = None,
    filename: str = "holdings.csv",
) -> int:
    rows = parse_universal_holdings(
        source,
        filename=filename,
        broker_hint=broker_hint,
        column_map=column_map,
    )
    if not rows:
        return 0
    now = _now_iso()
    with db_session() as conn:
        existing = {
            r["instrument"]: (r["purchase_date"], r["notes"])
            for r in conn.execute(
                "SELECT instrument, purchase_date, notes FROM holdings WHERE owner_id = ?",
                (owner_id,),
            ).fetchall()
        }
        conn.execute("DELETE FROM holdings WHERE owner_id = ?", (owner_id,))
        for r in rows:
            prev_date, prev_notes = existing.get(r["instrument"], (None, None))
            purchase_date = r["purchase_date"] or prev_date
            conn.execute(
                """
                INSERT INTO holdings (
                    owner_id, user_id, instrument, symbol, series, yahoo_symbol,
                    qty, avg_price, snapshot_ltp, invested_value,
                    snapshot_current_value, snapshot_day_pnl, snapshot_day_chg_pct,
                    snapshot_net_pnl, snapshot_net_chg_pct, purchase_date, notes, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    owner_id,
                    r["user_id"],
                    r["instrument"],
                    r["symbol"],
                    r["series"],
                    r["yahoo_symbol"],
                    r["qty"],
                    r["avg_price"],
                    r["snapshot_ltp"],
                    r["invested_value"],
                    r["snapshot_current_value"],
                    r["snapshot_day_pnl"],
                    r["snapshot_day_chg_pct"],
                    r["snapshot_net_pnl"],
                    r["snapshot_net_chg_pct"],
                    purchase_date,
                    prev_notes,
                    now,
                ),
            )
            conn.execute(
                """
                INSERT OR IGNORE INTO market_quotes (
                    symbol, yahoo_symbol, ltp, prev_close, day_change, day_change_pct,
                    source, fetched_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'snapshot', ?)
                """,
                (
                    r["symbol"],
                    r["yahoo_symbol"],
                    r["snapshot_ltp"],
                    r["snapshot_ltp"] - (r["snapshot_day_pnl"] / r["qty"] if r["qty"] else 0),
                    (r["snapshot_day_pnl"] / r["qty"] if r["qty"] else 0),
                    r["snapshot_day_chg_pct"],
                    now,
                ),
            )
        conn.execute(
            "INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES (?, ?, ?)",
            (f"holdings_imported_at_u{owner_id}", now, now),
        )
        if owner_id == 1:
            conn.execute(
                "INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('holdings_imported_at', ?, ?)",
                (now, now),
            )
    return len(rows)


def ingest_realized(source: Path | bytes, owner_id: int = 1) -> dict[str, Any]:
    trades, charges, meta = parse_iifl_realized_xlsx(source)
    now = _now_iso()
    with db_session() as conn:
        conn.execute("DELETE FROM realized_trades WHERE owner_id = ?", (owner_id,))
        for t in trades:
            conn.execute(
                """
                INSERT INTO realized_trades (
                    owner_id, scrip_name, isin, qty, buy_date, sell_date,
                    buy_avg_rate, buy_charges, buy_value,
                    sell_avg_rate, sell_charges, sell_value,
                    lt_pl, st_pl, intraday_pl, tax_exempt_pl, total_pl, holding_days
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    owner_id,
                    t["scrip_name"],
                    t["isin"],
                    t["qty"],
                    t["buy_date"],
                    t["sell_date"],
                    t["buy_avg_rate"],
                    t["buy_charges"],
                    t["buy_value"],
                    t["sell_avg_rate"],
                    t["sell_charges"],
                    t["sell_value"],
                    t["lt_pl"],
                    t["st_pl"],
                    t["intraday_pl"],
                    t["tax_exempt_pl"],
                    t["total_pl"],
                    t["holding_days"],
                ),
            )
        conn.execute("DELETE FROM charges_summary WHERE owner_id = ?", (owner_id,))
        for c in charges:
            conn.execute(
                "INSERT INTO charges_summary (owner_id, charge_type, amount) VALUES (?, ?, ?)",
                (owner_id, c["charge_type"], c["amount"]),
            )
        if owner_id == 1:
            for k, v in meta.items():
                conn.execute(
                    "INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES (?, ?, ?)",
                    (k, v, now),
                )
            conn.execute(
                "INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('realized_imported_at', ?, ?)",
                (now, now),
            )
    return {"trades_count": len(trades), "charges_count": len(charges)}


def bootstrap_default_files() -> dict[str, Any]:
    init_db()
    result: dict[str, Any] = {"holdings": 0, "realized_trades": 0, "demo_seeded": False}
    with db_session() as conn:
        h_count = conn.execute("SELECT COUNT(*) FROM holdings WHERE owner_id = 1").fetchone()[0]
        r_count = conn.execute("SELECT COUNT(*) FROM realized_trades WHERE owner_id = 1").fetchone()[0]
        demo_row = conn.execute("SELECT id FROM users WHERE email = 'demo@ssfa.app'").fetchone()
        demo_id = demo_row["id"] if demo_row else None
        demo_h = (
            conn.execute("SELECT COUNT(*) FROM holdings WHERE owner_id = ?", (demo_id,)).fetchone()[0]
            if demo_id
            else 0
        )

    public_demo = os.environ.get("PUBLIC_DEMO_MODE", "").lower() == "true"

    holdings_file = DATA_DIR / "holdings.csv"
    if not public_demo and h_count == 0 and holdings_file.exists():
        result["holdings"] = ingest_holdings(holdings_file, owner_id=1, broker_hint="iifl")
    else:
        result["holdings"] = h_count

    if not public_demo and r_count == 0:
        xlsx_files = sorted(DATA_DIR.glob("GL_Summary_*.xlsx"))
        if xlsx_files:
            res = ingest_realized(xlsx_files[0], owner_id=1)
            result["realized_trades"] = res["trades_count"]
    else:
        result["realized_trades"] = r_count

    if demo_id and demo_h == 0:
        seed_starter_portfolio(demo_id)
        result["demo_seeded"] = True

    return result
