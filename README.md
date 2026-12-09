# FinDot — Live NSE Portfolio Analytics & Finance Academy

[![Deploy to GitHub Pages](https://github.com/sachindots/FinDot/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/sachindots/FinDot/actions/workflows/deploy-pages.yml)

**Live Demo:** [https://sachindots.github.io/FinDot/](https://sachindots.github.io/FinDot/)

**FinDot** is a full-stack Indian equity portfolio intelligence platform and self-study **Finance Academy** built with **FastAPI, Python (Pandas / NumPy / yfinance), SQLite, React, TypeScript, Tailwind CSS, and Recharts**.

It transforms static Indian brokerage exports (**Zerodha Kite, Groww, Upstox, Angel One, IIFL Capital**, or custom CSV/Excel) into a live NSE workspace featuring quantitative risk modeling, behavioral trade forensics, interactive rebalancing simulations, per-graph AI coaching, and an 18-chapter self-study finance textbook.

---

## Core Modules

### 1. Live Portfolio Workspace & Slide-Over Stock Inspector
- **Real-Time NSE Quotes:** Batch-fetches live prices, 52-week highs/lows, sector tags, and **NIFTY 50** benchmark quotes via `yfinance` (`.NS`) with NSE India public API fallback.
- **60-Second Auto-Refresh & 52W Range Bars:** Visualizes where every stock sits between its 52-week low and high, alongside Today's P&L, Unrealized P&L, and Portfolio Weight.
- **Slide-Over Stock Inspector:** Click any holding or search any NSE ticker to view its 90-day price curve, `50-DMA` / `200-DMA`, `RSI(14)`, Annualized Volatility, P/E, plain-English summary, and inline Thesis Notes / Purchase Date editor.

### 2. Finance Academy (6 Modules · 18-Chapter Self-Study Course)
A built-in textbook covering Indian markets from scratch:
1. **Personal Finance & Money Foundations:** Inflation, Rule of 72, Debt/Gold/Equity/InvITs, Emergency Funds.
2. **Stock Market & Equity Investing (NSE/BSE):** Demat (CDSL/NSDL), Limit vs Market Orders, Financial Statements, Valuation Ratios (`P/E`, `P/B`, `ROE`, `ROCE`, `PEG`).
3. **Technical Analysis & Market Structure:** Candlesticks & Volume, `50/200-DMA`, `RSI(14)`, Relative Strength, Sector Rotation & India VIX.
4. **Derivatives — Futures & Options (F&O) Masterclass:** Spot vs Futures, Lot Size, Margin, MTM, Open Interest, Beta Hedging, Calls/Puts, Option Chains, Greeks (`Delta`, `Theta`, `Gamma`, `Vega`), IV Crush, and SEBI's F&O reality check.
5. **Portfolio Construction & Quantitative Risk:** 15–25 Stock Sweet Spot, Correlation Clusters, Alpha, Beta, Sharpe, Sortino, and 95% VaR.
6. **Behavioral Finance & Indian Taxation:** Disposition Effect, Averaging Down Traps, STCG (20%), LTCG (12.5% above ₹1.25L), F&O ITR-3 reporting, and Tax-Loss Harvesting.

### 3. Analytics Lab (Quant, Behavioral Forensics & What-If Simulator)
- **Quantitative Risk Engine:** 1-Year Portfolio vs. NIFTY 50 backtest curve, Underwater Drawdown, Sharpe/Sortino (6.5% India T-Bill risk-free rate), Alpha, Beta, 95% Historical VaR, Pairwise Correlation Clusters, and a 0–100 Multi-Factor Stock Scorecard.
- **Behavioral Forensics & Tax-Loss Harvesting:** Detects **Disposition Bias** (average holding days of losers vs. winners), Profit Factor, Holding-Horizon Win Rates, and interactive 20% STCG tax-loss offset simulation.
- **What-If Rebalancing Sandbox:** Toggle off laggards or prune tiny `<1%` positions, rotate capital into NIFTY 50 ETF / Top Winners / Cash, and compare Before vs. After Sharpe, Return, Beta, and Max Drawdown.

### 4. Per-Graph Learning & Multi-Provider AI Coach
Every chart includes a **Learn This Graph** plain-English guide and an **AI Insight** generator cached in SQLite (`ai_insights_cache`). Supports **NVIDIA NIM**, **Google Gemini**, **OpenCode / OpenAI-compatible / Ollama**, plus a zero-key deterministic built-in fallback.

### 5. Multi-User Auth, Multi-Broker Importer & IIFL XTS Connector
- **JWT + bcrypt** user accounts with isolated SQLite portfolios + 1-click **Beginner Starter Demo** (`₹5L` synthetic NSE portfolio).
- **Multi-Broker Auto-Detector:** Preview and map CSV/XLSX exports from Zerodha, Groww, Upstox, Angel One, IIFL Capital, or generic spreadsheets.
- **Optional IIFL XTS Blaze API Sync:** Connect free IIFL XTS Interactive/Market Data keys in Settings to sync holdings directly.

---

## Architecture

```
FinDot/
├── backend/
│   ├── auth.py                  # JWT + bcrypt session & optional public demo isolation
│   ├── db.py                    # SQLite schema & safe multi-user migrations
│   ├── parsers.py               # Multi-broker CSV/XLSX auto-detector & normalizer
│   ├── sample_data.py           # Synthetic ₹5L Beginner Starter NSE portfolio
│   ├── ingest.py                # Scoped ETL loader
│   ├── iifl_connector.py        # Optional IIFL XTS Blaze API client
│   ├── market_data.py           # Live NSE/yfinance quotes, Market Pulse & Stock Explorer
│   ├── analytics_quant.py       # 1Y history ETL, Sharpe/Beta/VaR, Scorecard & Simulator
│   ├── analytics_behavior.py    # Disposition bias, horizon buckets & tax harvesting
│   ├── course_catalog.json      # 6-module, 18-chapter self-study finance textbook
│   ├── learning_engine.py       # Personalized insights, lesson progress & course quizzes
│   ├── ai_coach.py              # Per-graph beginner guides + cached multi-provider AI
│   └── main.py                  # FastAPI REST API + optional SPA static hosting
├── frontend/                    # React 19 + TypeScript + Tailwind v4 + Recharts
├── blog/                        # Engineering & finance write-up
├── Dockerfile                   # Multi-stage single-container production build
├── render.yaml                  # 1-click Render.com deployment blueprint
└── .github/workflows/           # Automated GitHub Pages static showcase deployment
```

---

## Running Locally (Full Live Backend + NSE Feed)

1. **Backend setup:**
   ```bash
   cd backend
   python3 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```
2. **Frontend setup:**
   ```bash
   cd frontend
   npm install
   ```
3. **Launch both servers:**
   ```bash
   ./start.sh
   ```
   - Frontend: `http://127.0.0.1:5173`
   - FastAPI Docs: `http://127.0.0.1:8010/docs`

4. **Run automated tests:**
   ```bash
   cd backend && .venv/bin/pytest -v
   ```

---

## Deploying Publicly Without Personal Data

- Personal brokerage exports (`holdings.csv`, `GL_Summary_*.xlsx`, `*.db*`, `.env`) are excluded via `.gitignore` and `.dockerignore`.
- **Static Showcase (GitHub Pages):** `.github/workflows/deploy-pages.yml` builds the React app with `VITE_STATIC_DEMO=true` backed by the synthetic starter bundle in `frontend/public/demo-data/`.
- **Full Live Backend (Docker / Render):** Deploy with `PUBLIC_DEMO_MODE=true` using the included [Dockerfile](Dockerfile) or [render.yaml](render.yaml), and set `VITE_API_BASE_URL` in GitHub Repository Variables to connect the Pages frontend to your live API.

---

> **Disclaimer:** FinDot is strictly an educational portfolio analytics and learning platform — not SEBI-registered investment advice. Always verify data independently and execute trades through your own regulated broker.
