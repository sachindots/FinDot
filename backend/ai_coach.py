import hashlib
import json
import os
from datetime import datetime, timezone
from typing import Any

import httpx

from analytics_behavior import get_behavioral_forensics
from analytics_quant import get_quant_overview
from db import db_session

DISCLAIMER = "Educational analytics only — not SEBI-registered investment advice. Use these observations for your own research and execute trades only through your broker."

GRAPH_GUIDES: dict[str, dict[str, str]] = {
    "sector_allocation": {
        "title": "Sector Allocation & Performance",
        "what_it_measures": "Shows how much of your live portfolio money sits in each industry sector (such as Financial Services, Industrials, or Energy).",
        "how_to_read": "Longer bars hold more of your total capital. Compare each sector's portfolio weight against its net P&L in the table beside it.",
        "healthy_sign": "Balanced weights where no single sector exceeds 25–30%, and your largest sectors are contributing positive returns.",
        "warning_sign": "One sector dominates 35%+ of your money or holds multiple deep losers at the same time.",
        "related_lesson_id": "pe_and_sectors",
    },
    "equity_curve": {
        "title": "1-Year Backtest: Portfolio vs. NIFTY 50",
        "what_it_measures": "Compares how ₹100 invested across your current portfolio weights would have grown over the last 12 months versus ₹100 in the NIFTY 50 index.",
        "how_to_read": "Both lines start at 100. When the green line sits above the dashed NIFTY 50 line, your stock mix outperformed the benchmark.",
        "healthy_sign": "Your portfolio climbs steadily with NIFTY 50 or recovers faster after market dips (positive Alpha).",
        "warning_sign": "Your curve drifts consistently below NIFTY 50 while showing steeper jagged drops.",
        "related_lesson_id": "risk_adjusted_returns",
    },
    "underwater_drawdown": {
        "title": "Underwater Drawdown Curve",
        "what_it_measures": "Tracks how far your portfolio and NIFTY 50 fell from their previous highest peak at every point over the past year.",
        "how_to_read": "0% means at an all-time 1-year high; -10% means 10% below the recent peak. Shallower blue dips mean smoother downside protection.",
        "healthy_sign": "Your portfolio's blue area stays shallower than NIFTY 50's red area during market corrections.",
        "warning_sign": "Deep, prolonged valleys below -20% that take many months to climb back to 0%.",
        "related_lesson_id": "drawdown_math",
    },
    "risk_return_quadrant": {
        "title": "Risk vs. Return Quadrant",
        "what_it_measures": "Plots every stock by its daily price swing (Annualized Volatility on X-axis) against your unrealized return % (Y-axis). Bubble size reflects portfolio weight.",
        "how_to_read": "Top-left = Steady Compounders (low volatility, positive gain). Top-right = High-Beta Leaders. Bottom-right = High-Risk Laggards.",
        "healthy_sign": "Your biggest bubbles sit in the top-left or top-right (winners with controlled risk).",
        "warning_sign": "Large bubbles sitting in the bottom-right quadrant (high volatility + negative P&L).",
        "related_lesson_id": "market_cap_risk",
    },
    "correlation_clusters": {
        "title": "Hidden Correlation Clusters",
        "what_it_measures": "Measures how strongly pairs of your stocks move together day by day (correlation r from -1.0 to +1.0).",
        "how_to_read": "r near +0.80 means two stocks move almost like twins. Combined weight shows how much money sits in that shared bet.",
        "healthy_sign": "Average pairwise correlation across the whole portfolio stays below 0.35.",
        "warning_sign": "Multiple pairs above r = 0.75 carrying heavy combined weight in the same niche.",
        "related_lesson_id": "correlation_clusters",
    },
    "holding_horizon": {
        "title": "Net P&L by Holding Horizon",
        "what_it_measures": "Groups all your past closed trades by how many days you held them, showing which timeframe actually generated profits.",
        "how_to_read": "Green bars mean net profitable holding periods; red bars show timeframes where losses accumulated. Check Win Rate (WR) beneath each bar.",
        "healthy_sign": "Positive P&L across your primary holding style with controlled losses in longer buckets.",
        "warning_sign": "Big red bars in the >365d bucket — often a sign of losers held too long hoping to break even.",
        "related_lesson_id": "disposition_effect",
    },
    "cumulative_realized": {
        "title": "Cumulative Realized Equity Curve",
        "what_it_measures": "Shows your running total booked profits and losses month by month across your entire trading history.",
        "how_to_read": "An upward-sloping curve means your closed trades consistently compounded capital over time; sharp drops mark major realized loss events.",
        "healthy_sign": "Smooth staircase climb with shallow, short-lived dips.",
        "warning_sign": "A single steep drop erasing months of steady gains (sign of oversized losing trades).",
        "related_lesson_id": "averaging_down_trap",
    },
    "yearly_realized": {
        "title": "Yearly Realized P&L (STCG vs. LTCG)",
        "what_it_measures": "Breaks down your booked profits and losses by calendar year, separated into Short-Term (<12 months) and Long-Term (>=12 months).",
        "how_to_read": "Blue bars show STCG (taxed at 20% in India) and purple bars show LTCG (taxed at 12.5% above ₹1.25L exemption).",
        "healthy_sign": "Consistent positive years and mindful tax planning when STCG grows large.",
        "warning_sign": "Large negative LTCG alongside big STCG — check if tax-loss harvesting before March 31 helps.",
        "related_lesson_id": "indian_tax_harvesting",
    },
}


def get_graph_guide(chart_id: str) -> dict[str, str]:
    return GRAPH_GUIDES.get(
        chart_id,
        {
            "title": "Portfolio Chart Guide",
            "what_it_measures": "Visualizes performance and risk patterns across your NSE holdings.",
            "how_to_read": "Compare drivers, outliers, and benchmark baselines rather than looking at one number in isolation.",
            "healthy_sign": "Diversified gains with controlled downside drawdowns.",
            "warning_sign": "Over-concentration or unmonitored deep laggards.",
            "related_lesson_id": "nifty_vix_basics",
        },
    )


def _build_chart_context(owner_id: int, chart_id: str) -> tuple[dict[str, Any], str]:
    guide = get_graph_guide(chart_id)
    context: dict[str, Any] = {"chart_id": chart_id, "title": guide["title"]}

    if chart_id == "sector_allocation":
        with db_session() as conn:
            rows = conn.execute(
                """
                SELECT h.symbol, h.qty, h.invested_value, h.snapshot_ltp, q.ltp AS live_ltp, q.sector
                FROM holdings h LEFT JOIN market_quotes q ON h.symbol = q.symbol
                WHERE h.owner_id = ?
                """,
                (owner_id,),
            ).fetchall()
        sec_map: dict[str, dict[str, float]] = {}
        total_val = 0.0
        for r in rows:
            d = dict(r)
            cur = (d["live_ltp"] if d["live_ltp"] is not None else d["snapshot_ltp"]) * d["qty"]
            pnl = cur - d["invested_value"]
            sec = d["sector"] or "Other"
            total_val += cur
            if sec not in sec_map:
                sec_map[sec] = {"invested": 0.0, "current": 0.0, "pnl": 0.0, "count": 0}
            sec_map[sec]["invested"] += d["invested_value"]
            sec_map[sec]["current"] += cur
            sec_map[sec]["pnl"] += pnl
            sec_map[sec]["count"] += 1
        sectors = [
            {
                "sector": k,
                "count": int(v["count"]),
                "weight_pct": round((v["current"] / total_val * 100.0) if total_val else 0.0, 1),
                "net_pnl": round(v["pnl"], 0),
                "net_chg_pct": round((v["pnl"] / v["invested"] * 100.0) if v["invested"] else 0.0, 1),
            }
            for k, v in sec_map.items()
        ]
        sectors.sort(key=lambda x: x["weight_pct"], reverse=True)
        context["sectors"] = sectors[:8]
        context["holdings_count"] = len(rows)

    elif chart_id in ("equity_curve", "underwater_drawdown", "risk_return_quadrant", "correlation_clusters"):
        q = get_quant_overview(owner_id)
        context["metrics"] = q.get("metrics", {})
        if chart_id == "correlation_clusters":
            context["correlation"] = q.get("correlation", {})
        elif chart_id == "risk_return_quadrant":
            sc = q.get("scorecard", [])
            context["top_3"] = [{"symbol": x["symbol"], "score": x["health_score"], "vol": x["ann_volatility_pct"], "pnl_pct": x["net_chg_pct"], "quadrant": x["quadrant"]} for x in sc[:3]]
            context["bottom_3"] = [{"symbol": x["symbol"], "score": x["health_score"], "vol": x["ann_volatility_pct"], "pnl_pct": x["net_chg_pct"], "quadrant": x["quadrant"]} for x in sc[-3:]]
            context["laggards_count"] = sum(1 for x in sc if x["quadrant"] == "High-Risk Laggards")
            context["compounders_count"] = sum(1 for x in sc if x["quadrant"] == "Steady Compounders")

    elif chart_id in ("holding_horizon", "cumulative_realized", "yearly_realized"):
        b = get_behavioral_forensics(owner_id)
        context["edge"] = b.get("edge", {})
        context["disposition"] = b.get("disposition", {})
        context["horizon_buckets"] = b.get("horizon_buckets", [])
        if chart_id == "yearly_realized":
            with db_session() as conn:
                trades = conn.execute(
                    "SELECT sell_date, st_pl, lt_pl, total_pl FROM realized_trades WHERE owner_id = ?",
                    (owner_id,),
                ).fetchall()
            yr_map: dict[str, dict[str, float]] = {}
            for t in trades:
                yr = (t["sell_date"] or "Unknown")[:4]
                if yr not in yr_map:
                    yr_map[yr] = {"st_pl": 0.0, "lt_pl": 0.0, "total_pl": 0.0}
                yr_map[yr]["st_pl"] += t["st_pl"]
                yr_map[yr]["lt_pl"] += t["lt_pl"]
                yr_map[yr]["total_pl"] += t["total_pl"]
            context["yearly"] = {k: {kk: round(vv, 0) for kk, vv in v.items()} for k, v in sorted(yr_map.items())}

    raw = json.dumps(context, sort_keys=True)
    data_hash = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]
    return context, data_hash


def _builtin_fallback_insight(chart_id: str, ctx: dict[str, Any]) -> dict[str, Any]:
    guide = get_graph_guide(chart_id)
    observations: list[str] = []
    checklist: list[str] = []
    headline = guide["title"]

    if chart_id == "sector_allocation":
        secs = ctx.get("sectors") or []
        if secs:
            top = secs[0]
            best = max(secs, key=lambda x: x["net_pnl"])
            worst = min(secs, key=lambda x: x["net_pnl"])
            headline = f"{top['sector']} leads portfolio weight at {top['weight_pct']}% across {top['count']} stocks."
            observations = [
                f"Top exposure: {top['sector']} holds {top['weight_pct']}% of your portfolio ({top['net_chg_pct']:+.1f}% P&L).",
                f"Strongest contributor: {best['sector']} generated ₹{best['net_pnl']:,.0f} ({best['net_chg_pct']:+.1f}%).",
                f"Biggest sector drag: {worst['sector']} sits at ₹{worst['net_pnl']:,.0f} ({worst['net_chg_pct']:+.1f}%).",
            ]
        checklist = [
            "Check if your top sector exceeds 25–30% total weight.",
            "Review whether losses in the lagging sector are temporary or thesis-breaking.",
        ]

    elif chart_id in ("equity_curve", "underwater_drawdown"):
        m = ctx.get("metrics") or {}
        if m:
            alpha = m.get("alpha_pct", 0)
            dd = m.get("max_drawdown_pct", 0)
            bdd = m.get("benchmark_max_drawdown_pct", 0)
            headline = (
                f"Portfolio returned {m.get('annualized_return_pct', 0):+.1f}% (Alpha {alpha:+.1f}%) with {dd:.1f}% max drawdown."
            )
            observations = [
                f"1-Year annualized return is {m.get('annualized_return_pct', 0):.1f}% vs NIFTY 50's {m.get('benchmark_return_pct', 0):.1f}%.",
                f"Risk-adjusted Sharpe Ratio is {m.get('sharpe_ratio', 0):.2f} with Beta {m.get('beta', 1):.2f}.",
                f"Peak-to-trough drawdown reached {dd:.1f}% compared to NIFTY 50's {bdd:.1f}%.",
            ]
        checklist = [
            "Test in What-If Simulator if trimming critical laggards improves Sharpe further.",
            "Confirm you are comfortable with the 1-Day 95% VaR rupee swing.",
        ]

    elif chart_id == "risk_return_quadrant":
        comp = ctx.get("compounders_count", 0)
        lag = ctx.get("laggards_count", 0)
        top3 = ctx.get("top_3") or []
        bot3 = ctx.get("bottom_3") or []
        headline = f"{comp} Steady Compounders vs {lag} High-Risk Laggards detected across your portfolio."
        observations = [
            f"Top health leaders: {', '.join(f'{x['symbol']} ({x['score']})' for x in top3) or 'N/A'}.",
            f"Lowest health scores: {', '.join(f'{x['symbol']} ({x['score']})' for x in bot3) or 'N/A'}.",
            f"{lag} holdings currently sit in the High-Risk Laggards quadrant (high swing + negative P&L).",
        ]
        checklist = [
            "Review every stock in the bottom-right quadrant before allocating new cash.",
            "Avoid sizing high-volatility stocks larger than steady compounders.",
        ]

    elif chart_id == "correlation_clusters":
        corr = ctx.get("correlation") or {}
        avg_c = corr.get("avg_pairwise_correlation", 0)
        pairs = corr.get("high_risk_pairs") or []
        headline = f"Portfolio average pairwise correlation is {avg_c:.2f}" + (
            f" with {len(pairs)} elevated pairs." if pairs else " (well diversified)."
        )
        observations = [
            f"Overall pairwise correlation of {avg_c:.2f} indicates {'healthy' if avg_c < 0.35 else 'moderate'} cross-stock diversification.",
        ]
        if pairs:
            p0 = pairs[0]
            observations.append(
                f"Tightest pair: {p0['stock_a']} & {p0['stock_b']} (r = {p0['correlation']:.2f}, combined weight {p0['combined_weight_pct']:.1f}%)."
            )
        if len(pairs) > 1:
            p1 = pairs[1]
            observations.append(
                f"Second cluster: {p1['stock_a']} & {p1['stock_b']} (r = {p1['correlation']:.2f})."
            )
        checklist = [
            "Treat pairs with r >= 0.75 as one combined position when assessing risk.",
            "Consider keeping only your highest-conviction stock in duplicate sub-sectors.",
        ]

    elif chart_id in ("holding_horizon", "cumulative_realized", "yearly_realized"):
        edge = ctx.get("edge") or {}
        disp = ctx.get("disposition") or {}
        buckets = ctx.get("horizon_buckets") or []
        best_b = max(buckets, key=lambda x: x["total_pl"], default=None)
        worst_b = min(buckets, key=lambda x: x["total_pl"], default=None)
        headline = f"Profit Factor {edge.get('profit_factor', 0):.2f} | Disposition Ratio {disp.get('disposition_ratio', 0):.2f}x."
        observations = [
            f"Average winning hold is {disp.get('avg_win_hold_days', 0):.0f} days vs {disp.get('avg_loss_hold_days', 0):.0f} days for losing trades.",
        ]
        if best_b:
            observations.append(
                f"Sweet-spot horizon: {best_b['bucket']} ({best_b['win_rate_pct']}% win rate, ₹{best_b['total_pl']:,.0f} net P&L)."
            )
        if worst_b and worst_b["total_pl"] < 0:
            observations.append(
                f"Weakest horizon: {worst_b['bucket']} (₹{worst_b['total_pl']:,.0f} across {worst_b['trades']} lots)."
            )
        checklist = [
            "Double down on the holding horizon where your win rate and expectancy are strongest.",
            "Set objective exit rules so short-term trades do not turn into involuntary multi-year losses.",
        ]

    if not observations:
        observations = ["Import or refresh holdings data to generate personalized observations for this chart."]
    if not checklist:
        checklist = ["Review the related lesson below to apply this chart to your portfolio."]

    return {
        "headline": headline,
        "key_observations": observations[:3],
        "beginner_takeaway": guide["what_it_measures"] + " " + guide["healthy_sign"],
        "review_checklist": checklist[:3],
        "related_lesson_id": guide["related_lesson_id"],
        "provider_used": "builtin",
        "disclaimer": DISCLAIMER,
    }


def _resolve_ai_config(owner_id: int) -> dict[str, str | None]:
    with db_session() as conn:
        row = conn.execute(
            "SELECT ai_provider, ai_api_key, ai_base_url, ai_model FROM user_settings WHERE user_id = ?",
            (owner_id,),
        ).fetchone()
    cfg = dict(row) if row else {}
    provider = (cfg.get("ai_provider") or "auto").lower()
    api_key = cfg.get("ai_api_key")
    base_url = cfg.get("ai_base_url")
    model = cfg.get("ai_model")

    if provider == "auto":
        if api_key and base_url:
            provider = "openai_compat"
        elif os.environ.get("NVIDIA_API_KEY"):
            provider = "nvidia_nim"
            api_key = os.environ["NVIDIA_API_KEY"]
        elif os.environ.get("OPENCODE_API_KEY"):
            provider = "opencode"
            api_key = os.environ["OPENCODE_API_KEY"]
        elif os.environ.get("GEMINI_API_KEY"):
            provider = "gemini"
            api_key = os.environ["GEMINI_API_KEY"]
        else:
            provider = "builtin"

    return {"provider": provider, "api_key": api_key, "base_url": base_url, "model": model}


def _call_llm_json(cfg: dict[str, str | None], chart_id: str, ctx: dict[str, Any]) -> dict[str, Any] | None:
    provider = cfg["provider"]
    api_key = cfg["api_key"]
    if not api_key or provider == "builtin":
        return None

    guide = get_graph_guide(chart_id)
    prompt = (
        "You are a friendly, clear Indian equity portfolio analytics educator. "
        "Analyze the user's chart summary JSON below and return ONLY valid JSON (no markdown fences) with keys:\n"
        "- headline: string (1 concise sentence summarizing what this chart shows for THIS user)\n"
        "- key_observations: array of 3 concise strings citing exact symbols/numbers from the data\n"
        "- beginner_takeaway: string (2 sentences explaining the concept in plain English)\n"
        "- review_checklist: array of 2-3 educational self-review actions (NEVER give buy/sell investment advice)\n\n"
        f"Chart Guide Context: {json.dumps(guide)}\n"
        f"User Chart Data: {json.dumps(ctx)}"
    )

    try:
        with httpx.Client(timeout=20.0) as client:
            if provider == "gemini":
                model = cfg["model"] or "gemini-2.5-flash"
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
                resp = client.post(
                    url,
                    params={"key": api_key},
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.3},
                    },
                )
                if resp.status_code != 200:
                    return None
                text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
            else:
                # OpenAI-compatible: NVIDIA NIM, OpenCode, Ollama, OpenRouter
                if provider == "nvidia_nim":
                    base_url = (cfg["base_url"] or "https://integrate.api.nvidia.com/v1").rstrip("/")
                    model = cfg["model"] or "meta/llama-3.1-70b-instruct"
                elif provider == "opencode":
                    base_url = (cfg["base_url"] or "https://opencode.ai/zen/v1").rstrip("/")
                    model = cfg["model"] or "gpt-4o-mini"
                else:
                    base_url = (cfg["base_url"] or "https://api.openai.com/v1").rstrip("/")
                    model = cfg["model"] or "gpt-4o-mini"

                resp = client.post(
                    f"{base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                    json={
                        "model": model,
                        "messages": [
                            {"role": "system", "content": "Return strictly valid JSON only."},
                            {"role": "user", "content": prompt},
                        ],
                        "temperature": 0.3,
                    },
                )
                if resp.status_code != 200:
                    return None
                text = resp.json()["choices"][0]["message"]["content"]

        cleaned = text.strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.strip("`")
            if cleaned.startswith("json"):
                cleaned = cleaned[4:].strip()
        parsed = json.loads(cleaned)
        if not parsed.get("headline") or not isinstance(parsed.get("key_observations"), list):
            return None
        return {
            "headline": str(parsed["headline"]),
            "key_observations": [str(x) for x in parsed["key_observations"][:4]],
            "beginner_takeaway": str(parsed.get("beginner_takeaway") or guide["what_it_measures"]),
            "review_checklist": [str(x) for x in (parsed.get("review_checklist") or [])[:3]],
            "related_lesson_id": guide["related_lesson_id"],
            "provider_used": provider,
            "disclaimer": DISCLAIMER,
        }
    except Exception:
        return None


def generate_graph_insight(owner_id: int, chart_id: str, force_refresh: bool = False) -> dict[str, Any]:
    ctx, data_hash = _build_chart_context(owner_id, chart_id)
    cfg = _resolve_ai_config(owner_id)
    provider = cfg["provider"] or "builtin"

    if not force_refresh:
        with db_session() as conn:
            cached = conn.execute(
                """
                SELECT payload_json, provider FROM ai_insights_cache
                WHERE user_id = ? AND chart_id = ? AND data_hash = ?
                """,
                (owner_id, chart_id, data_hash),
            ).fetchone()
        if cached and (cached["provider"] == provider or provider == "builtin"):
            payload = json.loads(cached["payload_json"])
            payload["cached"] = True
            return payload

    result = _call_llm_json(cfg, chart_id, ctx)
    if result is None:
        result = _builtin_fallback_insight(chart_id, ctx)

    now = datetime.now(timezone.utc).isoformat()
    with db_session() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO ai_insights_cache (user_id, chart_id, data_hash, provider, payload_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (owner_id, chart_id, data_hash, provider, json.dumps(result), now),
        )
    result["cached"] = False
    return result
