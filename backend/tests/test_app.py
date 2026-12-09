import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import db  # noqa: E402
from learning_engine import load_lessons  # noqa: E402
from main import app  # noqa: E402
from parsers import detect_broker_and_preview, parse_universal_holdings  # noqa: E402


@pytest.fixture()
def isolated_client(tmp_path, monkeypatch):
    test_db = tmp_path / "test_portfolio.db"
    monkeypatch.setattr(db, "DB_PATH", test_db)
    db.init_db()
    with TestClient(app) as client:
        yield client


def test_multibroker_csv_detection_and_parsing():
    zerodha_csv = (
        "Instrument,Qty.,Avg. cost,LTP,Cur. val,P&L,Net chg.,Day chg.\n"
        "TCS,10,3500.00,4000.00,40000.00,5000.00,14.29,0.50\n"
        "INFY,20,1400.00,1600.00,32000.00,4000.00,14.29,-0.20\n"
    ).encode("utf-8")
    prev_z = detect_broker_and_preview(zerodha_csv, "zerodha.csv")
    assert prev_z["detected_broker"] == "zerodha"
    assert prev_z["total_rows"] == 2
    assert prev_z["preview_rows"][0]["symbol"] == "TCS"

    groww_csv = (
        "Stock Name,ISIN,Quantity,Average buy price,Closing price\n"
        "HDFC BANK,INE040A01034,15,1500,1650\n"
        "ITC,INE154A01025,50,400,430\n"
    ).encode("utf-8")
    prev_g = detect_broker_and_preview(groww_csv, "groww.csv")
    assert prev_g["detected_broker"] == "groww"
    assert prev_g["preview_rows"][0]["symbol"] == "HDFCBANK"

    upstox_csv = (
        "Trading Symbol,Quantity,Average Price,Last Traded Price\n"
        "RELIANCE-EQ,8,1300,1380\n"
    ).encode("utf-8")
    prev_u = detect_broker_and_preview(upstox_csv, "upstox.csv")
    assert prev_u["detected_broker"] == "upstox"
    assert prev_u["preview_rows"][0]["symbol"] == "RELIANCE"

    angel_csv = (
        "Symbol,Quantity,Buy Avg,LTP\n"
        "SBIN,25,750,810\n"
    ).encode("utf-8")
    prev_a = detect_broker_and_preview(angel_csv, "angel.csv")
    assert prev_a["detected_broker"] == "angelone"
    assert prev_a["preview_rows"][0]["symbol"] == "SBIN"

    custom_csv = "MyTicker,Units,BuyCost,MarketPx\nWIPRO,30,450,510\n".encode("utf-8")
    parsed_c = parse_universal_holdings(
        custom_csv,
        filename="custom.csv",
        column_map={"instrument": "MyTicker", "qty": "Units", "avg_price": "BuyCost", "ltp": "MarketPx"},
    )
    assert len(parsed_c) == 1
    assert parsed_c[0]["symbol"] == "WIPRO"
    assert parsed_c[0]["invested_value"] == 13500.0


def test_auth_and_portfolio_isolation(isolated_client):
    # Register user A with starter portfolio
    r1 = isolated_client.post(
        "/api/auth/register",
        json={
            "email": "alice@test.in",
            "name": "Alice",
            "password": "secret",
            "broker_name": "Zerodha Kite",
            "load_starter": True,
        },
    )
    assert r1.status_code == 200
    tok_a = r1.json()["token"]

    # Register user B empty portfolio
    r2 = isolated_client.post(
        "/api/auth/register",
        json={
            "email": "bob@test.in",
            "name": "Bob",
            "password": "secret",
            "broker_name": "Groww",
            "load_starter": False,
        },
    )
    assert r2.status_code == 200
    tok_b = r2.json()["token"]

    h_a = isolated_client.get("/api/holdings", headers={"Authorization": f"Bearer {tok_a}"}).json()["items"]
    h_b = isolated_client.get("/api/holdings", headers={"Authorization": f"Bearer {tok_b}"}).json()["items"]
    assert len(h_a) == 12
    assert len(h_b) == 0

    # Login endpoint works
    r_login = isolated_client.post("/api/auth/login", json={"email": "alice@test.in", "password": "secret"})
    assert r_login.status_code == 200
    assert r_login.json()["user"]["email"] == "alice@test.in"

    # Demo login works
    r_demo = isolated_client.post("/api/auth/demo-login")
    assert r_demo.status_code == 200
    assert r_demo.json()["user"]["is_demo"] == 1


def test_insights_lessons_quiz_and_ai_coach(isolated_client):
    r_demo = isolated_client.post("/api/auth/demo-login")
    tok = r_demo.json()["token"]
    headers = {"Authorization": f"Bearer {tok}"}

    # Verify insights link to real catalog lesson IDs
    lesson_ids = {l["id"] for l in load_lessons()}
    ins_res = isolated_client.get("/api/insights", headers=headers)
    assert ins_res.status_code == 200
    insights = ins_res.json()["items"]
    assert len(insights) >= 2
    for ins in insights:
        if ins["linked_lesson_id"]:
            assert ins["linked_lesson_id"] in lesson_ids

    # Verify quiz grading & persistence
    first_lesson = load_lessons()[0]
    correct_answers = [q["correct_index"] for q in first_lesson["quiz"]]
    q_res = isolated_client.post(
        f"/api/lessons/{first_lesson['id']}/quiz",
        headers=headers,
        json={"answers": correct_answers},
    )
    assert q_res.status_code == 200
    assert q_res.json()["score_pct"] == 100

    lessons_after = isolated_client.get("/api/lessons", headers=headers).json()
    matched = [l for l in lessons_after["lessons"] if l["id"] == first_lesson["id"]][0]
    assert matched["status"] == "completed"
    assert matched["quiz_score"] == 100

    # AI Graph Coach (builtin fallback + SQLite cache)
    g_res = isolated_client.get("/api/ai/graph-guide/sector_allocation")
    assert g_res.status_code == 200
    assert "what_it_measures" in g_res.json()

    ai_1 = isolated_client.post(
        "/api/ai/graph-insight",
        headers=headers,
        json={"chart_id": "sector_allocation", "force_refresh": False},
    )
    assert ai_1.status_code == 200
    p1 = ai_1.json()
    assert p1["headline"]
    assert len(p1["key_observations"]) >= 1
    assert p1["cached"] is False

    ai_2 = isolated_client.post(
        "/api/ai/graph-insight",
        headers=headers,
        json={"chart_id": "sector_allocation", "force_refresh": False},
    )
    assert ai_2.status_code == 200
    assert ai_2.json()["cached"] is True


def test_market_pulse_and_stock_explorer(isolated_client):
    p_res = isolated_client.get("/api/market/pulse")
    assert p_res.status_code == 200
    pulse = p_res.json()
    assert "mood" in pulse
    assert len(pulse["indices"]) >= 1

    e_res = isolated_client.get("/api/market/explore/TCS")
    assert e_res.status_code == 200
    stock = e_res.json()
    assert stock["found"] is True
    assert stock["symbol"] == "TCS"
    assert stock["ltp"] > 0


def test_finance_course_catalog_and_progress(isolated_client):
    r_demo = isolated_client.post("/api/auth/demo-login")
    tok = r_demo.json()["token"]
    headers = {"Authorization": f"Bearer {tok}"}

    res = isolated_client.get("/api/course", headers=headers)
    assert res.status_code == 200
    course = res.json()
    assert len(course["modules"]) == 6
    assert course["total_chapters"] == 18

    # Verify futures chapter exists with sections, formula_box, and quiz
    mod4 = [m for m in course["modules"] if m["number"] == 4][0]
    fut_ch = mod4["chapters"][0]
    assert fut_ch["id"] == "m4_futures_basics"
    assert len(fut_ch["sections"]) >= 2
    assert fut_ch["formula_box"]["formula"]

    # Complete chapter via quiz and confirm persistence
    ans = [q["correct_index"] for q in fut_ch["quiz"]]
    q_res = isolated_client.post(
        f"/api/course/{fut_ch['id']}/quiz",
        headers=headers,
        json={"answers": ans},
    )
    assert q_res.status_code == 200
    assert q_res.json()["score_pct"] == 100

    course_after = isolated_client.get("/api/course", headers=headers).json()
    assert course_after["completed_count"] == 1
    assert course_after["completion_pct"] > 0
