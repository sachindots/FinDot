---
title: "Why I Replaced Broker Dashboards and Power BI with FinDot: Building a Privacy-First NSE Portfolio Analytics & Learning App"
date: "2026-12-09"
tags: ["python", "fastapi", "react", "quant-finance", "data-engineering", "indian-stock-market"]
description: "How a simple need to consolidate Indian brokerage CSVs evolved into a multi-broker quantitative risk engine, behavioral trade forensics lab, AI graph coach, and 18-chapter self-study finance academy—deployed safely without leaking personal data."
---

# Why I Replaced Broker Dashboards and Power BI with FinDot

Most Indian retail investors start with the exact same fragmented setup: a demat account on Zerodha, Groww, Upstox, Angel One, or IIFL, plus a pile of end-of-year CSV and Excel exports that nobody ever opens twice.

Your broker app tells you today's green or red P&L. Maybe you try exporting everything into Excel or Power BI to consolidate your holdings. Within a week, you hit three walls:

1. **Broker apps show prices, not portfolio risk.** They rarely tell you that two of your biggest stocks move at `r = 0.85` daily correlation, or that your 95% 1-day Value at Risk is higher than your comfort threshold.
2. **Power BI doesn't give beginners real-time NSE context or coaching on Linux.** Static spreadsheets don't explain what a `200-DMA` breakdown means, why holding losers for 300+ days hurts compounding, or how Indian STCG (20%) vs. LTCG (12.5%) tax-loss harvesting works.
3. **Beginners drown in jargon.** Metrics like *Sharpe Ratio*, *Beta*, *Theta Decay*, and *Disposition Effect* look intimidating unless they are tied directly to the user's own holdings in plain English.

That gap is why I built **FinDot** ([GitHub](https://github.com/sachindots/FinDot) · [Live Demo](https://sachindots.github.io/FinDot/)) — an open-source, privacy-first NSE portfolio analytics engine and self-study Finance Academy.

---

## 1. Architecture: From Raw Broker Exports to an Analytical Decision Engine

Instead of building a fragile dashboard glued directly to CSV files, I designed FinDot as a clean multi-stage analytics pipeline:

```
Broker CSV/XLSX (Zerodha, Groww, Upstox, Angel One, IIFL)
        │
        ▼
Universal Normalizer (parsers.py) ──► SQLite Analytical Store
                                        ├── holdings (owner-scoped)
Live NSE / yfinance (.NS) + ^NSEI ─────►├── market_quotes & price_history (1Y)
                                        ├── realized_trades & charges
                                        └── lesson_progress & ai_insights_cache
        │
        ▼
FastAPI Analytics & Coaching API
  ├── Quant Engine (Sharpe, Sortino, Alpha, Beta, 95% VaR, Correlations, What-If Simulator)
  ├── Behavioral Forensics (Disposition Ratio, Holding-Horizon Edge, STCG Tax Harvesting)
  ├── Self-Study Finance Academy (6 Modules, 18 Chapters + Quizzes)
  └── Per-Graph AI Coach (Static Beginner Guide + Cached Multi-Provider LLM Insights)
        │
        ▼
React + TypeScript + Recharts Workspace
```

### Multi-Broker Ingestion Without Friction
Beginners shouldn't have to reformat columns manually before seeing their portfolio. `parsers.py` inspects uploaded CSV or Excel headers, auto-detects signatures for **Zerodha Kite**, **Groww**, **Upstox**, **Angel One**, and **IIFL Capital**, and exposes a 2-step preview + custom column mapper if a user uploads an unfamiliar spreadsheet.

I also built an optional **IIFL XTS Blaze API** connector (`iifl_connector.py`) — since IIFL provides its XTS Open API at ₹0 to active clients — while keeping `yfinance` (`.NS` tickers) + NSE public quote endpoints as the zero-key default for live prices and 1-year daily OHLC history.

---

## 2. Going Beyond Descriptive Charts: Quant Risk & Behavioral Forensics

Showing a pie chart of holdings is easy, and largely useless for making better decisions. FinDot focuses on **diagnostic** and **prescriptive** questions:

### Quantitative Risk Modeling (`analytics_quant.py`)
Using 1 year of daily closing prices across every holding and **NIFTY 50 (`^NSEI`)**, the backend computes:
- **Risk-Adjusted Performance:** Annualized Return, Volatility, **Jensen's Alpha**, **Portfolio Beta**, **Sharpe Ratio** (benchmarked against India's 6.5% T-Bill risk-free rate), and **Sortino Ratio**.
- **Downside & Tail Risk:** Underwater peak-to-trough Drawdown curves and **Historical 95% Value at Risk (1-Day & 1-Month VaR)** translated directly into rupees.
- **Hidden Correlation Clusters:** Pairwise daily return correlations surface look-alike bets — for instance, holding both `IOC` and `BPCL` (frequently `r > 0.80`) feels like two stocks, but behaves like concentrated exposure to one macro driver.
- **What-If Rebalancing Sandbox:** Users can toggle off deep laggards or prune tiny `<1%` tail positions, rotate that freed capital into a NIFTY 50 ETF, top winners, or T-Bills, and immediately see the simulated before-and-after change in Sharpe Ratio, Volatility, and Max Drawdown.

### Behavioral Finance From Closed Trades (`analytics_behavior.py`)
Most traders never audit their own psychology. By analyzing closed trade lots (buy date, sell date, holding days, STCG/LTCG), FinDot calculates:
- **Disposition Effect Ratio:** `Avg Holding Days of Losers / Avg Holding Days of Winners`. Retail investors routinely cut winners early to lock in green numbers while holding losers far longer hoping to break even — turning short-term mistakes into multi-year drags.
- **Holding-Horizon Edge Discovery:** Grouping realized P&L into buckets (`0–7d`, `8–30d`, `31–90d`, `91–365d`, `>365d`) shows which timeframe actually generates your profits versus where losses accumulate.
- **Interactive STCG Tax-Loss Harvesting:** Lists open losers alongside realized Short-Term Capital Gains (`20%` tax in India) so users can simulate year-end loss offsets before March 31.

---

## 3. Teaching While Analyzing: Per-Graph AI Coach & Finance Academy

A beginner staring at an underwater drawdown chart or a scatter plot doesn't just want numbers — they want to understand *what the graph means*.

### Two-Tier Per-Graph Coaching (`ai_coach.py` + `GraphCoach.tsx`)
Every chart in FinDot embeds two controls:
1. **Learn This Graph (Instant, Zero Latency):** A plain-English breakdown of what the axes measure, what a healthy pattern looks like, what warning signs to watch for, and a direct link to the related textbook chapter.
2. **AI Insight (Hash-Cached & Multi-Provider):** Rather than dumping thousands of raw rows into an LLM prompt, the backend extracts a compact ~150-token statistical summary for that exact chart, hashes it with SHA-256, and checks SQLite `ai_insights_cache`. It supports **NVIDIA NIM**, **Google Gemini**, and **OpenCode / OpenAI-compatible / Ollama** endpoints — and includes a deterministic built-in fallback engine so the feature always returns accurate, personalized observations even with zero API keys configured.

*(Important design rule: every prompt and fallback explicitly frames insights as educational self-review checklists, never SEBI-regulated buy/sell tips.)*

### A Complete Self-Study Finance Academy (`course_catalog.json`)
To turn the app into a genuine learning companion, I authored a **6-Module, 18-Chapter** Indian-market textbook right inside the app, covering:
- Personal Finance, Inflation, Rule of 72 & Indian Asset Classes (Debt, Gold, Equity, REITs/InvITs)
- NSE/BSE Mechanics, Limit vs Market Orders, P&L / Balance Sheet / Cash Flow, and Valuation Ratios
- Candlesticks, `50/200-DMA`, `RSI(14)`, Sector Rotation & India VIX
- **Derivatives (Futures & Options) Masterclass:** Spot vs Futures, Lot Size, Margin, Daily MTM, Open Interest, Beta Hedging, Calls/Puts, Option Chains, the Greeks (`Delta`, `Theta`, `Gamma`, `Vega`), IV Crush, and SEBI's retail F&O loss data
- Portfolio Construction, Quant Risk & Rebalancing
- Behavioral Psychology & Indian Taxes (STCG 20%, LTCG 12.5%, F&O ITR-3 reporting)

Every chapter includes formula boxes, concrete NSE rupee walkthroughs, common beginner traps, and a 2-question quiz saved to SQLite (or `localStorage` in static demo mode).

---

## 4. The Privacy-First Deployment Problem (GitHub Pages + Docker)

One strict requirement before open-sourcing this project: **zero personal portfolio details could ever touch GitHub or a public URL.**

Here is how I separated personal use from the public showcase:

1. **Hard `.gitignore` & `.dockerignore` Boundaries:** Real brokerage CSV/XLSX exports and local SQLite `.db` files never enter version control or Docker build contexts.
2. **`PUBLIC_DEMO_MODE` + Isolated Snapshot Exporter:** A standalone export script spins up a temporary SQLite database in `/tmp`, seeds a completely synthetic **₹5,00,000 Beginner Starter Portfolio** (12 NSE stocks + 24 sample trades), runs live `yfinance` calculations, and writes static JSON files to `frontend/public/demo-data/`.
3. **Hybrid Frontend API Client (`api.ts`):** When deployed to **GitHub Pages** (`VITE_STATIC_DEMO=true`), `apiFetch` seamlessly serves the synthetic starter showcase and persists course quiz progress, watchlist items, and simulator interactions in `localStorage`. When run locally (`./start.sh`) or pointed at the included **Docker / Render** FastAPI backend (`VITE_API_BASE_URL`), the exact same React UI switches automatically to live NSE refreshes, JWT authentication, and multi-broker CSV uploads.

---

## Key Takeaways

- **Separate analytical pipelines from presentation:** Keeping ingestion, quant math, and coaching in modular Python services let me ship the exact same app both as a local private workbench and as a zero-backend GitHub Pages demo.
- **Pair every metric with education:** Beginners don't abandon analytics tools because they lack charts; they abandon them when nobody explains what to do with a Beta of 1.3 or an RSI of 78.
- **Treat financial privacy as a build-time invariant:** Synthetic data generation plus automated `git grep` leak audits guarantee you can showcase real-world fintech engineering publicly without ever exposing private holdings.

---

*Explore the source code on GitHub at [sachindots/FinDot](https://github.com/sachindots/FinDot) or try the live interactive demo at [sachindots.github.io/FinDot](https://sachindots.github.io/FinDot/).*
