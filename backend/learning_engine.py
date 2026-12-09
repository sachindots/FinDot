import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from analytics_behavior import get_behavioral_forensics
from analytics_quant import get_quant_overview
from db import db_session
from market_data import fetch_market_pulse

LESSONS_PATH = Path(__file__).resolve().parent / "lessons_catalog.json"
COURSE_PATH = Path(__file__).resolve().parent / "course_catalog.json"


def load_lessons() -> list[dict[str, Any]]:
    return json.loads(LESSONS_PATH.read_text(encoding="utf-8"))


def load_course() -> list[dict[str, Any]]:
    return json.loads(COURSE_PATH.read_text(encoding="utf-8"))


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _upsert_insight(
    conn,
    owner_id: int,
    insight_key: str,
    category: str,
    severity: str,
    title: str,
    body: str,
    linked_symbols: list[str],
    linked_lesson_id: str,
) -> None:
    syms = ",".join(linked_symbols[:6])
    conn.execute(
        """
        INSERT INTO insights_feed (
            user_id, insight_key, category, severity, title, body,
            linked_symbols, linked_lesson_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, insight_key) DO UPDATE SET
            category = excluded.category,
            severity = excluded.severity,
            title = excluded.title,
            body = excluded.body,
            linked_symbols = excluded.linked_symbols,
            linked_lesson_id = excluded.linked_lesson_id
        """,
        (owner_id, insight_key, category, severity, title, body, syms, linked_lesson_id, _now_iso()),
    )


def generate_personalized_insights(owner_id: int = 1) -> list[dict[str, Any]]:
    """Inspect user's live portfolio, quant risk, and trade behavior to create tailored plain-English insights."""
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT h.symbol, h.instrument, h.qty, h.avg_price, h.invested_value, h.snapshot_ltp,
                   q.ltp AS live_ltp, q.sector, q.drawdown_from_52w_pct
            FROM holdings h
            LEFT JOIN market_quotes q ON h.symbol = q.symbol
            WHERE h.owner_id = ?
            """,
            (owner_id,),
        ).fetchall()

    if not rows:
        with db_session() as conn:
            conn.execute("DELETE FROM insights_feed WHERE user_id = ?", (owner_id,))
            _upsert_insight(
                conn,
                owner_id,
                "welcome_onboarding",
                "Getting Started",
                "info",
                "Import your broker CSV or load the ₹5L Starter Portfolio",
                "Upload holdings from Zerodha, Groww, Upstox, Angel One, or IIFL to unlock personalized risk checks, health scores, and tailored lessons.",
                [],
                "nifty_vix_basics",
            )
            return [dict(r) for r in conn.execute("SELECT * FROM insights_feed WHERE user_id = ?", (owner_id,)).fetchall()]

    items = []
    total_current = 0.0
    for r in rows:
        d = dict(r)
        ltp = d["live_ltp"] if d["live_ltp"] is not None else d["snapshot_ltp"]
        cur = ltp * d["qty"]
        pnl = cur - d["invested_value"]
        pct = (pnl / d["invested_value"] * 100.0) if d["invested_value"] else 0.0
        total_current += cur
        items.append({**d, "ltp": ltp, "current_value": cur, "net_pnl": pnl, "net_chg_pct": pct})

    for it in items:
        it["weight_pct"] = (it["current_value"] / total_current * 100.0) if total_current else 0.0

    # Sector concentration check
    sec_weights: dict[str, float] = {}
    for it in items:
        sec = it["sector"] or "Other"
        sec_weights[sec] = sec_weights.get(sec, 0.0) + it["weight_pct"]
    top_sec, top_sec_w = max(sec_weights.items(), key=lambda x: x[1])

    tiny_tail = [it for it in items if it["weight_pct"] < 1.0]
    deep_losers = sorted([it for it in items if it["net_chg_pct"] <= -18.0], key=lambda x: x["net_chg_pct"])

    quant = get_quant_overview(owner_id)
    behavior = get_behavioral_forensics(owner_id)

    with db_session() as conn:
        # 1. Over-diversification / tiny tail
        if len(items) >= 30 or len(tiny_tail) >= 6:
            _upsert_insight(
                conn,
                owner_id,
                "over_diversification",
                "Portfolio Structure",
                "warning",
                f"Portfolio spread across {len(items)} stocks ({len(tiny_tail)} tiny <1% positions)",
                f"You hold {len(tiny_tail)} small positions under 1% weight. Even if a 0.5% stock doubles, it adds only +0.5% to total wealth. Consider reviewing whether consolidating weak tail bets simplifies your tracking.",
                [x["symbol"] for x in tiny_tail[:5]],
                "over_diversification",
            )

        # 2. Sector concentration
        if top_sec_w >= 24.0:
            sec_syms = [it["symbol"] for it in items if (it["sector"] or "Other") == top_sec]
            _upsert_insight(
                conn,
                owner_id,
                "sector_concentration",
                "Concentration",
                "info",
                f"{top_sec} makes up {top_sec_w:.1f}% of your live portfolio",
                f"Your largest sector exposure is {top_sec} across {len(sec_syms)} stocks. Keeping single-sector exposure below 25–30% reduces shock if industry regulations or cycles turn.",
                sec_syms[:5],
                "pe_and_sectors",
            )

        # 3. Deep drawdowns / laggards
        if deep_losers:
            _upsert_insight(
                conn,
                owner_id,
                "deep_drawdown_review",
                "Risk Review",
                "critical",
                f"{len(deep_losers)} holding(s) are down 18%+ below buy cost",
                f"{', '.join(x['symbol'] for x in deep_losers[:4])} are sitting well below your average cost. Remember drawdown math: a -35% drop needs +54% just to break even. Review business fundamentals before averaging down.",
                [x["symbol"] for x in deep_losers],
                "drawdown_math",
            )

        # 4. Quant correlation & trend insights
        if not quant.get("empty"):
            pairs = (quant.get("correlation") or {}).get("high_risk_pairs") or []
            strong_pairs = [p for p in pairs if p["correlation"] >= 0.72]
            if strong_pairs:
                top_p = strong_pairs[0]
                _upsert_insight(
                    conn,
                    owner_id,
                    "correlation_cluster",
                    "Hidden Overlap",
                    "warning",
                    f"{top_p['stock_a']} and {top_p['stock_b']} move together (r = {top_p['correlation']:.2f})",
                    f"These two holdings share {top_p['combined_weight_pct']:.1f}% combined weight and high daily correlation ({top_p['correlation']:.2f}). They respond to similar macro drivers rather than providing independent diversification.",
                    [top_p["stock_a"], top_p["stock_b"]],
                    "correlation_clusters",
                )

            downtrend = [s for s in quant.get("scorecard", []) if "Downtrend" in (s.get("trend_regime") or "")]
            if downtrend:
                _upsert_insight(
                    conn,
                    owner_id,
                    "downtrend_200dma",
                    "Trend Health",
                    "info",
                    f"{len(downtrend)} stock(s) are currently below their 200-DMA",
                    f"Stocks trading below both their 50-day and 200-day moving averages (such as {', '.join(x['symbol'] for x in downtrend[:3])}) face overhead selling pressure. Wait for trend stabilization before adding fresh money.",
                    [x["symbol"] for x in downtrend[:5]],
                    "moving_averages",
                )

        # 5. Behavioral disposition & tax harvesting
        if not behavior.get("empty"):
            disp = behavior.get("disposition") or {}
            ratio = disp.get("disposition_ratio") or 0
            if ratio >= 1.25:
                _upsert_insight(
                    conn,
                    owner_id,
                    "disposition_effect",
                    "Trading Psychology",
                    "warning",
                    f"Disposition Pattern ({ratio:.1f}x): Losers held {disp.get('avg_loss_hold_days', 0):.0f}d vs Winners {disp.get('avg_win_hold_days', 0):.0f}d",
                    "Your closed trade history shows losing positions are held noticeably longer than winning trades. Letting strong winners compound with trailing stops while reviewing losers earlier can improve payoff.",
                    [],
                    "disposition_effect",
                )

            tax = behavior.get("tax_harvesting") or {}
            if (tax.get("max_est_tax_saving") or 0) >= 1500:
                cands = [c["symbol"] for c in tax.get("candidates", [])[:4]]
                _upsert_insight(
                    conn,
                    owner_id,
                    "tax_harvesting",
                    "Tax Efficiency",
                    "positive",
                    f"Potential ₹{tax['max_est_tax_saving']:,.0f} STCG tax offset available",
                    f"Against your ₹{tax['realized_stcg_pool']:,.0f} realized short-term gains, harvesting weak unrealized losers ({', '.join(cands)}) could lower your 20% STCG bill while freeing capital.",
                    cands,
                    "indian_tax_harvesting",
                )

        stored = conn.execute(
            """
            SELECT id, insight_key, category, severity, title, body,
                   linked_symbols, linked_lesson_id, is_read, created_at
            FROM insights_feed
            WHERE user_id = ?
            ORDER BY CASE severity WHEN 'critical' THEN 1 WHEN 'warning' THEN 2 WHEN 'positive' THEN 3 ELSE 4 END, id DESC
            """,
            (owner_id,),
        ).fetchall()

    return [
        {
            **dict(r),
            "linked_symbols": [s for s in (r["linked_symbols"] or "").split(",") if s],
        }
        for r in stored
    ]


def get_lessons_for_user(owner_id: int = 1) -> dict[str, Any]:
    catalog = load_lessons()
    insights = generate_personalized_insights(owner_id)
    triggered_reasons: dict[str, str] = {}
    for ins in insights:
        lid = ins.get("linked_lesson_id")
        if lid and lid not in triggered_reasons:
            triggered_reasons[lid] = ins["title"]

    with db_session() as conn:
        progress_map = {
            r["lesson_id"]: dict(r)
            for r in conn.execute(
                "SELECT lesson_id, status, quiz_score, completed_at FROM lesson_progress WHERE user_id = ?",
                (owner_id,),
            ).fetchall()
        }

    enriched = []
    completed_count = 0
    for lesson in catalog:
        prog = progress_map.get(lesson["id"])
        status = prog["status"] if prog else "not_started"
        if status == "completed":
            completed_count += 1
        rec_reason = triggered_reasons.get(lesson["id"])
        enriched.append(
            {
                **lesson,
                "status": status,
                "quiz_score": prog["quiz_score"] if prog else 0,
                "completed_at": prog["completed_at"] if prog else None,
                "recommended": bool(rec_reason),
                "recommendation_reason": rec_reason,
            }
        )

    # Sort recommended unread lessons first, then not-started, then completed
    enriched.sort(
        key=lambda l: (
            1 if l["status"] == "completed" else 0,
            0 if l["recommended"] else 1,
        )
    )

    return {
        "total_lessons": len(catalog),
        "completed_count": completed_count,
        "completion_pct": round((completed_count / len(catalog) * 100.0) if catalog else 0.0, 1),
        "recommended_count": len(triggered_reasons),
        "lessons": enriched,
    }


def submit_quiz(owner_id: int, lesson_id: str, answers: list[int]) -> dict[str, Any]:
    catalog = {l["id"]: l for l in load_lessons()}
    lesson = catalog.get(lesson_id)
    if not lesson:
        raise ValueError(f"Lesson {lesson_id} not found")

    questions = lesson["quiz"]
    correct = 0
    feedback = []
    for idx, q in enumerate(questions):
        chosen = answers[idx] if idx < len(answers) else -1
        is_ok = chosen == q["correct_index"]
        if is_ok:
            correct += 1
        feedback.append(
            {
                "question": q["question"],
                "chosen_index": chosen,
                "correct_index": q["correct_index"],
                "is_correct": is_ok,
                "explanation": q["explanation"],
            }
        )

    score_pct = int(round((correct / len(questions) * 100.0) if questions else 100))
    now = _now_iso()
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO lesson_progress (user_id, lesson_id, status, quiz_score, completed_at)
            VALUES (?, ?, 'completed', ?, ?)
            ON CONFLICT(user_id, lesson_id) DO UPDATE SET
                status = 'completed',
                quiz_score = MAX(lesson_progress.quiz_score, excluded.quiz_score),
                completed_at = excluded.completed_at
            """,
            (owner_id, lesson_id, score_pct, now),
        )

    return {
        "lesson_id": lesson_id,
        "correct": correct,
        "total": len(questions),
        "score_pct": score_pct,
        "feedback": feedback,
    }


def get_daily_brief(owner_id: int = 1) -> dict[str, Any]:
    pulse = fetch_market_pulse(force_refresh=False)
    insights = generate_personalized_insights(owner_id)
    lessons_data = get_lessons_for_user(owner_id)

    # Plain-English portfolio snapshot
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT h.symbol, h.qty, h.avg_price, h.invested_value, h.snapshot_ltp,
                   q.ltp AS live_ltp, q.day_change, q.day_change_pct, q.sector
            FROM holdings h
            LEFT JOIN market_quotes q ON h.symbol = q.symbol
            WHERE h.owner_id = ?
            """,
            (owner_id,),
        ).fetchall()

    invested = 0.0
    current = 0.0
    day_pnl = 0.0
    movers = []
    for r in rows:
        d = dict(r)
        ltp = d["live_ltp"] if d["live_ltp"] is not None else d["snapshot_ltp"]
        cur = ltp * d["qty"]
        invested += d["invested_value"]
        current += cur
        dchg = d["day_change"] or 0.0
        day_pnl += dchg * d["qty"]
        movers.append(
            {
                "symbol": d["symbol"],
                "ltp": round(ltp, 2),
                "day_chg_pct": round(d["day_change_pct"] or 0.0, 2),
                "net_chg_pct": round(((cur - d["invested_value"]) / d["invested_value"] * 100.0) if d["invested_value"] else 0.0, 2),
            }
        )

    net_pnl = current - invested
    net_pct = (net_pnl / invested * 100.0) if invested else 0.0
    prev_val = current - day_pnl
    day_pct = (day_pnl / prev_val * 100.0) if prev_val else 0.0

    # Pick top unread / recommended lesson of the day
    lessons = lessons_data["lessons"]
    lesson_of_day = next((l for l in lessons if l["status"] != "completed"), lessons[0] if lessons else None)

    return {
        "has_holdings": len(rows) > 0,
        "market_pulse": pulse,
        "portfolio_snapshot": {
            "holdings_count": len(rows),
            "invested": round(invested, 2),
            "current_value": round(current, 2),
            "net_pnl": round(net_pnl, 2),
            "net_chg_pct": round(net_pct, 2),
            "day_pnl": round(day_pnl, 2),
            "day_chg_pct": round(day_pct, 2),
            "top_gainers_today": sorted(movers, key=lambda x: x["day_chg_pct"], reverse=True)[:3],
            "top_losers_today": sorted(movers, key=lambda x: x["day_chg_pct"])[:3],
        },
        "insights": insights,
        "unread_insights_count": sum(1 for i in insights if not i["is_read"]),
        "lesson_of_day": lesson_of_day,
        "learning_progress": {
            "completed_count": lessons_data["completed_count"],
            "total_lessons": lessons_data["total_lessons"],
            "completion_pct": lessons_data["completion_pct"],
        },
    }


def get_course_for_user(owner_id: int = 1) -> dict[str, Any]:
    modules = load_course()
    with db_session() as conn:
        progress_map = {
            r["lesson_id"]: dict(r)
            for r in conn.execute(
                "SELECT lesson_id, status, quiz_score, completed_at FROM lesson_progress WHERE user_id = ?",
                (owner_id,),
            ).fetchall()
        }

    total_chapters = 0
    completed_count = 0
    enriched_modules = []
    for mod in modules:
        mod_chapters = []
        mod_completed = 0
        for ch in mod["chapters"]:
            total_chapters += 1
            prog = progress_map.get(ch["id"])
            status = prog["status"] if prog else "not_started"
            if status == "completed":
                completed_count += 1
                mod_completed += 1
            mod_chapters.append(
                {
                    **ch,
                    "status": status,
                    "quiz_score": prog["quiz_score"] if prog else 0,
                    "completed_at": prog["completed_at"] if prog else None,
                }
            )
        enriched_modules.append(
            {
                **mod,
                "chapters": mod_chapters,
                "completed_count": mod_completed,
                "total_count": len(mod_chapters),
            }
        )

    return {
        "total_chapters": total_chapters,
        "completed_count": completed_count,
        "completion_pct": round((completed_count / total_chapters * 100.0) if total_chapters else 0.0, 1),
        "modules": enriched_modules,
    }


def mark_chapter_complete(owner_id: int, chapter_id: str, quiz_score: int = 100) -> dict[str, Any]:
    modules = load_course()
    found = None
    for mod in modules:
        for ch in mod["chapters"]:
            if ch["id"] == chapter_id:
                found = ch
                break
    if not found:
        raise ValueError(f"Chapter {chapter_id} not found")

    now = _now_iso()
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO lesson_progress (user_id, lesson_id, status, quiz_score, completed_at)
            VALUES (?, ?, 'completed', ?, ?)
            ON CONFLICT(user_id, lesson_id) DO UPDATE SET
                status = 'completed',
                quiz_score = MAX(lesson_progress.quiz_score, excluded.quiz_score),
                completed_at = excluded.completed_at
            """,
            (owner_id, chapter_id, quiz_score, now),
        )
    return {"chapter_id": chapter_id, "status": "completed", "completed_at": now}


def submit_course_quiz(owner_id: int, chapter_id: str, answers: list[int]) -> dict[str, Any]:
    modules = load_course()
    chapter = None
    for mod in modules:
        for ch in mod["chapters"]:
            if ch["id"] == chapter_id:
                chapter = ch
                break
    if not chapter:
        raise ValueError(f"Chapter {chapter_id} not found")

    questions = chapter.get("quiz") or []
    correct = 0
    feedback = []
    for idx, q in enumerate(questions):
        chosen = answers[idx] if idx < len(answers) else -1
        is_ok = chosen == q["correct_index"]
        if is_ok:
            correct += 1
        feedback.append(
            {
                "question": q["question"],
                "chosen_index": chosen,
                "correct_index": q["correct_index"],
                "is_correct": is_ok,
                "explanation": q["explanation"],
            }
        )

    score_pct = int(round((correct / len(questions) * 100.0) if questions else 100))
    mark_chapter_complete(owner_id, chapter_id, quiz_score=score_pct)
    return {
        "chapter_id": chapter_id,
        "correct": correct,
        "total": len(questions),
        "score_pct": score_pct,
        "feedback": feedback,
    }
