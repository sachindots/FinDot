import sqlite3
from contextlib import contextmanager
from pathlib import Path

import bcrypt

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR.parent
DB_PATH = BASE_DIR / "portfolio.db"


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    return conn


@contextmanager
def db_session():
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def _table_columns(conn: sqlite3.Connection, table_name: str) -> set[str]:
    rows = conn.execute(f"PRAGMA table_info({table_name})").fetchall()
    return {r["name"] for r in rows}


def _migrate_holdings_owner(conn: sqlite3.Connection) -> None:
    cols = _table_columns(conn, "holdings")
    if "owner_id" in cols:
        return

    # Rebuild holdings table so UNIQUE constraint becomes UNIQUE(owner_id, instrument)
    conn.executescript(
        """
        CREATE TABLE holdings_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            owner_id INTEGER NOT NULL DEFAULT 1,
            user_id TEXT,
            instrument TEXT NOT NULL,
            symbol TEXT NOT NULL,
            series TEXT NOT NULL,
            yahoo_symbol TEXT NOT NULL,
            qty REAL NOT NULL,
            avg_price REAL NOT NULL,
            snapshot_ltp REAL NOT NULL,
            invested_value REAL NOT NULL,
            snapshot_current_value REAL NOT NULL,
            snapshot_day_pnl REAL DEFAULT 0,
            snapshot_day_chg_pct REAL DEFAULT 0,
            snapshot_net_pnl REAL DEFAULT 0,
            snapshot_net_chg_pct REAL DEFAULT 0,
            purchase_date TEXT,
            notes TEXT,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(owner_id, instrument)
        );

        INSERT INTO holdings_new (
            id, owner_id, user_id, instrument, symbol, series, yahoo_symbol,
            qty, avg_price, snapshot_ltp, invested_value, snapshot_current_value,
            snapshot_day_pnl, snapshot_day_chg_pct, snapshot_net_pnl,
            snapshot_net_chg_pct, purchase_date, notes, updated_at
        )
        SELECT
            id, 1, user_id, instrument, symbol, series, yahoo_symbol,
            qty, avg_price, snapshot_ltp, invested_value, snapshot_current_value,
            snapshot_day_pnl, snapshot_day_chg_pct, snapshot_net_pnl,
            snapshot_net_chg_pct, purchase_date, notes, updated_at
        FROM holdings;

        DROP TABLE holdings;
        ALTER TABLE holdings_new RENAME TO holdings;
        CREATE INDEX IF NOT EXISTS idx_holdings_owner ON holdings (owner_id);
        """
    )


def _migrate_charges_owner(conn: sqlite3.Connection) -> None:
    cols = _table_columns(conn, "charges_summary")
    if "owner_id" in cols:
        return
    conn.executescript(
        """
        CREATE TABLE charges_summary_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            owner_id INTEGER NOT NULL DEFAULT 1,
            charge_type TEXT NOT NULL,
            amount REAL NOT NULL,
            UNIQUE(owner_id, charge_type)
        );
        INSERT INTO charges_summary_new (id, owner_id, charge_type, amount)
        SELECT id, 1, charge_type, amount FROM charges_summary;
        DROP TABLE charges_summary;
        ALTER TABLE charges_summary_new RENAME TO charges_summary;
        """
    )


def init_db() -> None:
    with db_session() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                broker_name TEXT DEFAULT 'IIFL Capital',
                experience_level TEXT DEFAULT 'beginner',
                is_demo INTEGER DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS user_settings (
                user_id INTEGER PRIMARY KEY,
                ai_provider TEXT DEFAULT 'auto',
                ai_api_key TEXT,
                ai_base_url TEXT,
                ai_model TEXT,
                iifl_interactive_key TEXT,
                iifl_interactive_secret TEXT,
                iifl_market_key TEXT,
                iifl_market_secret TEXT,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS holdings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_id INTEGER NOT NULL DEFAULT 1,
                user_id TEXT,
                instrument TEXT NOT NULL,
                symbol TEXT NOT NULL,
                series TEXT NOT NULL,
                yahoo_symbol TEXT NOT NULL,
                qty REAL NOT NULL,
                avg_price REAL NOT NULL,
                snapshot_ltp REAL NOT NULL,
                invested_value REAL NOT NULL,
                snapshot_current_value REAL NOT NULL,
                snapshot_day_pnl REAL DEFAULT 0,
                snapshot_day_chg_pct REAL DEFAULT 0,
                snapshot_net_pnl REAL DEFAULT 0,
                snapshot_net_chg_pct REAL DEFAULT 0,
                purchase_date TEXT,
                notes TEXT,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(owner_id, instrument)
            );

            CREATE TABLE IF NOT EXISTS realized_trades (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_id INTEGER NOT NULL DEFAULT 1,
                scrip_name TEXT NOT NULL,
                isin TEXT,
                qty REAL NOT NULL,
                buy_date TEXT,
                sell_date TEXT,
                buy_avg_rate REAL DEFAULT 0,
                buy_charges REAL DEFAULT 0,
                buy_value REAL DEFAULT 0,
                sell_avg_rate REAL DEFAULT 0,
                sell_charges REAL DEFAULT 0,
                sell_value REAL DEFAULT 0,
                lt_pl REAL DEFAULT 0,
                st_pl REAL DEFAULT 0,
                intraday_pl REAL DEFAULT 0,
                tax_exempt_pl REAL DEFAULT 0,
                total_pl REAL DEFAULT 0,
                holding_days INTEGER
            );

            CREATE TABLE IF NOT EXISTS charges_summary (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_id INTEGER NOT NULL DEFAULT 1,
                charge_type TEXT NOT NULL,
                amount REAL NOT NULL,
                UNIQUE(owner_id, charge_type)
            );

            CREATE TABLE IF NOT EXISTS market_quotes (
                symbol TEXT PRIMARY KEY,
                yahoo_symbol TEXT NOT NULL,
                ltp REAL,
                prev_close REAL,
                day_change REAL,
                day_change_pct REAL,
                day_high REAL,
                day_low REAL,
                volume INTEGER,
                week52_high REAL,
                week52_low REAL,
                drawdown_from_52w_pct REAL,
                sector TEXT,
                industry TEXT,
                market_cap REAL,
                pe_ratio REAL,
                company_name TEXT,
                source TEXT DEFAULT 'snapshot',
                fetched_at TEXT
            );

            CREATE TABLE IF NOT EXISTS benchmark_quotes (
                symbol TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                ltp REAL,
                prev_close REAL,
                day_change REAL,
                day_change_pct REAL,
                week52_high REAL,
                week52_low REAL,
                fetched_at TEXT
            );

            CREATE TABLE IF NOT EXISTS app_meta (
                key TEXT PRIMARY KEY,
                value TEXT,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS price_history (
                symbol TEXT NOT NULL,
                trade_date TEXT NOT NULL,
                close REAL NOT NULL,
                PRIMARY KEY (symbol, trade_date)
            );

            CREATE INDEX IF NOT EXISTS idx_price_history_date
            ON price_history (trade_date);

            CREATE TABLE IF NOT EXISTS watchlist (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                symbol TEXT NOT NULL,
                yahoo_symbol TEXT NOT NULL,
                added_price REAL,
                thesis_note TEXT DEFAULT '',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, symbol)
            );

            CREATE TABLE IF NOT EXISTS insights_feed (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                insight_key TEXT NOT NULL,
                category TEXT NOT NULL,
                severity TEXT NOT NULL,
                title TEXT NOT NULL,
                body TEXT NOT NULL,
                linked_symbols TEXT DEFAULT '',
                linked_lesson_id TEXT,
                is_read INTEGER DEFAULT 0,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, insight_key)
            );

            CREATE TABLE IF NOT EXISTS lesson_progress (
                user_id INTEGER NOT NULL,
                lesson_id TEXT NOT NULL,
                status TEXT NOT NULL,
                quiz_score INTEGER DEFAULT 0,
                completed_at TEXT,
                PRIMARY KEY (user_id, lesson_id)
            );

            CREATE TABLE IF NOT EXISTS ai_insights_cache (
                user_id INTEGER NOT NULL,
                chart_id TEXT NOT NULL,
                data_hash TEXT NOT NULL,
                provider TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (user_id, chart_id, data_hash)
            );

            CREATE TABLE IF NOT EXISTS digest_snapshots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                period_label TEXT NOT NULL,
                portfolio_value REAL,
                nifty_level REAL,
                top_takeaway TEXT,
                payload_json TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            """
        )

        # Safe column migrations for pre-existing tables
        _migrate_holdings_owner(conn)
        _migrate_charges_owner(conn)

        rt_cols = _table_columns(conn, "realized_trades")
        if "owner_id" not in rt_cols:
            conn.execute("ALTER TABLE realized_trades ADD COLUMN owner_id INTEGER NOT NULL DEFAULT 1")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_realized_owner ON realized_trades (owner_id)")

        # Seed primary local user (id=1) if missing
        u1 = conn.execute("SELECT id FROM users WHERE id = 1").fetchone()
        if not u1:
            conn.execute(
                """
                INSERT INTO users (id, email, name, password_hash, broker_name, experience_level, is_demo)
                VALUES (1, 'local@findot.app', 'Local Investor', ?, 'Multi-Broker', 'pro', 0)
                """,
                (_hash_password("findot1234"),),
            )
            conn.execute("INSERT OR IGNORE INTO user_settings (user_id) VALUES (1)")

        # Seed built-in Beginner Starter demo account if missing
        demo = conn.execute("SELECT id FROM users WHERE email = 'demo@ssfa.app'").fetchone()
        if not demo:
            cur = conn.execute(
                """
                INSERT INTO users (email, name, password_hash, broker_name, experience_level, is_demo)
                VALUES ('demo@ssfa.app', 'Beginner Starter', ?, 'Zerodha / Multi-Broker', 'beginner', 1)
                """,
                (_hash_password("demo1234"),),
            )
            conn.execute("INSERT OR IGNORE INTO user_settings (user_id) VALUES (?)", (cur.lastrowid,))
