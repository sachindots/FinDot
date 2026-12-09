from datetime import datetime, timezone
from typing import Any

import httpx

from db import db_session
from parsers import normalize_instrument

XTS_BASE_URL = "https://ttblaze.iifl.com"


def test_iifl_connection(
    interactive_key: str | None,
    interactive_secret: str | None,
    market_key: str | None = None,
    market_secret: str | None = None,
) -> dict[str, Any]:
    """Validate credentials against IIFL XTS Blaze login endpoints without persisting tokens."""
    results: dict[str, Any] = {
        "interactive": {"configured": bool(interactive_key and interactive_secret), "ok": False, "message": "Not configured"},
        "market_data": {"configured": bool(market_key and market_secret), "ok": False, "message": "Not configured"},
    }

    with httpx.Client(timeout=10.0) as client:
        if interactive_key and interactive_secret:
            try:
                resp = client.post(
                    f"{XTS_BASE_URL}/interactive/user/session",
                    json={
                        "appKey": interactive_key.strip(),
                        "secretKey": interactive_secret.strip(),
                        "source": "WEBAPI",
                    },
                )
                data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
                token = (data.get("result") or {}).get("token")
                if resp.status_code == 200 and token:
                    results["interactive"] = {
                        "configured": True,
                        "ok": True,
                        "message": "Connected to IIFL XTS Interactive API",
                    }
                else:
                    msg = data.get("description") or data.get("message") or f"HTTP {resp.status_code}"
                    results["interactive"] = {"configured": True, "ok": False, "message": msg}
            except Exception as exc:
                results["interactive"] = {"configured": True, "ok": False, "message": f"Connection error: {exc}"}

        if market_key and market_secret:
            try:
                resp = client.post(
                    f"{XTS_BASE_URL}/apimarketdata/auth/login",
                    json={
                        "appKey": market_key.strip(),
                        "secretKey": market_secret.strip(),
                        "source": "WEBAPI",
                    },
                )
                data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
                token = (data.get("result") or {}).get("token")
                if resp.status_code == 200 and token:
                    results["market_data"] = {
                        "configured": True,
                        "ok": True,
                        "message": "Connected to IIFL XTS Market Data API",
                    }
                else:
                    msg = data.get("description") or data.get("message") or f"HTTP {resp.status_code}"
                    results["market_data"] = {"configured": True, "ok": False, "message": msg}
            except Exception as exc:
                results["market_data"] = {"configured": True, "ok": False, "message": f"Connection error: {exc}"}

    return results


def sync_iifl_holdings(owner_id: int, interactive_key: str, interactive_secret: str) -> dict[str, Any]:
    """Authenticate with IIFL XTS Interactive API and import live demat holdings."""
    if not interactive_key or not interactive_secret:
        return {"ok": False, "imported": 0, "message": "IIFL Interactive API Key & Secret are required."}

    try:
        with httpx.Client(timeout=12.0) as client:
            login_resp = client.post(
                f"{XTS_BASE_URL}/interactive/user/session",
                json={
                    "appKey": interactive_key.strip(),
                    "secretKey": interactive_secret.strip(),
                    "source": "WEBAPI",
                },
            )
            login_data = login_resp.json()
            token = (login_data.get("result") or {}).get("token")
            if login_resp.status_code != 200 or not token:
                return {
                    "ok": False,
                    "imported": 0,
                    "message": login_data.get("description") or "IIFL XTS authentication failed.",
                }

            h_resp = client.get(
                f"{XTS_BASE_URL}/interactive/portfolio/holdings",
                headers={"authorization": token},
            )
            h_data = h_resp.json()
            raw_list = (h_data.get("result") or {}).get("RMSHoldings", {}).get("Holdings")
            if raw_list is None and isinstance(h_data.get("result"), list):
                raw_list = h_data.get("result")
            if not raw_list:
                return {
                    "ok": False,
                    "imported": 0,
                    "message": "Authenticated with IIFL XTS, but zero holdings were returned.",
                }

            now = datetime.now(timezone.utc).isoformat()
            imported = 0
            with db_session() as conn:
                existing = {
                    r["instrument"]: (r["purchase_date"], r["notes"])
                    for r in conn.execute(
                        "SELECT instrument, purchase_date, notes FROM holdings WHERE owner_id = ?",
                        (owner_id,),
                    ).fetchall()
                }
                conn.execute("DELETE FROM holdings WHERE owner_id = ?", (owner_id,))
                for item in raw_list:
                    raw_sym = (
                        item.get("TradingSymbol")
                        or item.get("NSETradingSymbol")
                        or item.get("ExchangeNSEInstrumentId")
                        or ""
                    )
                    qty = float(item.get("HoldingQuantity") or item.get("Quantity") or 0)
                    if not raw_sym or qty <= 0:
                        continue
                    avg_p = float(item.get("BuyAvgPrice") or item.get("AveragePrice") or 0)
                    ltp = float(item.get("LTP") or item.get("LastTradedPrice") or avg_p)
                    symbol, series, yahoo_sym = normalize_instrument(str(raw_sym))
                    inst = f"{symbol}-{series}"
                    inv = round(qty * avg_p, 2)
                    cur = round(qty * ltp, 2)
                    pnl = round(cur - inv, 2)
                    pct = round((pnl / inv * 100.0) if inv else 0.0, 2)
                    pdate, notes = existing.get(inst, (None, None))
                    conn.execute(
                        """
                        INSERT INTO holdings (
                            owner_id, user_id, instrument, symbol, series, yahoo_symbol,
                            qty, avg_price, snapshot_ltp, invested_value,
                            snapshot_current_value, snapshot_day_pnl, snapshot_day_chg_pct,
                            snapshot_net_pnl, snapshot_net_chg_pct, purchase_date, notes, updated_at
                        ) VALUES (?, 'IIFL-XTS', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?)
                        """,
                        (owner_id, inst, symbol, series, yahoo_sym, qty, avg_p, ltp, inv, cur, pnl, pct, pdate, notes, now),
                    )
                    imported += 1

            return {"ok": True, "imported": imported, "message": f"Synced {imported} holdings from IIFL XTS."}
    except Exception as exc:
        return {"ok": False, "imported": 0, "message": f"IIFL XTS sync error: {exc}"}
