from typing import Any

from db import db_session

STCG_TAX_RATE = 0.20  # India Equity STCG 20%


def get_behavioral_forensics(owner_id: int = 1) -> dict[str, Any]:
    with db_session() as conn:
        trades = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM realized_trades WHERE owner_id = ? ORDER BY sell_date ASC, id ASC",
                (owner_id,),
            ).fetchall()
        ]
        open_losers_rows = conn.execute(
            """
            SELECT h.symbol, h.instrument, h.qty, h.avg_price, h.invested_value, h.snapshot_ltp,
                   q.ltp AS live_ltp, q.sector, q.drawdown_from_52w_pct
            FROM holdings h
            LEFT JOIN market_quotes q ON h.symbol = q.symbol
            WHERE h.owner_id = ?
            """,
            (owner_id,),
        ).fetchall()

    if not trades:
        return {
            "empty": True,
            "edge": {},
            "disposition": {},
            "horizon_buckets": [],
            "cumulative_monthly": [],
            "tax_harvesting": {
                "realized_stcg_pool": 0.0,
                "stcg_tax_rate_pct": int(STCG_TAX_RATE * 100),
                "total_harvestable_loss": 0.0,
                "max_est_tax_saving": 0.0,
                "candidates": [],
            },
        }

    wins = [t for t in trades if t["total_pl"] > 0]
    losses = [t for t in trades if t["total_pl"] < 0]

    gross_profit = sum(t["total_pl"] for t in wins)
    gross_loss = abs(sum(t["total_pl"] for t in losses))
    profit_factor = (gross_profit / gross_loss) if gross_loss > 0 else 99.0
    avg_win = (gross_profit / len(wins)) if wins else 0.0
    avg_loss = (gross_loss / len(losses)) if losses else 0.0
    payoff_ratio = (avg_win / avg_loss) if avg_loss > 0 else 0.0
    expectancy = sum(t["total_pl"] for t in trades) / len(trades)

    # Disposition Effect: avg holding days of winners vs losers
    win_days = [t["holding_days"] for t in wins if t["holding_days"] is not None and t["holding_days"] >= 0]
    loss_days = [t["holding_days"] for t in losses if t["holding_days"] is not None and t["holding_days"] >= 0]
    avg_win_days = (sum(win_days) / len(win_days)) if win_days else 0.0
    avg_loss_days = (sum(loss_days) / len(loss_days)) if loss_days else 0.0
    disp_ratio = (avg_loss_days / avg_win_days) if avg_win_days > 0 else 0.0

    if disp_ratio >= 1.5:
        disp_verdict = (
            f"High Disposition Bias ({disp_ratio:.1f}x): You hold losing trades ~{avg_loss_days:.0f} days "
            f"vs. cutting winners in ~{avg_win_days:.0f} days. Letting winners run longer could materially lift returns."
        )
    elif disp_ratio >= 1.1:
        disp_verdict = (
            f"Moderate Disposition Bias ({disp_ratio:.1f}x): Losing trades are held slightly longer "
            f"({avg_loss_days:.0f}d) than winning trades ({avg_win_days:.0f}d)."
        )
    else:
        disp_verdict = (
            f"Disciplined Exit Profile ({disp_ratio:.1f}x): You cut losers faster ({avg_loss_days:.0f}d) "
            f"than you hold winners ({avg_win_days:.0f}d)."
        )

    # Streaks
    max_win_streak = 0
    max_loss_streak = 0
    cur_w = 0
    cur_l = 0
    for t in trades:
        if t["total_pl"] > 0:
            cur_w += 1
            cur_l = 0
            max_win_streak = max(max_win_streak, cur_w)
        elif t["total_pl"] < 0:
            cur_l += 1
            cur_w = 0
            max_loss_streak = max(max_loss_streak, cur_l)

    # Holding Horizon Buckets
    buckets_def = [
        ("0–7d", 0, 7),
        ("8–30d", 8, 30),
        ("31–90d", 31, 90),
        ("91–365d", 91, 365),
        (">365d", 366, 100000),
    ]
    horizon_stats = []
    for label, lo, hi in buckets_def:
        bt = [
            t
            for t in trades
            if t["holding_days"] is not None and lo <= t["holding_days"] <= hi
        ]
        bw = [t for t in bt if t["total_pl"] > 0]
        tot = sum(t["total_pl"] for t in bt)
        horizon_stats.append(
            {
                "bucket": label,
                "trades": len(bt),
                "win_rate_pct": round((len(bw) / len(bt) * 100.0) if bt else 0.0, 1),
                "total_pl": round(tot, 2),
                "avg_pl": round((tot / len(bt)) if bt else 0.0, 2),
            }
        )

    # Cumulative Realized P&L by Month
    monthly_map: dict[str, float] = {}
    for t in trades:
        ym = (t["sell_date"] or "")[:7]
        if len(ym) == 7:
            monthly_map[ym] = monthly_map.get(ym, 0.0) + t["total_pl"]
    running = 0.0
    cumulative_monthly = []
    for ym in sorted(monthly_map.keys()):
        running += monthly_map[ym]
        cumulative_monthly.append(
            {
                "month": ym,
                "monthly_pl": round(monthly_map[ym], 2),
                "cumulative_pl": round(running, 2),
            }
        )

    # Tax-Loss Harvesting candidates from current open holdings
    st_realized = sum(t["st_pl"] for t in trades)
    harvest_candidates = []
    total_harvestable_loss = 0.0
    for r in open_losers_rows:
        d = dict(r)
        ltp = d["live_ltp"] if d["live_ltp"] is not None else d["snapshot_ltp"]
        cur_val = ltp * d["qty"]
        pnl = cur_val - d["invested_value"]
        if pnl < -500:  # meaningful losses > ₹500
            loss_abs = abs(pnl)
            total_harvestable_loss += loss_abs
            harvest_candidates.append(
                {
                    "symbol": d["symbol"],
                    "sector": d["sector"] or "Other",
                    "invested_value": round(d["invested_value"], 2),
                    "current_value": round(cur_val, 2),
                    "unrealized_loss": round(pnl, 2),
                    "loss_pct": round((pnl / d["invested_value"] * 100.0) if d["invested_value"] else 0.0, 2),
                    "est_tax_saving_stcg": round(loss_abs * STCG_TAX_RATE, 2),
                    "drawdown_from_52w_pct": round(d["drawdown_from_52w_pct"], 2)
                    if d["drawdown_from_52w_pct"] is not None
                    else None,
                }
            )
    harvest_candidates.sort(key=lambda x: x["unrealized_loss"])

    return {
        "edge": {
            "profit_factor": round(profit_factor, 2),
            "expectancy_inr": round(expectancy, 2),
            "avg_win_inr": round(avg_win, 2),
            "avg_loss_inr": round(-avg_loss, 2),
            "payoff_ratio": round(payoff_ratio, 2),
            "gross_profit": round(gross_profit, 2),
            "gross_loss": round(-gross_loss, 2),
            "max_win_streak": max_win_streak,
            "max_loss_streak": max_loss_streak,
        },
        "disposition": {
            "avg_win_hold_days": round(avg_win_days, 1),
            "avg_loss_hold_days": round(avg_loss_days, 1),
            "disposition_ratio": round(disp_ratio, 2),
            "verdict": disp_verdict,
        },
        "horizon_buckets": horizon_stats,
        "cumulative_monthly": cumulative_monthly,
        "tax_harvesting": {
            "realized_stcg_pool": round(st_realized, 2),
            "stcg_tax_rate_pct": int(STCG_TAX_RATE * 100),
            "total_harvestable_loss": round(-total_harvestable_loss, 2),
            "max_est_tax_saving": round(min(total_harvestable_loss, max(0.0, st_realized)) * STCG_TAX_RATE, 2),
            "candidates": harvest_candidates,
        },
    }
