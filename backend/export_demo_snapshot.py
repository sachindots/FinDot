"""Export a completely sanitized, synthetic ₹5L starter portfolio snapshot to frontend/public/demo-data/
using a fresh temporary SQLite database so zero personal data ever enters public static builds."""

import json
import os
import sys
import tempfile
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ["PUBLIC_DEMO_MODE"] = "true"

import db  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from ai_coach import GRAPH_GUIDES, _build_chart_context, _builtin_fallback_insight  # noqa: E402
from analytics_quant import sync_price_history  # noqa: E402
from market_data import fetch_market_pulse, lookup_nse_stock, refresh_live_quotes  # noqa: E402
from sample_data import STARTER_HOLDINGS, seed_starter_portfolio  # noqa: E402
from main import app  # noqa: E402


def main() -> None:
    out_dir = BACKEND_DIR.parent / "frontend" / "public" / "demo-data"
    out_dir.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmp:
        db.DB_PATH = Path(tmp) / "findot_demo_export.db"
        db.init_db()

        with db.db_session() as conn:
            demo = conn.execute("SELECT id FROM users WHERE email = 'demo@ssfa.app'").fetchone()
            demo_id = demo["id"]
        seed_starter_portfolio(demo_id)
        refresh_live_quotes(include_metadata=True, owner_id=demo_id)
        sync_price_history(force=True, owner_id=demo_id)
        fetch_market_pulse(force_refresh=True)

        with TestClient(app) as client:
            r_login = client.post("/api/auth/demo-login")
            r_login.raise_for_status()
            tok = r_login.json()["token"]
            headers = {"Authorization": f"Bearer {tok}"}

            endpoints = {
                "me.json": "/api/auth/me",
                "summary.json": "/api/portfolio/summary",
                "holdings.json": "/api/holdings",
                "laggards.json": "/api/laggards",
                "realized.json": "/api/realized",
                "quant.json": "/api/analytics/quant",
                "behavior.json": "/api/analytics/behavior",
                "brief.json": "/api/brief/today",
                "course.json": "/api/course",
                "lessons.json": "/api/lessons",
                "pulse.json": "/api/market/pulse",
            }
            for fname, ep in endpoints.items():
                resp = client.get(ep, headers=headers)
                resp.raise_for_status()
                (out_dir / fname).write_text(json.dumps(resp.json(), indent=2), encoding="utf-8")
                print("Exported", fname)

            # Export static guides + built-in AI chart insights (deterministic, safe)
            (out_dir / "graph_guides.json").write_text(
                json.dumps(GRAPH_GUIDES, indent=2), encoding="utf-8"
            )
            insights_map = {}
            for chart_id in GRAPH_GUIDES:
                ctx, _ = _build_chart_context(demo_id, chart_id)
                insights_map[chart_id] = _builtin_fallback_insight(chart_id, ctx)
            (out_dir / "graph_insights.json").write_text(
                json.dumps(insights_map, indent=2), encoding="utf-8"
            )
            print("Exported graph_guides.json & graph_insights.json")

        # Export Stock Explorer snapshots for starter holdings + popular Indian tickers
        starter_syms = [h[0].split("-")[0] for h in STARTER_HOLDINGS]
        popular = ["TCS", "INFY", "HDFCBANK", "RELIANCE", "TATAMOTORS", "ITC"]
        explore_syms = sorted(set(starter_syms + popular))
        explore_map = {}
        for sym in explore_syms:
            explore_map[sym] = lookup_nse_stock(sym)
        (out_dir / "explore_stocks.json").write_text(
            json.dumps(explore_map, indent=2), encoding="utf-8"
        )
        print(f"Exported explore_stocks.json ({len(explore_map)} tickers)")


if __name__ == "__main__":
    main()
