from datetime import datetime, timezone

from db import db_session
from parsers import normalize_instrument

# Realistic ~₹5,00,000 Beginner Starter Portfolio across NSE sectors.
# Intentionally includes one correlated pair (IOC & BPCL) and two laggards (ABFRL, COALINDIA)
# so beginners immediately see personalized risk & educational triggers.
STARTER_HOLDINGS = [
    ("HDFCBANK-EQ", 45, 985.00, 869.00, "2025-03-14"),
    ("ICICIBANK-EQ", 40, 1140.00, 1295.00, "2025-01-18"),
    ("TCS-EQ", 12, 3780.00, 4120.00, "2024-11-10"),
    ("INFY-EQ", 30, 1520.00, 1890.00, "2024-10-05"),
    ("RELIANCE-EQ", 35, 1340.00, 1339.00, "2025-02-20"),
    ("ITC-EQ", 100, 355.00, 304.50, "2025-04-12"),
    ("BAJFINANCE-EQ", 40, 690.00, 1087.90, "2024-06-22"),
    ("SUNPHARMA-EQ", 25, 1540.00, 1810.00, "2025-01-25"),
    ("ASHOKLEY-EQ", 180, 142.00, 150.20, "2025-05-08"),
    ("IOC-EQ", 160, 158.00, 145.00, "2025-06-15"),
    ("BPCL-EQ", 90, 348.00, 293.60, "2025-06-16"),
    ("ABFRL-EQ", 260, 62.00, 37.94, "2025-07-02"),
]

# 24 sample historical trades (2024-2026) demonstrating win rates, STCG vs LTCG, and disposition bias
STARTER_REALIZED_TRADES = [
    ("TATAMOTORS", 20, "2024-03-01", "2024-04-02", 910.0, 1015.0, 32),
    ("INFY", 15, "2024-04-10", "2024-05-08", 1450.0, 1540.0, 28),
    ("WIPRO", 40, "2024-05-02", "2024-06-14", 460.0, 495.0, 43),
    ("SBIN", 35, "2024-06-05", "2024-06-28", 790.0, 845.0, 23),
    ("TITAN", 8, "2024-02-12", "2024-09-18", 3650.0, 3220.0, 219),
    ("HCLTECH", 18, "2024-07-01", "2024-08-12", 1460.0, 1620.0, 42),
    ("COALINDIA", 50, "2024-03-20", "2025-01-10", 465.0, 385.0, 296),
    ("KOTAKBANK", 22, "2024-08-15", "2024-09-20", 1760.0, 1875.0, 36),
    ("MARUTI", 3, "2024-09-02", "2024-10-15", 12200.0, 12850.0, 43),
    ("ONGC", 80, "2024-05-10", "2025-03-14", 278.0, 232.0, 308),
    ("LT", 12, "2024-10-04", "2024-11-18", 3520.0, 3690.0, 45),
    ("AXISBANK", 30, "2024-11-05", "2024-12-09", 1140.0, 1215.0, 34),
    ("ASIANPAINT", 10, "2024-01-18", "2025-04-20", 3120.0, 2410.0, 458),
    ("BEL", 60, "2025-01-10", "2025-02-14", 285.0, 315.0, 35),
    ("TRENT", 6, "2025-02-04", "2025-03-12", 5200.0, 5620.0, 36),
    ("DIVISLAB", 4, "2025-03-15", "2025-04-25", 5400.0, 5950.0, 41),
    ("NHPC", 150, "2024-06-12", "2025-07-02", 99.0, 81.0, 385),
    ("INDHOTEL", 25, "2025-05-06", "2025-06-18", 740.0, 815.0, 43),
    ("BANKBARODA", 70, "2025-07-10", "2025-08-19", 245.0, 268.0, 40),
    ("GAIL", 100, "2024-09-14", "2025-11-20", 224.0, 194.0, 432),
    ("EICHERMOT", 5, "2025-09-02", "2025-10-24", 4950.0, 5340.0, 52),
    ("DELHIVERY", 60, "2025-11-03", "2026-01-15", 390.0, 428.0, 73),
    ("RECLTD", 40, "2025-02-18", "2026-03-22", 415.0, 325.0, 397),
    ("AUBANK", 20, "2026-04-08", "2026-06-12", 710.0, 785.0, 65),
]


def seed_starter_portfolio(owner_id: int) -> dict[str, int]:
    now = datetime.now(timezone.utc).isoformat()
    with db_session() as conn:
        conn.execute("DELETE FROM holdings WHERE owner_id = ?", (owner_id,))
        for inst, qty, avg_p, ltp, pdate in STARTER_HOLDINGS:
            sym, ser, ysym = normalize_instrument(inst)
            inv = round(qty * avg_p, 2)
            cur = round(qty * ltp, 2)
            pnl = round(cur - inv, 2)
            pct = round((pnl / inv * 100.0) if inv else 0.0, 2)
            conn.execute(
                """
                INSERT INTO holdings (
                    owner_id, user_id, instrument, symbol, series, yahoo_symbol,
                    qty, avg_price, snapshot_ltp, invested_value,
                    snapshot_current_value, snapshot_day_pnl, snapshot_day_chg_pct,
                    snapshot_net_pnl, snapshot_net_chg_pct, purchase_date, updated_at
                ) VALUES (?, 'STARTER', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)
                """,
                (owner_id, inst, sym, ser, ysym, qty, avg_p, ltp, inv, cur, pnl, pct, pdate, now),
            )
            conn.execute(
                """
                INSERT OR IGNORE INTO market_quotes (
                    symbol, yahoo_symbol, ltp, prev_close, day_change, day_change_pct,
                    source, fetched_at
                ) VALUES (?, ?, ?, ?, 0, 0, 'snapshot', ?)
                """,
                (sym, ysym, ltp, ltp, now),
            )

        conn.execute("DELETE FROM realized_trades WHERE owner_id = ?", (owner_id,))
        for scrip, qty, bdate, sdate, brate, srate, days in STARTER_REALIZED_TRADES:
            bval = round(qty * brate, 2)
            sval = round(qty * srate, 2)
            pl = round(sval - bval, 2)
            lt_pl = pl if days >= 365 else 0.0
            st_pl = pl if days < 365 else 0.0
            conn.execute(
                """
                INSERT INTO realized_trades (
                    owner_id, scrip_name, isin, qty, buy_date, sell_date,
                    buy_avg_rate, buy_charges, buy_value,
                    sell_avg_rate, sell_charges, sell_value,
                    lt_pl, st_pl, intraday_pl, tax_exempt_pl, total_pl, holding_days
                ) VALUES (?, ?, '', ?, ?, ?, ?, 15, ?, ?, 15, ?, ?, ?, 0, 0, ?, ?)
                """,
                (owner_id, scrip, qty, bdate, sdate, brate, bval, srate, sval, lt_pl, st_pl, pl, days),
            )

        conn.execute("DELETE FROM charges_summary WHERE owner_id = ?", (owner_id,))
        for ctype, amt in [("STT", 1420.0), ("GST", 410.0), ("Stamp Duty", 190.0), ("Regulatory Charges", 85.0)]:
            conn.execute(
                "INSERT INTO charges_summary (owner_id, charge_type, amount) VALUES (?, ?, ?)",
                (owner_id, ctype, amt),
            )

    return {"holdings": len(STARTER_HOLDINGS), "realized_trades": len(STARTER_REALIZED_TRADES)}
