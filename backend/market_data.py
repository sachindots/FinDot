from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from typing import Any

import httpx
import pandas as pd
import yfinance as yf

from db import db_session


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _safe_float(val: Any) -> float | None:
    try:
        if val is None or pd.isna(val):
            return None
        return float(val)
    except Exception:
        return None


def _fetch_nse_fallback(symbols: list[str]) -> dict[str, dict[str, Any]]:
    """Fallback to NSE India public quote API for tickers missing on Yahoo Finance."""
    results: dict[str, dict[str, Any]] = {}
    if not symbols:
        return results

    headers = {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": "https://www.nseindia.com/",
    }
    try:
        with httpx.Client(headers=headers, timeout=10.0, follow_redirects=True) as client:
            # Warm up session cookies
            client.get("https://www.nseindia.com/")
            for sym in symbols:
                try:
                    resp = client.get(
                        "https://www.nseindia.com/api/quote-equity",
                        params={"symbol": sym},
                    )
                    if resp.status_code != 200:
                        continue
                    data = resp.json()
                    pi = data.get("priceInfo") or {}
                    info = data.get("info") or {}
                    ind = data.get("industryInfo") or {}
                    ltp = _safe_float(pi.get("lastPrice"))
                    if ltp is None or ltp <= 0:
                        continue
                    prev_close = _safe_float(pi.get("previousClose")) or ltp
                    day_chg = _safe_float(pi.get("change"))
                    if day_chg is None:
                        day_chg = ltp - prev_close
                    day_chg_pct = _safe_float(pi.get("pChange"))
                    if day_chg_pct is None and prev_close:
                        day_chg_pct = (day_chg / prev_close) * 100.0
                    hl = pi.get("weekHighLow") or {}
                    w52_h = _safe_float(hl.get("max"))
                    w52_l = _safe_float(hl.get("min"))
                    dd = ((ltp - w52_h) / w52_h * 100.0) if (w52_h and w52_h > 0) else None
                    intra = pi.get("intraDayHighLow") or {}
                    results[sym] = {
                        "ltp": ltp,
                        "prev_close": prev_close,
                        "day_change": day_chg,
                        "day_change_pct": day_chg_pct,
                        "day_high": _safe_float(intra.get("max")),
                        "day_low": _safe_float(intra.get("min")),
                        "week52_high": w52_h,
                        "week52_low": w52_l,
                        "drawdown_from_52w_pct": dd,
                        "sector": ind.get("macro") or ind.get("sector"),
                        "industry": ind.get("basicIndustry") or ind.get("industry"),
                        "company_name": info.get("companyName"),
                        "source": "nse",
                    }
                except Exception:
                    continue
    except Exception:
        pass
    return results


def _fetch_single_meta(symbol: str, yahoo_symbol: str) -> tuple[str, dict[str, Any]]:
    try:
        t = yf.Ticker(yahoo_symbol)
        info = t.info or {}
        if not info or (not info.get("regularMarketPrice") and not info.get("shortName") and not info.get("sector")):
            return symbol, {}
        return symbol, {
            "sector": info.get("sector"),
            "industry": info.get("industry"),
            "market_cap": _safe_float(info.get("marketCap")),
            "pe_ratio": _safe_float(info.get("trailingPE")),
            "week52_high": _safe_float(info.get("fiftyTwoWeekHigh")),
            "week52_low": _safe_float(info.get("fiftyTwoWeekLow")),
            "company_name": info.get("shortName") or info.get("longName"),
            "ltp": _safe_float(info.get("regularMarketPrice") or info.get("currentPrice")),
            "prev_close": _safe_float(info.get("regularMarketPreviousClose") or info.get("previousClose")),
        }
    except Exception:
        return symbol, {}


def refresh_live_quotes(include_metadata: bool = False, owner_id: int | None = None) -> dict[str, Any]:
    """Fetch live/latest NSE quotes via Yahoo Finance (batch) + NSE fallback."""
    with db_session() as conn:
        if owner_id is not None:
            rows = conn.execute(
                "SELECT DISTINCT symbol, yahoo_symbol, snapshot_ltp FROM holdings WHERE owner_id = ?",
                (owner_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT DISTINCT symbol, yahoo_symbol, snapshot_ltp FROM holdings"
            ).fetchall()
        existing_meta = {
            r["symbol"]: dict(r)
            for r in conn.execute(
                "SELECT symbol, sector, industry, market_cap, pe_ratio, week52_high, week52_low, company_name FROM market_quotes"
            ).fetchall()
        }

    if not rows:
        return {"updated": 0, "live_count": 0, "fallback_count": 0, "benchmark": None}

    sym_to_yahoo = {r["symbol"]: r["yahoo_symbol"] for r in rows}
    yahoo_list = list(sym_to_yahoo.values()) + ["^NSEI"]
    now = _now_iso()

    # 1. Fast batch download for 5-day daily bars (gives LTP, prev_close, day_high, day_low, volume)
    batch_quotes: dict[str, dict[str, Any]] = {}
    benchmark_data: dict[str, Any] | None = None
    try:
        df = yf.download(
            tickers=yahoo_list,
            period="5d",
            interval="1d",
            group_by="ticker",
            auto_adjust=False,
            progress=False,
            threads=True,
        )
        if df is not None and not df.empty:
            is_multi = isinstance(df.columns, pd.MultiIndex)
            for sym, ysym in list(sym_to_yahoo.items()) + [("^NSEI", "^NSEI")]:
                try:
                    sub = df[ysym] if is_multi and ysym in df.columns.get_level_values(0) else (df if not is_multi else None)
                    if sub is None or sub.empty:
                        continue
                    sub = sub.dropna(subset=["Close"])
                    if sub.empty:
                        continue
                    last = sub.iloc[-1]
                    ltp = _safe_float(last["Close"])
                    if ltp is None or ltp <= 0:
                        continue
                    prev_close = _safe_float(sub.iloc[-2]["Close"]) if len(sub) >= 2 else _safe_float(last["Open"]) or ltp
                    day_chg = ltp - prev_close
                    day_chg_pct = (day_chg / prev_close * 100.0) if prev_close else 0.0
                    q = {
                        "ltp": ltp,
                        "prev_close": prev_close,
                        "day_change": day_chg,
                        "day_change_pct": day_chg_pct,
                        "day_high": _safe_float(last.get("High")),
                        "day_low": _safe_float(last.get("Low")),
                        "volume": int(last["Volume"]) if _safe_float(last.get("Volume")) is not None else None,
                        "source": "yfinance",
                    }
                    if sym == "^NSEI":
                        benchmark_data = q
                    else:
                        batch_quotes[sym] = q
                except Exception:
                    continue
    except Exception:
        pass

    # 2. Fetch 1-year high/low quickly in one batch if any ticker lacks 52w high
    need_52w = [
        ysym for sym, ysym in sym_to_yahoo.items()
        if not (existing_meta.get(sym) or {}).get("week52_high") or include_metadata
    ]
    w52_map: dict[str, tuple[float | None, float | None]] = {}
    if need_52w:
        try:
            df1y = yf.download(
                tickers=need_52w + ["^NSEI"],
                period="1y",
                interval="1wk",
                group_by="ticker",
                auto_adjust=False,
                progress=False,
                threads=True,
            )
            if df1y is not None and not df1y.empty:
                is_multi = isinstance(df1y.columns, pd.MultiIndex)
                for sym, ysym in list(sym_to_yahoo.items()) + [("^NSEI", "^NSEI")]:
                    try:
                        sub = df1y[ysym] if is_multi and ysym in df1y.columns.get_level_values(0) else None
                        if sub is None or sub.empty:
                            continue
                        h = _safe_float(sub["High"].max())
                        l = _safe_float(sub["Low"].min())
                        if h or l:
                            w52_map[sym] = (h, l)
                    except Exception:
                        continue
        except Exception:
            pass

    # 3. Enrich sector/industry/PE metadata concurrently for symbols missing it (or when requested)
    meta_targets = [
        (sym, ysym)
        for sym, ysym in sym_to_yahoo.items()
        if include_metadata or not (existing_meta.get(sym) or {}).get("sector")
    ]
    meta_updates: dict[str, dict[str, Any]] = {}
    if meta_targets:
        with ThreadPoolExecutor(max_workers=8) as pool:
            futures = [pool.submit(_fetch_single_meta, sym, ysym) for sym, ysym in meta_targets]
            for fut in as_completed(futures):
                sym, m = fut.result()
                if m:
                    meta_updates[sym] = m

    # 4. NSE fallback for any symbols missing from yfinance batch
    missing_syms = [sym for sym in sym_to_yahoo if sym not in batch_quotes]
    nse_quotes = _fetch_nse_fallback(missing_syms) if missing_syms else {}

    live_count = 0
    nse_count = 0

    with db_session() as conn:
        for sym, ysym in sym_to_yahoo.items():
            prev = existing_meta.get(sym, {})
            bq = batch_quotes.get(sym)
            nq = nse_quotes.get(sym)
            mu = meta_updates.get(sym, {})

            q = bq or nq
            if q:
                if q.get("source") == "nse":
                    nse_count += 1
                else:
                    live_count += 1

                ltp = q["ltp"]
                w52_h = (
                    q.get("week52_high")
                    or mu.get("week52_high")
                    or (w52_map.get(sym) or (None, None))[0]
                    or prev.get("week52_high")
                )
                w52_l = (
                    q.get("week52_low")
                    or mu.get("week52_low")
                    or (w52_map.get(sym) or (None, None))[1]
                    or prev.get("week52_low")
                )
                dd = ((ltp - w52_h) / w52_h * 100.0) if (w52_h and w52_h > 0) else None

                conn.execute(
                    """
                    INSERT INTO market_quotes (
                        symbol, yahoo_symbol, ltp, prev_close, day_change, day_change_pct,
                        day_high, day_low, volume, week52_high, week52_low,
                        drawdown_from_52w_pct, sector, industry, market_cap, pe_ratio,
                        company_name, source, fetched_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(symbol) DO UPDATE SET
                        ltp=excluded.ltp,
                        prev_close=excluded.prev_close,
                        day_change=excluded.day_change,
                        day_change_pct=excluded.day_change_pct,
                        day_high=COALESCE(excluded.day_high, market_quotes.day_high),
                        day_low=COALESCE(excluded.day_low, market_quotes.day_low),
                        volume=COALESCE(excluded.volume, market_quotes.volume),
                        week52_high=COALESCE(excluded.week52_high, market_quotes.week52_high),
                        week52_low=COALESCE(excluded.week52_low, market_quotes.week52_low),
                        drawdown_from_52w_pct=COALESCE(excluded.drawdown_from_52w_pct, market_quotes.drawdown_from_52w_pct),
                        sector=COALESCE(excluded.sector, market_quotes.sector),
                        industry=COALESCE(excluded.industry, market_quotes.industry),
                        market_cap=COALESCE(excluded.market_cap, market_quotes.market_cap),
                        pe_ratio=COALESCE(excluded.pe_ratio, market_quotes.pe_ratio),
                        company_name=COALESCE(excluded.company_name, market_quotes.company_name),
                        source=excluded.source,
                        fetched_at=excluded.fetched_at
                    """,
                    (
                        sym,
                        ysym,
                        ltp,
                        q.get("prev_close"),
                        q.get("day_change"),
                        q.get("day_change_pct"),
                        q.get("day_high"),
                        q.get("day_low"),
                        q.get("volume"),
                        w52_h,
                        w52_l,
                        dd,
                        q.get("sector") or mu.get("sector") or prev.get("sector"),
                        q.get("industry") or mu.get("industry") or prev.get("industry"),
                        mu.get("market_cap") or prev.get("market_cap"),
                        mu.get("pe_ratio") or prev.get("pe_ratio"),
                        q.get("company_name") or mu.get("company_name") or prev.get("company_name"),
                        q.get("source", "yfinance"),
                        now,
                    ),
                )

        if benchmark_data:
            bh, bl = w52_map.get("^NSEI", (None, None))
            conn.execute(
                """
                INSERT OR REPLACE INTO benchmark_quotes (
                    symbol, name, ltp, prev_close, day_change, day_change_pct,
                    week52_high, week52_low, fetched_at
                ) VALUES ('^NSEI', 'NIFTY 50', ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    benchmark_data["ltp"],
                    benchmark_data["prev_close"],
                    benchmark_data["day_change"],
                    benchmark_data["day_change_pct"],
                    bh,
                    bl,
                    now,
                ),
            )

        conn.execute(
            "INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('last_live_refresh', ?, ?)",
            (now, now),
        )

    return {
        "total_symbols": len(sym_to_yahoo),
        "yfinance_updated": live_count,
        "nse_fallback_updated": nse_count,
        "snapshot_only": len(sym_to_yahoo) - live_count - nse_count,
        "benchmark": benchmark_data,
        "fetched_at": now,
    }


PULSE_INDICES = [
    ("^NSEI", "NIFTY 50", "Broad Indian top-50 benchmark"),
    ("^BSESN", "SENSEX", "30-stock BSE blue-chip index"),
    ("^NSEBANK", "BANK NIFTY", "Indian banking & financial bellwether"),
    ("^CNXIT", "NIFTY IT", "Indian IT exporters index"),
    ("^INDIAVIX", "INDIA VIX", "Market fear / expected 30-day volatility"),
]


def fetch_market_pulse(force_refresh: bool = False) -> dict[str, Any]:
    """Fetch live Indian market indices and compute a beginner-friendly Market Mood summary."""
    now = _now_iso()
    symbols = [p[0] for p in PULSE_INDICES]

    with db_session() as conn:
        cached_rows = {
            r["symbol"]: dict(r)
            for r in conn.execute(
                f"SELECT * FROM benchmark_quotes WHERE symbol IN ({','.join('?' for _ in symbols)})",
                symbols,
            ).fetchall()
        }

    # Refresh if cache incomplete or forced
    if force_refresh or len(cached_rows) < len(PULSE_INDICES):
        try:
            df = yf.download(
                tickers=symbols,
                period="5d",
                interval="1d",
                group_by="ticker",
                auto_adjust=False,
                progress=False,
                threads=True,
            )
            if df is not None and not df.empty:
                is_multi = isinstance(df.columns, pd.MultiIndex)
                with db_session() as conn:
                    for sym, name, _desc in PULSE_INDICES:
                        try:
                            sub = (
                                df[sym]
                                if is_multi and sym in df.columns.get_level_values(0)
                                else (df if not is_multi else None)
                            )
                            if sub is None or sub.empty:
                                continue
                            sub = sub.dropna(subset=["Close"])
                            if sub.empty:
                                continue
                            ltp = _safe_float(sub.iloc[-1]["Close"])
                            if ltp is None or ltp <= 0:
                                continue
                            prev = _safe_float(sub.iloc[-2]["Close"]) if len(sub) >= 2 else ltp
                            chg = ltp - prev
                            chg_pct = (chg / prev * 100.0) if prev else 0.0
                            conn.execute(
                                """
                                INSERT OR REPLACE INTO benchmark_quotes (
                                    symbol, name, ltp, prev_close, day_change, day_change_pct,
                                    week52_high, week52_low, fetched_at
                                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                                """,
                                (
                                    sym,
                                    name,
                                    ltp,
                                    prev,
                                    chg,
                                    chg_pct,
                                    cached_rows.get(sym, {}).get("week52_high"),
                                    cached_rows.get(sym, {}).get("week52_low"),
                                    now,
                                ),
                            )
                        except Exception:
                            continue
        except Exception:
            pass

        with db_session() as conn:
            cached_rows = {
                r["symbol"]: dict(r)
                for r in conn.execute(
                    f"SELECT * FROM benchmark_quotes WHERE symbol IN ({','.join('?' for _ in symbols)})",
                    symbols,
                ).fetchall()
            }

    indices = []
    vix_val = None
    nifty_chg = 0.0
    for sym, name, desc in PULSE_INDICES:
        row = cached_rows.get(sym)
        if row:
            indices.append({**row, "description": desc})
            if sym == "^INDIAVIX":
                vix_val = row.get("ltp")
            if sym == "^NSEI":
                nifty_chg = row.get("day_change_pct") or 0.0

    # Plain-English market mood interpreter
    if vix_val is not None and vix_val >= 20:
        mood_label = "Elevated Fear / High Volatility"
        mood_color = "rose"
        mood_guidance = (
            f"India VIX is at {vix_val:.1f} (>20). Expect sharp daily swings; avoid lump-sum "
            "chasing and stick to staggered SIPs or strict position sizing."
        )
    elif vix_val is not None and vix_val >= 15:
        mood_label = "Moderate Chop"
        mood_color = "amber"
        mood_guidance = (
            f"India VIX is at {vix_val:.1f} (normal-to-active band). Focus on quality earnings "
            "and avoid reacting emotionally to single-day dips."
        )
    elif nifty_chg >= 0.4:
        mood_label = "Calm Uptrend"
        mood_color = "emerald"
        mood_guidance = (
            "NIFTY 50 is trending higher with calm volatility"
            + (f" (VIX {vix_val:.1f})." if vix_val else ".")
            + " Good environment to review winners and trail stop-losses calmly."
        )
    else:
        mood_label = "Calm / Range-Bound"
        mood_color = "sky"
        mood_guidance = (
            "Markets are steady with low volatility"
            + (f" (VIX {vix_val:.1f})." if vix_val else ".")
            + " Ideal time to study fundamentals, rebalance laggards, and build your watchlist."
        )

    return {
        "indices": indices,
        "mood": {
            "label": mood_label,
            "color": mood_color,
            "guidance": mood_guidance,
            "vix": round(vix_val, 2) if vix_val is not None else None,
        },
        "fetched_at": now,
    }


def lookup_nse_stock(symbol: str) -> dict[str, Any]:
    """Fetch a beginner-friendly 1-page NSE stock health snapshot."""
    clean = symbol.strip().upper().replace(".NS", "").replace("-EQ", "")
    yahoo_sym = f"{clean}.NS"

    hist = yf.download(yahoo_sym, period="1y", interval="1d", auto_adjust=True, progress=False)
    if hist is None or hist.empty:
        nse = _fetch_nse_fallback([clean]).get(clean)
        if not nse:
            return {"found": False, "symbol": clean, "error": f"Could not find NSE data for {clean}"}
        return {
            "found": True,
            "symbol": clean,
            "yahoo_symbol": yahoo_sym,
            "company_name": nse.get("company_name") or clean,
            "sector": nse.get("sector") or "NSE Equity",
            "industry": nse.get("industry") or "",
            "ltp": round(nse["ltp"], 2),
            "day_change_pct": round(nse["day_change_pct"], 2),
            "week52_high": nse.get("week52_high"),
            "week52_low": nse.get("week52_low"),
            "drawdown_from_52w_pct": round(nse["drawdown_from_52w_pct"], 2) if nse.get("drawdown_from_52w_pct") is not None else None,
            "trend_regime": "Live NSE Quote",
            "plain_english_summary": f"{clean} is trading at ₹{nse['ltp']:.2f} ({nse['day_change_pct']:+.2f}% today).",
            "history": [],
        }

    if isinstance(hist.columns, pd.MultiIndex):
        hist = hist.xs(yahoo_sym, axis=1, level=1, drop_level=True) if yahoo_sym in hist.columns.get_level_values(1) else hist.droplevel(0, axis=1)

    closes = hist["Close"].dropna()
    ltp = float(closes.iloc[-1])
    prev = float(closes.iloc[-2]) if len(closes) >= 2 else ltp
    day_chg_pct = ((ltp - prev) / prev * 100.0) if prev else 0.0
    w52_high = float(hist["High"].max()) if "High" in hist.columns else float(closes.max())
    w52_low = float(hist["Low"].min()) if "Low" in hist.columns else float(closes.min())
    dd_52w = ((ltp - w52_high) / w52_high * 100.0) if w52_high else 0.0
    pos_52w = ((ltp - w52_low) / (w52_high - w52_low) * 100.0) if (w52_high > w52_low) else 50.0

    sma50 = float(closes.rolling(50).mean().iloc[-1]) if len(closes) >= 50 else None
    sma200 = float(closes.rolling(200).mean().iloc[-1]) if len(closes) >= 200 else None

    delta = closes.diff().dropna()
    rsi14 = None
    if len(delta) >= 15:
        ag = delta.clip(lower=0).rolling(14).mean().iloc[-1]
        al = (-delta.clip(upper=0)).rolling(14).mean().iloc[-1]
        if pd.notna(ag) and pd.notna(al):
            rsi14 = 100.0 if al == 0 else float(100.0 - 100.0 / (1.0 + ag / al))

    rets = closes.pct_change().dropna()
    ann_vol = float(rets.std(ddof=1) * (252 ** 0.5) * 100.0) if len(rets) >= 20 else None
    ret_6m = float((closes.iloc[-1] / closes.iloc[-126] - 1.0) * 100.0) if len(closes) >= 126 else None

    _, meta = _fetch_single_meta(clean, yahoo_sym)

    if sma50 and sma200:
        if ltp > sma50 and sma50 > sma200:
            trend = "Strong Uptrend (Above 50 & 200 DMA)"
        elif ltp > sma200:
            trend = "Long-Term Uptrend, Short-Term Pullback"
        elif ltp > sma50:
            trend = "Early Recovery Bounce (<200 DMA)"
        else:
            trend = "Downtrend (Below 50 & 200 DMA)"
    else:
        trend = "Insufficient History for 200-DMA"

    vol_label = (
        "Low Volatility" if (ann_vol or 25) < 22 else "Moderate Volatility" if (ann_vol or 25) < 35 else "High Volatility"
    )
    summary_parts = [
        f"{meta.get('company_name') or clean} trades at ₹{ltp:,.2f} ({day_chg_pct:+.2f}% today), which is {abs(dd_52w):.1f}% below its 52-week high of ₹{w52_high:,.2f}.",
        f"Technical trend: {trend}." + (f" RSI(14) is {rsi14:.1f} ({'overbought zone' if rsi14 >= 70 else 'oversold zone' if rsi14 <= 30 else 'neutral zone'})." if rsi14 else ""),
        f"Risk profile: {vol_label}" + (f" ({ann_vol:.1f}% annualized swing)." if ann_vol else "."),
    ]

    # Sample last 90 trading days for sparkline chart
    tail = closes.tail(90)
    history_pts = [{"date": pd.Timestamp(dt).strftime("%Y-%m-%d"), "close": round(float(val), 2)} for dt, val in tail.items()]

    return {
        "found": True,
        "symbol": clean,
        "yahoo_symbol": yahoo_sym,
        "company_name": meta.get("company_name") or clean,
        "sector": meta.get("sector") or "NSE Equity",
        "industry": meta.get("industry") or "",
        "ltp": round(ltp, 2),
        "day_change_pct": round(day_chg_pct, 2),
        "week52_high": round(w52_high, 2),
        "week52_low": round(w52_low, 2),
        "position_52w_pct": round(pos_52w, 1),
        "drawdown_from_52w_pct": round(dd_52w, 2),
        "sma50": round(sma50, 2) if sma50 else None,
        "sma200": round(sma200, 2) if sma200 else None,
        "rsi14": round(rsi14, 1) if rsi14 is not None else None,
        "ann_volatility_pct": round(ann_vol, 2) if ann_vol is not None else None,
        "ret_6m_pct": round(ret_6m, 2) if ret_6m is not None else None,
        "pe_ratio": round(meta["pe_ratio"], 2) if meta.get("pe_ratio") else None,
        "market_cap": meta.get("market_cap"),
        "trend_regime": trend,
        "plain_english_summary": " ".join(summary_parts),
        "history": history_pts,
    }
