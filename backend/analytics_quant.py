from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd
import yfinance as yf

from db import db_session

RISK_FREE_RATE = 0.065  # 6.5% India 91-day T-Bill proxy
TRADING_DAYS = 252


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def sync_price_history(force: bool = False, owner_id: int | None = None) -> dict[str, Any]:
    """Download 1Y daily close prices for all holdings + NIFTY 50 into SQLite."""
    with db_session() as conn:
        if owner_id is not None:
            holdings = conn.execute(
                "SELECT DISTINCT symbol, yahoo_symbol FROM holdings WHERE owner_id = ?",
                (owner_id,),
            ).fetchall()
        else:
            holdings = conn.execute(
                "SELECT DISTINCT symbol, yahoo_symbol FROM holdings"
            ).fetchall()
        existing_syms = {
            r["symbol"]
            for r in conn.execute("SELECT DISTINCT symbol FROM price_history").fetchall()
        }

    if not holdings:
        return {"rows_inserted": 0, "symbols_synced": 0, "cached": False}

    sym_to_yahoo = {r["symbol"]: r["yahoo_symbol"] for r in holdings}
    sym_to_yahoo["^NSEI"] = "^NSEI"

    if not force:
        missing = {s: y for s, y in sym_to_yahoo.items() if s not in existing_syms}
        if not missing:
            return {"rows_inserted": 0, "symbols_synced": len(sym_to_yahoo), "cached": True}
        sym_to_yahoo = missing

    yahoo_list = list(sym_to_yahoo.values())

    df = yf.download(
        tickers=yahoo_list,
        period="1y",
        interval="1d",
        group_by="ticker",
        auto_adjust=True,
        progress=False,
        threads=True,
    )

    if df is None or df.empty:
        return {"rows_inserted": 0, "symbols_synced": 0, "cached": False}

    is_multi = isinstance(df.columns, pd.MultiIndex)
    records: list[tuple[str, str, float]] = []
    synced_syms = 0

    for sym, ysym in sym_to_yahoo.items():
        try:
            sub = (
                df[ysym]
                if is_multi and ysym in df.columns.get_level_values(0)
                else (df if not is_multi else None)
            )
            if sub is None or sub.empty or "Close" not in sub.columns:
                continue
            closes = sub["Close"].dropna()
            if closes.empty:
                continue
            synced_syms += 1
            for dt, price in closes.items():
                val = float(price)
                if val > 0:
                    records.append((sym, pd.Timestamp(dt).strftime("%Y-%m-%d"), val))
        except Exception:
            continue

    now = _now_iso()
    with db_session() as conn:
        if force:
            conn.execute("DELETE FROM price_history")
        conn.executemany(
            "INSERT OR REPLACE INTO price_history (symbol, trade_date, close) VALUES (?, ?, ?)",
            records,
        )
        conn.execute(
            "INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('price_history_synced_at', ?, ?)",
            (now, now),
        )

    return {"rows_inserted": len(records), "symbols_synced": synced_syms, "cached": False}


def _load_price_matrix(owner_id: int | None = None) -> pd.DataFrame:
    sync_price_history(force=False, owner_id=owner_id)
    with db_session() as conn:
        rows = conn.execute(
            "SELECT symbol, trade_date, close FROM price_history ORDER BY trade_date ASC"
        ).fetchall()
    if not rows:
        return pd.DataFrame()
    df = pd.DataFrame([dict(r) for r in rows])
    pivot = df.pivot(index="trade_date", columns="symbol", values="close").sort_index()
    return pivot.ffill()


def _compute_rsi(series: pd.Series, period: int = 14) -> float | None:
    s = series.dropna()
    if len(s) < period + 2:
        return None
    delta = s.diff().dropna()
    gains = delta.clip(lower=0)
    losses = -delta.clip(upper=0)
    avg_gain = gains.rolling(period).mean().iloc[-1]
    avg_loss = losses.rolling(period).mean().iloc[-1]
    if pd.isna(avg_gain) or pd.isna(avg_loss):
        return None
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return float(100.0 - (100.0 / (1.0 + rs)))


def _compute_portfolio_metrics(
    port_returns: pd.Series,
    bench_returns: pd.Series,
    portfolio_value: float,
) -> dict[str, Any]:
    aligned = pd.concat([port_returns.rename("p"), bench_returns.rename("b")], axis=1).dropna()
    if len(aligned) < 20:
        return {}

    p = aligned["p"]
    b = aligned["b"]

    ann_ret = float((1.0 + p.mean()) ** TRADING_DAYS - 1.0)
    bench_ann_ret = float((1.0 + b.mean()) ** TRADING_DAYS - 1.0)
    ann_vol = float(p.std(ddof=1) * np.sqrt(TRADING_DAYS))
    bench_ann_vol = float(b.std(ddof=1) * np.sqrt(TRADING_DAYS))

    sharpe = (ann_ret - RISK_FREE_RATE) / ann_vol if ann_vol > 0 else 0.0

    downside = p[p < 0]
    downside_vol = float(downside.std(ddof=1) * np.sqrt(TRADING_DAYS)) if len(downside) > 2 else ann_vol
    sortino = (ann_ret - RISK_FREE_RATE) / downside_vol if downside_vol > 0 else 0.0

    cov = float(np.cov(p, b)[0, 1])
    var_b = float(np.var(b, ddof=1))
    beta = cov / var_b if var_b > 0 else 1.0
    alpha = ann_ret - (RISK_FREE_RATE + beta * (bench_ann_ret - RISK_FREE_RATE))

    cum_p = (1.0 + p).cumprod()
    peak_p = cum_p.cummax()
    dd_p = (cum_p - peak_p) / peak_p
    max_dd = float(dd_p.min())

    cum_b = (1.0 + b).cumprod()
    peak_b = cum_b.cummax()
    max_dd_b = float(((cum_b - peak_b) / peak_b).min())

    var_95_1d_pct = float(np.percentile(p, 5))
    cvar_95_1d_pct = float(p[p <= var_95_1d_pct].mean()) if (p <= var_95_1d_pct).any() else var_95_1d_pct
    var_95_1d_inr = float(abs(var_95_1d_pct) * portfolio_value)
    var_95_1m_inr = float(var_95_1d_inr * np.sqrt(21))

    return {
        "annualized_return_pct": round(ann_ret * 100.0, 2),
        "benchmark_return_pct": round(bench_ann_ret * 100.0, 2),
        "annualized_volatility_pct": round(ann_vol * 100.0, 2),
        "benchmark_volatility_pct": round(bench_ann_vol * 100.0, 2),
        "sharpe_ratio": round(sharpe, 2),
        "sortino_ratio": round(sortino, 2),
        "beta": round(beta, 2),
        "alpha_pct": round(alpha * 100.0, 2),
        "max_drawdown_pct": round(max_dd * 100.0, 2),
        "benchmark_max_drawdown_pct": round(max_dd_b * 100.0, 2),
        "var_95_1d_pct": round(abs(var_95_1d_pct) * 100.0, 2),
        "var_95_1d_inr": round(var_95_1d_inr, 2),
        "cvar_95_1d_pct": round(abs(cvar_95_1d_pct) * 100.0, 2),
        "var_95_1m_inr": round(var_95_1m_inr, 2),
        "trading_days": int(len(aligned)),
    }


def _get_current_weights_and_holdings(owner_id: int = 1) -> tuple[dict[str, float], float, list[dict[str, Any]]]:
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT h.symbol, h.instrument, h.qty, h.avg_price, h.invested_value, h.snapshot_ltp,
                   q.ltp AS live_ltp, q.sector, q.pe_ratio, q.drawdown_from_52w_pct
            FROM holdings h
            LEFT JOIN market_quotes q ON h.symbol = q.symbol
            WHERE h.owner_id = ?
            """,
            (owner_id,),
        ).fetchall()
    items = []
    total_val = 0.0
    for r in rows:
        d = dict(r)
        ltp = d["live_ltp"] if d["live_ltp"] is not None else d["snapshot_ltp"]
        cur_val = ltp * d["qty"]
        d["ltp"] = ltp
        d["current_value"] = cur_val
        d["net_pnl"] = cur_val - d["invested_value"]
        d["net_chg_pct"] = (d["net_pnl"] / d["invested_value"] * 100.0) if d["invested_value"] else 0.0
        total_val += cur_val
        items.append(d)

    weights = {d["symbol"]: (d["current_value"] / total_val) if total_val else 0.0 for d in items}
    return weights, total_val, items


def get_quant_overview(owner_id: int = 1) -> dict[str, Any]:
    weights, total_val, holdings = _get_current_weights_and_holdings(owner_id)
    if not holdings:
        return {
            "empty": True,
            "metrics": {},
            "equity_curve": [],
            "correlation": {"avg_pairwise_correlation": 0.0, "high_risk_pairs": []},
            "scorecard": [],
        }
    prices = _load_price_matrix(owner_id)
    if prices.empty or "^NSEI" not in prices.columns:
        return {"empty": True, "error": "Price history unavailable", "metrics": {}, "equity_curve": [], "correlation": {"avg_pairwise_correlation": 0.0, "high_risk_pairs": []}, "scorecard": []}

    stock_cols = [s for s in weights if s in prices.columns]
    if not stock_cols:
        return {"empty": True, "error": "No matching price history for holdings", "metrics": {}, "equity_curve": [], "correlation": {"avg_pairwise_correlation": 0.0, "high_risk_pairs": []}, "scorecard": []}
    returns = prices[stock_cols + ["^NSEI"]].pct_change(fill_method=None)
    bench_ret = returns["^NSEI"].dropna()

    # Weighted daily portfolio return (renormalizing over available stocks each day)
    w_vec = pd.Series({s: weights[s] for s in stock_cols})
    stock_rets = returns[stock_cols]
    valid_mask = stock_rets.notna()
    daily_w_sum = valid_mask.mul(w_vec, axis=1).sum(axis=1)
    port_ret = stock_rets.fillna(0.0).mul(w_vec, axis=1).sum(axis=1) / daily_w_sum.replace(0, np.nan)
    port_ret = port_ret.dropna()

    metrics = _compute_portfolio_metrics(port_ret, bench_ret, total_val)

    # Normalized equity curve (base 100) + drawdown series (sample every 2 days if >160 pts)
    aligned = pd.concat([port_ret.rename("p"), bench_ret.rename("b")], axis=1).dropna()
    cum_p = (1.0 + aligned["p"]).cumprod() * 100.0
    cum_b = (1.0 + aligned["b"]).cumprod() * 100.0
    dd_p = ((cum_p - cum_p.cummax()) / cum_p.cummax()) * 100.0
    dd_b = ((cum_b - cum_b.cummax()) / cum_b.cummax()) * 100.0

    curve = []
    for dt in aligned.index:
        curve.append(
            {
                "date": dt,
                "portfolio": round(float(cum_p.loc[dt]), 2),
                "nifty50": round(float(cum_b.loc[dt]), 2),
                "portfolio_dd": round(float(dd_p.loc[dt]), 2),
                "nifty50_dd": round(float(dd_b.loc[dt]), 2),
            }
        )

    # Pairwise correlation risk (using stocks with >= 60 days of history)
    corr_cols = [s for s in stock_cols if stock_rets[s].dropna().shape[0] >= 60]
    corr_matrix = stock_rets[corr_cols].corr()
    pairs = []
    corr_vals = []
    for i in range(len(corr_cols)):
        for j in range(i + 1, len(corr_cols)):
            v = corr_matrix.iloc[i, j]
            if pd.notna(v):
                fv = float(v)
                corr_vals.append(fv)
                if fv >= 0.45:
                    s1, s2 = corr_cols[i], corr_cols[j]
                    pairs.append(
                        {
                            "stock_a": s1,
                            "stock_b": s2,
                            "correlation": round(fv, 2),
                            "combined_weight_pct": round((weights[s1] + weights[s2]) * 100.0, 2),
                        }
                    )
    pairs.sort(key=lambda x: x["correlation"], reverse=True)
    avg_corr = round(float(np.mean(corr_vals)), 2) if corr_vals else 0.0

    # Multi-factor stock scorecard (0–100)
    nifty_6m = None
    nifty_s = prices["^NSEI"].dropna()
    if len(nifty_s) >= 126:
        nifty_6m = float((nifty_s.iloc[-1] / nifty_s.iloc[-126] - 1.0) * 100.0)

    scorecard = []
    for h in holdings:
        sym = h["symbol"]
        s_prices = prices[sym].dropna() if sym in prices.columns else pd.Series(dtype=float)
        s_ret = s_prices.pct_change().dropna()
        ltp = h["ltp"]

        sma50 = float(s_prices.rolling(50).mean().iloc[-1]) if len(s_prices) >= 50 else None
        sma200 = float(s_prices.rolling(200).mean().iloc[-1]) if len(s_prices) >= 200 else None
        rsi14 = _compute_rsi(s_prices, 14)

        ret_6m = (
            float((s_prices.iloc[-1] / s_prices.iloc[-126] - 1.0) * 100.0)
            if len(s_prices) >= 126
            else (
                float((s_prices.iloc[-1] / s_prices.iloc[0] - 1.0) * 100.0)
                if len(s_prices) >= 10
                else None
            )
        )
        rel_6m = (ret_6m - nifty_6m) if (ret_6m is not None and nifty_6m is not None) else None

        ann_vol = float(s_ret.std(ddof=1) * np.sqrt(TRADING_DAYS) * 100.0) if len(s_ret) >= 20 else None

        # Stock beta vs NIFTY 50
        beta = None
        if len(s_ret) >= 20:
            al = pd.concat([s_ret.rename("s"), bench_ret.rename("b")], axis=1).dropna()
            if len(al) >= 20 and al["b"].var(ddof=1) > 0:
                beta = float(np.cov(al["s"], al["b"])[0, 1] / al["b"].var(ddof=1))

        # Trend regime
        if sma50 and sma200:
            if ltp > sma50 and sma50 > sma200:
                trend = "Strong Uptrend"
                trend_score = 25
            elif ltp > sma200:
                trend = "Uptrend Pullback"
                trend_score = 18
            elif ltp > sma50:
                trend = "Recovery Bounce"
                trend_score = 12
            else:
                trend = "Downtrend (<200 DMA)"
                trend_score = 4
        elif sma50:
            trend = "Above 50 DMA" if ltp > sma50 else "Below 50 DMA"
            trend_score = 18 if ltp > sma50 else 8
        else:
            trend = "Recent Listing"
            trend_score = 12

        # Momentum score (0–25)
        mom_score = 12
        if rel_6m is not None:
            mom_score = int(np.clip(12.5 + rel_6m * 0.4, 0, 25))

        # Risk score (0–25): lower vol & lower drawdown = higher score
        vol_pen = min(15.0, max(0.0, ((ann_vol or 30.0) - 18.0) * 0.4))
        dd_pen = min(10.0, max(0.0, abs(min(0.0, h["drawdown_from_52w_pct"] or 0.0)) * 0.25))
        risk_score = int(np.clip(25.0 - vol_pen - dd_pen, 0, 25))

        # P&L / Conviction score (0–25)
        pnl_score = int(np.clip(12.5 + h["net_chg_pct"] * 0.35, 0, 25))

        health_score = int(np.clip(trend_score + mom_score + risk_score + pnl_score, 0, 100))

        # Quadrant classification (Volatility vs Net P&L%)
        v_val = ann_vol if ann_vol is not None else 30.0
        if h["net_chg_pct"] >= 0 and v_val < 32.0:
            quadrant = "Steady Compounders"
        elif h["net_chg_pct"] >= 0 and v_val >= 32.0:
            quadrant = "High-Beta Leaders"
        elif h["net_chg_pct"] < 0 and v_val < 32.0:
            quadrant = "Sluggish / Watch"
        else:
            quadrant = "High-Risk Laggards"

        scorecard.append(
            {
                "symbol": sym,
                "instrument": h["instrument"],
                "sector": h["sector"] or "Other",
                "weight_pct": round(weights[sym] * 100.0, 2),
                "ltp": round(ltp, 2),
                "net_chg_pct": round(h["net_chg_pct"], 2),
                "net_pnl": round(h["net_pnl"], 2),
                "sma50": round(sma50, 2) if sma50 else None,
                "sma200": round(sma200, 2) if sma200 else None,
                "trend_regime": trend,
                "rsi14": round(rsi14, 1) if rsi14 is not None else None,
                "ret_6m_pct": round(ret_6m, 2) if ret_6m is not None else None,
                "rel_strength_6m": round(rel_6m, 2) if rel_6m is not None else None,
                "beta": round(beta, 2) if beta is not None else None,
                "ann_volatility_pct": round(ann_vol, 2) if ann_vol is not None else None,
                "health_score": health_score,
                "quadrant": quadrant,
            }
        )

    scorecard.sort(key=lambda x: x["health_score"], reverse=True)

    return {
        "metrics": metrics,
        "equity_curve": curve,
        "correlation": {
            "avg_pairwise_correlation": avg_corr,
            "high_risk_pairs": pairs[:12],
        },
        "scorecard": scorecard,
    }


def simulate_rebalance(
    exclude_symbols: list[str],
    reallocate_to: str = "nifty",
    owner_id: int = 1,
) -> dict[str, Any]:
    """Simulate dropping selected holdings and reallocating their capital."""
    weights, total_val, holdings = _get_current_weights_and_holdings(owner_id)
    if not holdings:
        return {"error": "No holdings found to simulate"}
    prices = _load_price_matrix(owner_id)
    if prices.empty or "^NSEI" not in prices.columns:
        return {"error": "Price history unavailable"}

    exclude_set = {s.strip().upper() for s in exclude_symbols}
    stock_cols = [s for s in weights if s in prices.columns]
    returns = prices[stock_cols + ["^NSEI"]].pct_change(fill_method=None)
    bench_ret = returns["^NSEI"].dropna()

    # Baseline portfolio return
    w_base = pd.Series({s: weights[s] for s in stock_cols})
    stock_rets = returns[stock_cols]
    valid_base = stock_rets.notna()
    p_base = (
        stock_rets.fillna(0.0).mul(w_base, axis=1).sum(axis=1)
        / valid_base.mul(w_base, axis=1).sum(axis=1).replace(0, np.nan)
    ).dropna()

    before_metrics = _compute_portfolio_metrics(p_base, bench_ret, total_val)

    # Build new weights
    freed_weight = sum(weights[s] for s in stock_cols if s in exclude_set)
    freed_capital = freed_weight * total_val
    kept = [s for s in stock_cols if s not in exclude_set]

    if not kept and reallocate_to != "nifty":
        return {"error": "Cannot exclude all holdings unless reallocating to NIFTY 50"}

    w_new: dict[str, float] = {s: weights[s] for s in kept}
    nifty_weight = 0.0
    cash_weight = 0.0

    if reallocate_to == "nifty":
        nifty_weight = freed_weight
    elif reallocate_to == "cash":
        cash_weight = freed_weight
    elif reallocate_to == "top_winners":
        top5 = [
            h["symbol"]
            for h in sorted(holdings, key=lambda x: x["net_chg_pct"], reverse=True)
            if h["symbol"] in kept
        ][:5]
        if top5:
            add_each = freed_weight / len(top5)
            for s in top5:
                w_new[s] = w_new.get(s, 0.0) + add_each
    else:  # pro_rata
        kept_sum = sum(w_new.values())
        if kept_sum > 0:
            for s in w_new:
                w_new[s] = w_new[s] / kept_sum

    # Compute simulated daily returns
    w_new_series = pd.Series(w_new)
    if kept:
        kept_rets = returns[kept]
        valid_new = kept_rets.notna()
        active_w = valid_new.mul(w_new_series, axis=1).sum(axis=1)
        eq_part = kept_rets.fillna(0.0).mul(w_new_series, axis=1).sum(axis=1)
    else:
        active_w = pd.Series(0.0, index=returns.index)
        eq_part = pd.Series(0.0, index=returns.index)

    # Cash earns risk-free daily rate; NIFTY earns ^NSEI daily return
    daily_rf = RISK_FREE_RATE / TRADING_DAYS
    total_active_w = active_w + nifty_weight + cash_weight
    p_sim = (
        eq_part + returns["^NSEI"].fillna(0.0) * nifty_weight + daily_rf * cash_weight
    ) / total_active_w.replace(0, np.nan)
    p_sim = p_sim.dropna()

    after_metrics = _compute_portfolio_metrics(p_sim, bench_ret, total_val)

    return {
        "excluded_count": len(exclude_set & set(stock_cols)),
        "kept_count": len(kept),
        "freed_capital_inr": round(freed_capital, 2),
        "freed_weight_pct": round(freed_weight * 100.0, 2),
        "reallocate_to": reallocate_to,
        "before": before_metrics,
        "after": after_metrics,
        "deltas": {
            "return_pct": round(
                after_metrics.get("annualized_return_pct", 0)
                - before_metrics.get("annualized_return_pct", 0),
                2,
            ),
            "volatility_pct": round(
                after_metrics.get("annualized_volatility_pct", 0)
                - before_metrics.get("annualized_volatility_pct", 0),
                2,
            ),
            "sharpe_ratio": round(
                after_metrics.get("sharpe_ratio", 0) - before_metrics.get("sharpe_ratio", 0),
                2,
            ),
            "beta": round(
                after_metrics.get("beta", 0) - before_metrics.get("beta", 0),
                2,
            ),
            "max_drawdown_pct": round(
                after_metrics.get("max_drawdown_pct", 0)
                - before_metrics.get("max_drawdown_pct", 0),
                2,
            ),
        },
    }
