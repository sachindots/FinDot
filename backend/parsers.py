import csv
import io
import re
from datetime import datetime
from pathlib import Path
from typing import Any

import openpyxl


def _clean_num(val: Any) -> float:
    if val is None:
        return 0.0
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).replace("₹", "").replace(",", "").replace("%", "").strip()
    if not s or s in ("-", "--", "NA", "N/A"):
        return 0.0
    return float(s)


def _parse_date_dmy(val: Any) -> str | None:
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.strftime("%Y-%m-%d")
    s = str(val).replace("*", "").strip()
    if not s:
        return None
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d-%b-%Y", "%d %b %Y"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


# Special Yahoo Finance overrides where NSE ticker differs from standard <SYMBOL>.NS
YAHOO_SYMBOL_OVERRIDES: dict[str, str] = {
    "PGINVIT-IV": "PGINVIT.NS",
}

# Common company name -> NSE symbol fallback for Groww or plain-name exports
COMPANY_TO_NSE: dict[str, str] = {
    "HDFC BANK": "HDFCBANK",
    "TATA CONSULTANCY SERVICES": "TCS",
    "RELIANCE INDUSTRIES": "RELIANCE",
    "INFOSYS": "INFY",
    "ICICI BANK": "ICICIBANK",
    "STATE BANK OF INDIA": "SBIN",
    "BAJAJ FINANCE": "BAJFINANCE",
    "ITC": "ITC",
    "TATA MOTORS": "TATAMOTORS",
    "SUN PHARMACEUTICAL": "SUNPHARMA",
    "BHARTI AIRTEL": "BHARTIARTL",
    "LARSEN & TOUBRO": "LT",
    "AXIS BANK": "AXISBANK",
    "KOTAK MAHINDRA BANK": "KOTAKBANK",
    "HINDUSTAN UNILEVER": "HINDUNILVR",
    "MARUTI SUZUKI": "MARUTI",
    "ASIAN PAINTS": "ASIANPAINT",
    "TITAN": "TITAN",
    "WIPRO": "WIPRO",
    "HCL TECHNOLOGIES": "HCLTECH",
}


def normalize_instrument(instrument: str) -> tuple[str, str, str]:
    raw = str(instrument).strip().upper()
    raw = re.sub(r"\.NS$", "", raw)
    raw = re.sub(r"\.BO$", "", raw)
    if "-" in raw:
        symbol, series = raw.rsplit("-", 1)
    else:
        symbol, series = raw, "EQ"
    # If company name matched in lookup, map to NSE symbol
    cleaned_alpha = re.sub(r"\s+(LTD|LIMITED|INDIA)\.?$", "", symbol).strip()
    if cleaned_alpha in COMPANY_TO_NSE:
        symbol = COMPANY_TO_NSE[cleaned_alpha]
        raw = f"{symbol}-{series}"
    symbol = re.sub(r"[^A-Z0-9&]", "", symbol) or symbol
    if "-" not in raw:
        raw = f"{symbol}-{series}"
    yahoo_sym = YAHOO_SYMBOL_OVERRIDES.get(raw, f"{symbol}.NS")
    return symbol, series, yahoo_sym


# Canonical target fields -> candidate column headers per broker preset
BROKER_FIELD_ALIASES: dict[str, list[str]] = {
    "instrument": [
        "Instrument",
        "Trading Symbol",
        "Symbol",
        "Scrip",
        "Scrip Name",
        "Stock Name",
        "Stock",
        "Ticker",
        "Company",
    ],
    "qty": ["Qty", "Qty.", "Quantity", "Net Qty", "Shares", "Units"],
    "avg_price": [
        "Avg Price",
        "Avg. cost",
        "Average buy price",
        "Average Price",
        "Buy Avg",
        "Avg Cost",
        "Buy Price",
        "Cost Price",
    ],
    "ltp": [
        "LTP",
        "Closing price",
        "Last Traded Price",
        "Current Price",
        "CMP",
        "Close",
        "Market Price",
    ],
    "invested_value": ["Invested Value", "Buy Value", "Invested", "Cost Value"],
    "current_value": ["Current Value", "Cur. val", "Market Value", "Present Value"],
    "day_pnl": ["Day's P&L", "Day P&L", "Day Chg"],
    "day_chg_pct": ["Day's Chg%", "Day chg.", "Day %", "1D Change %"],
    "net_pnl": ["Net P&L", "P&L", "Unrealized P&L", "Overall P&L"],
    "net_chg_pct": ["Net chg%", "Net chg.", "Net %", "P&L %"],
    "purchase_date": ["Purchase Date", "Buy Date", "Date", "Trade Date"],
    "user_id": ["UserId", "Client ID", "Account"],
}


def _read_tabular_rows(content: bytes, filename: str) -> tuple[list[str], list[dict[str, str]]]:
    fname = filename.lower()
    if fname.endswith((".xlsx", ".xls")):
        wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
        ws = wb.active
        all_rows = list(ws.iter_rows(values_only=True))
        # Find the first row that looks like a header (>= 2 non-empty string cells)
        header_idx = 0
        for idx, r in enumerate(all_rows[:25]):
            non_empty = [str(c).strip() for c in r if c is not None and str(c).strip()]
            if len(non_empty) >= 2 and any(
                k in " ".join(non_empty).lower()
                for k in ("symbol", "instrument", "stock", "scrip", "qty", "quantity", "avg")
            ):
                header_idx = idx
                break
        raw_headers = [str(c).strip() if c is not None else "" for c in all_rows[header_idx]]
        headers = [h for h in raw_headers if h]
        rows: list[dict[str, str]] = []
        for r in all_rows[header_idx + 1 :]:
            row_dict = {}
            for i, h in enumerate(raw_headers):
                if h and i < len(r):
                    row_dict[h] = "" if r[i] is None else str(r[i]).strip()
            if any(row_dict.values()):
                rows.append(row_dict)
        return headers, rows

    text = content.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    headers = [h.strip() for h in (reader.fieldnames or []) if h and h.strip()]
    rows = []
    for r in reader:
        cleaned = {k.strip(): (v or "").strip() for k, v in r.items() if k and k.strip()}
        if any(cleaned.values()):
            rows.append(cleaned)
    return headers, rows


def detect_broker_format(headers: list[str]) -> str:
    hset = {h.strip().lower() for h in headers}
    if "instrument" in hset and "avg. cost" in hset and "cur. val" in hset:
        return "zerodha"
    if ("stock name" in hset or "symbol" in hset) and "average buy price" in hset:
        return "groww"
    if "trading symbol" in hset and ("last traded price" in hset or "average price" in hset):
        return "upstox"
    if ("symbol" in hset or "trading symbol" in hset) and ("buy avg" in hset or "avg price" in hset):
        return "angelone"
    if "instrument" in hset and "avg price" in hset and "invested value" in hset:
        return "iifl"
    return "generic"


def suggest_column_mapping(headers: list[str]) -> dict[str, str]:
    lower_to_actual = {h.lower(): h for h in headers}
    mapping: dict[str, str] = {}
    for field, aliases in BROKER_FIELD_ALIASES.items():
        for alias in aliases:
            if alias.lower() in lower_to_actual:
                mapping[field] = lower_to_actual[alias.lower()]
                break
    return mapping


def detect_broker_and_preview(content: bytes, filename: str) -> dict[str, Any]:
    headers, rows = _read_tabular_rows(content, filename)
    detected = detect_broker_format(headers)
    suggested = suggest_column_mapping(headers)
    parsed_preview = parse_universal_holdings(content, filename, broker_hint=detected, column_map=suggested)
    return {
        "detected_broker": detected,
        "headers": headers,
        "suggested_map": suggested,
        "total_rows": len(parsed_preview),
        "preview_rows": parsed_preview[:5],
    }


def parse_universal_holdings(
    source: Path | bytes | str,
    filename: str = "holdings.csv",
    broker_hint: str | None = None,
    column_map: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    if isinstance(source, Path):
        content = source.read_bytes()
        filename = source.name
    elif isinstance(source, str):
        content = source.encode("utf-8")
    else:
        content = source

    headers, rows = _read_tabular_rows(content, filename)
    if not headers or not rows:
        return []

    suggested = suggest_column_mapping(headers)
    cmap = {**suggested, **(column_map or {})}

    inst_col = cmap.get("instrument")
    qty_col = cmap.get("qty")
    avg_col = cmap.get("avg_price")
    if not inst_col or not qty_col:
        return []

    ltp_col = cmap.get("ltp")
    inv_col = cmap.get("invested_value")
    cur_col = cmap.get("current_value")
    day_pnl_col = cmap.get("day_pnl")
    day_pct_col = cmap.get("day_chg_pct")
    net_pnl_col = cmap.get("net_pnl")
    net_pct_col = cmap.get("net_chg_pct")
    date_col = cmap.get("purchase_date")
    uid_col = cmap.get("user_id")

    holdings: list[dict[str, Any]] = []
    for row in rows:
        raw_inst = (row.get(inst_col) or "").strip()
        raw_qty = (row.get(qty_col) or "").strip()
        if not raw_inst or not raw_qty:
            continue
        if raw_inst.lower() in ("total", "grand total", "invested value"):
            continue
        try:
            qty = _clean_num(raw_qty)
        except ValueError:
            continue
        if qty <= 0:
            continue

        symbol, series, yahoo_symbol = normalize_instrument(raw_inst)
        instrument_norm = f"{symbol}-{series}"
        avg_price = _clean_num(row.get(avg_col)) if avg_col else 0.0
        ltp = _clean_num(row.get(ltp_col)) if ltp_col else avg_price
        if ltp <= 0 and avg_price > 0:
            ltp = avg_price

        invested = _clean_num(row.get(inv_col)) if inv_col and row.get(inv_col) else round(qty * avg_price, 2)
        if avg_price <= 0 and invested > 0:
            avg_price = invested / qty
        current_val = _clean_num(row.get(cur_col)) if cur_col and row.get(cur_col) else round(qty * ltp, 2)

        net_pnl = _clean_num(row.get(net_pnl_col)) if net_pnl_col and row.get(net_pnl_col) else round(current_val - invested, 2)
        net_chg_pct = (
            _clean_num(row.get(net_pct_col))
            if net_pct_col and row.get(net_pct_col)
            else ((net_pnl / invested * 100.0) if invested else 0.0)
        )
        day_pnl = _clean_num(row.get(day_pnl_col)) if day_pnl_col else 0.0
        day_chg_pct = _clean_num(row.get(day_pct_col)) if day_pct_col else 0.0
        purchase_date = _parse_date_dmy(row.get(date_col)) if date_col else None

        holdings.append(
            {
                "user_id": (row.get(uid_col) or (broker_hint or "UPLOAD")).strip() if uid_col else (broker_hint or "UPLOAD"),
                "instrument": instrument_norm,
                "symbol": symbol,
                "series": series,
                "yahoo_symbol": yahoo_symbol,
                "qty": qty,
                "avg_price": avg_price,
                "snapshot_ltp": ltp,
                "invested_value": invested,
                "snapshot_current_value": current_val,
                "snapshot_day_pnl": day_pnl,
                "snapshot_day_chg_pct": day_chg_pct,
                "snapshot_net_pnl": net_pnl,
                "snapshot_net_chg_pct": net_chg_pct,
                "purchase_date": purchase_date,
            }
        )
    return holdings


def parse_iifl_holdings_csv(source: Path | bytes | str) -> list[dict[str, Any]]:
    return parse_universal_holdings(source, filename="holdings.csv", broker_hint="iifl")


def parse_iifl_realized_xlsx(source: Path | bytes) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, str]]:
    if isinstance(source, bytes):
        wb = openpyxl.load_workbook(io.BytesIO(source), data_only=True)
    else:
        wb = openpyxl.load_workbook(source, data_only=True)

    ws = wb["PnlRealizedNew"] if "PnlRealizedNew" in wb.sheetnames else wb.active

    meta: dict[str, str] = {}
    report_updated = ws["AF5"].value
    if report_updated:
        meta["realized_report_updated"] = str(report_updated).strip()
    header_info = ws["F8"].value
    if header_info:
        meta["realized_report_header"] = str(header_info).strip()

    trades: list[dict[str, Any]] = []
    charges: list[dict[str, Any]] = []

    current_scrip: str | None = None
    current_isin: str | None = None
    grand_total_row: int | None = None

    for r in range(11, ws.max_row + 1):
        scrip = ws[f"D{r}"].value
        isin = ws[f"J{r}"].value
        qty = ws[f"L{r}"].value
        buy_date_raw = ws[f"M{r}"].value
        sell_date_raw = ws[f"Z{r}"].value

        if scrip and str(scrip).strip().lower() == "grand total":
            grand_total_row = r
            break

        if scrip:
            current_scrip = str(scrip).strip()
            current_isin = str(isin).strip() if isin else ""
            continue

        if current_scrip and (buy_date_raw or sell_date_raw):
            buy_date = _parse_date_dmy(buy_date_raw)
            sell_date = _parse_date_dmy(sell_date_raw)
            holding_days = None
            if buy_date and sell_date:
                try:
                    d1 = datetime.strptime(buy_date, "%Y-%m-%d")
                    d2 = datetime.strptime(sell_date, "%Y-%m-%d")
                    holding_days = (d2 - d1).days
                except ValueError:
                    holding_days = None

            trades.append(
                {
                    "scrip_name": current_scrip,
                    "isin": current_isin or "",
                    "qty": _clean_num(qty),
                    "buy_date": buy_date,
                    "sell_date": sell_date,
                    "buy_avg_rate": _clean_num(ws[f"Q{r}"].value),
                    "buy_charges": _clean_num(ws[f"T{r}"].value),
                    "buy_value": _clean_num(ws[f"W{r}"].value),
                    "sell_avg_rate": _clean_num(ws[f"AA{r}"].value),
                    "sell_charges": _clean_num(ws[f"AC{r}"].value),
                    "sell_value": _clean_num(ws[f"AD{r}"].value),
                    "lt_pl": _clean_num(ws[f"AE{r}"].value),
                    "st_pl": _clean_num(ws[f"AG{r}"].value),
                    "intraday_pl": _clean_num(ws[f"AH{r}"].value),
                    "tax_exempt_pl": _clean_num(ws[f"AI{r}"].value),
                    "total_pl": _clean_num(ws[f"AJ{r}"].value),
                    "holding_days": holding_days,
                }
            )

    if grand_total_row:
        in_charges = False
        for r in range(grand_total_row + 1, min(ws.max_row + 1, grand_total_row + 15)):
            label = ws[f"H{r}"].value
            amount = ws[f"N{r}"].value
            if not label:
                continue
            label_s = str(label).strip()
            if label_s.lower() == "charges":
                in_charges = True
                continue
            if in_charges:
                if label_s.lower() == "total":
                    break
                charges.append({"charge_type": label_s, "amount": _clean_num(amount)})

    return trades, charges, meta
