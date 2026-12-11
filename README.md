# FinPilot AI

*Try Before You Invest.*

FinPilot AI is a local university FinTech prototype for first-time investors. It turns an investment goal and a nine-question assessment into an ETF allocation that users can inspect, adjust, and practice with using virtual money. The demo also includes a walk-forward, out-of-sample validation page that fits a strategy on past data and tests it only on later, unseen sessions.

![FinPilot AI strategy validation](docs/screenshots/validation.png)

### What it does

- **Risk assessment** — nine weighted questions produce a C1–C5 risk band with explicit loss and horizon caps.
- **AI-style recommendation** — a constrained mean-variance optimizer builds an ETF portfolio with concentration, overlap and correlation checks.
- **AI explanation** — the assistant explains allocation logic, risk metrics and replay outcomes; it falls back to a labeled rule engine when no LLM key is configured.
- **Historical replay** — train on data before a chosen date, then step through the next sessions with virtual money.
- **Out-of-sample validation** — walk-forward fitting with 2/3/5-year training windows, 3/6/12-month rebalancing, transaction costs, and VOO / 60-40 benchmarks.
- **Commercial prototype** — membership tiers, replay limits, FinPoints, rewards, challenge and brokerage previews.

## Run locally

Use Python 3.11 or later, Node.js 22.12 or later, npm, and curl. This version was verified on Windows 11 with Python 3.12.0, Node.js 26.14.0 and Google Chrome, and on the original Apple Silicon setup with Python 3.11.9 and Node.js 24.18.0.

```sh
./setup.sh --skip-market
./start.sh
```

On Windows, install the two dependency sets once, then use the batch launcher:

```bat
py -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd frontend && npm.cmd install && cd ..
start.bat
```

The batch launcher sets single-threaded BLAS to avoid a Windows numeric-library access violation and opens two service windows.

Open [FinPilot AI](http://127.0.0.1:5173/). The startup script opens the frontend on port 5173 and binds the API to 127.0.0.1 on port 8000. The API schema is at [FastAPI documentation](http://127.0.0.1:8000/docs). Press Ctrl+C in the startup terminal to stop both services. SQLite initializes automatically at `backend/data/finpilot.sqlite3`.

Setup installs dependencies and requires network access on a fresh machine. Once installed, the application can use its local cache offline. To request a market refresh, run `./setup.sh` without the flag or use:

```sh
.venv/bin/python -m backend.scripts.download_market
```

A failed refresh preserves validated data already on disk. You can set `FINPILOT_WEB_PORT` and `FINPILOT_PORT` in the environment or a root `.env` if either port is occupied.

### Optional LLM

Copy `.env.example` to `.env` and configure `LLM_API_KEY`, `LLM_BASE_URL`, and `LLM_MODEL`. The backend sends the user’s question, recent assistant turns, and relevant calculated investment results to the configured OpenAI-compatible service. Account passwords and emails are omitted. A missing key, endpoint error, or timeout activates a labeled rule-based explanation. The finance engine and rules-based replay review run locally.

For a Chinese step-by-step guide aimed at group members, see [GROUP_GUIDE.md](GROUP_GUIDE.md).

## Put it on the internet

The local launcher binds to `127.0.0.1`, so `http://127.0.0.1:5173` works only on the machine running it. To let classmates or the grader open a normal URL, choose one of these two paths.

### Option 1 — Render full-stack demo (recommended)

The repository already contains a Render Blueprint. It runs FastAPI, SQLite and the built React frontend on one HTTPS origin.

1. Push the repository to GitHub.
2. In Render, choose **New → Blueprint**, select the repository, and apply `render.yaml`.
3. Wait for the first build. Render provides a URL such as `https://finpilot-ai-xxxx.onrender.com`.
4. Open that URL. No installation is needed for visitors.

The free service sleeps after inactivity; the first visit can take about a minute. Guest progress may disappear after a restart. Hosted mode disables the global reset endpoint.

### Option 2 — Browser-only static demo

The finance engine can run entirely in the visitor's browser through Pyodide, so the site can be hosted as static files on GitHub Pages, Netlify or Vercel.

```sh
.venv/bin/python -m backend.scripts.build_browser_demo
```

Then publish the generated `frontend/dist-browser` folder. On Windows, run the same command with `.venv\Scripts\python.exe`. The first visit downloads the Python runtime; after that, guest progress is stored in the browser.

## Project structure

```
backend/app/             FastAPI routes, SQLite store, assistant, finance engine
backend/app/finance/      risk, portfolio optimization, replay, backtest, projection
backend/data/market/      validated daily ETF cache and manifest
backend/scripts/          market import, extra-asset import, browser-demo build
backend/tests/            financial and API tests
frontend/src/             React + TypeScript application
frontend/tests/           Playwright workflow tests
docs/                     implementation notes and screenshots
start.sh / start.bat      macOS/Linux and Windows launchers
```

## Recording walkthrough

1. Open the welcome page and select **Continue as Guest** or create a local account.
2. Start **AI Advisor**. Enter `$10,000`, pick a six-month horizon, and optionally enter `$12,000` as the target. This target requires a 44% annualized return. Finish the nine questions and review the model response.
3. Open **Portfolio Analysis**. Inspect allocation, concentration and correlation. Adjust ETF weights, normalize them, and recalculate. Change the Monte Carlo horizon to compare estimated ranges.
4. Open **Strategy Validation**. Keep the C3 defaults and run the walk-forward test. Inspect the growth chart, the VOO and 60/40 comparisons, the year-by-year returns, and the rebalance history. Change the training window or rebalance frequency and run again to see how sensitive the result is.
5. Open **Investment Sandbox**. Pick a six-month observation period beginning **2025-08-01** or use the offered default. Advance by a trading day, week, or month, or play the replay. After completion, generate a review and see the 30-day Pro trial. Request an updated recommendation and compare it with the archived replay.
6. Use **AI Assistant**, join the **Investment Challenge**, claim the labeled sample reward and redeem it in **Rewards**. Preview the mock Pro purchase or the optional brokerage concept from the sandbox.
7. Open **Profile & Settings → Data Management → Reset All Data**, then confirm. Refresh at the welcome page to verify the initialized state.

## Financial methodology

| Component | Implementation |
|---|---|
| Risk assessment | A project-specific weighted 0–100 score with five 20-point bands. Horizon and early withdrawal form risk capacity. Loss tolerance, objectives, reaction, trade-off and volatility choices form risk tolerance. The loss and horizon rules can lower the final band. Experience changes explanation depth and contributes zero points. |
| Goal check | Required annualized return is `(target / initial)^(1 / years) - 1`. A cumulative target percentage can supply the target amount. The model combines required return, estimated growth, Monte Carlo probability, horizon and loss capacity. Target changes leave the risk band intact. |
| Historical estimates | Return is `P[t]/P[t-1] - 1`. The last three trading years supply up to 756 daily observations. The app requires at least 252 common daily returns. Annualized arithmetic means are shrunk halfway toward zero. Daily sample covariance is annualized by 252, shrunk 15% toward its diagonal and corrected to positive semidefinite. |
| Optimization | SciPy SLSQP maximizes `wᵀμ − λwᵀΣw/2`. The five bands use the brief’s equity ranges, defensive-bond floors and aversion coefficients. Constraints include full investment, nonnegative weights, ticker caps, exposure caps for overlapping US and international groups, a risk-band commodity cap, a high-yield/emerging-credit cap, a defensive-sector cap, and limits for TLT, VNQ and GLD. Broad aggregate bond funds and short Treasuries qualify for the defensive-bond floor. BND and AGG share a 50% cap. IEF, TIP and TLT share a 30% duration-sensitive cap. VNQ and the defensive sector ETFs count as equity-like. A failed solver uses a separately validated feasible policy benchmark when one exists. |
| Risk metrics | Model volatility is `sqrt(wᵀΣw)`. Historical portfolio drawdown uses daily constant-weight returns for the estimation window. Historical Sharpe uses aligned daily excess returns and a 0% cash/risk-free assumption. Zero volatility or insufficient history yields an unavailable Sharpe. |
| Diversification | The system computes single-asset and top-three concentration, asset-class and mandate-based geographic exposure, HHI and Pearson correlation on common daily returns. Correlations at or above 0.85 are flagged. Known overlap pairs are qualitative. Constituent-based overlaps and sector weights require verified holdings data. |
| Monte Carlo | 5,000 seeded, geometric Brownian motion paths, with monthly-sized steps ending exactly at the selected horizon. Drift uses the arithmetic estimate minus half the variance in log space. The chart shows the 10th, 50th and 90th percentiles by horizon. The model assumes constant parameters and independent shocks. It reports loss probability and, when applicable, modeled target probability. |
| Out-of-sample validation | A walk-forward test fits the constrained optimizer on a rolling training window (2, 3 or 5 years), freezes the weights, and holds them until the next scheduled rebalance (3, 6 or 12 months). Each fit uses only sessions strictly before its rebalance date, so the test window cannot leak into the allocation. Turnover is charged at a configurable one-way cost (10 bps by default). The same dates and costs apply to a VOO buy-and-hold benchmark and a 60/40 VOO/BND benchmark. Reported figures include annualized return, volatility, Sharpe, maximum drawdown and calendar-year returns. |
| Historical replay | Historical AI allocations use returns through the last completed session strictly before the requested start date. The first eligible session’s close establishes buy-and-hold positions. Index units can be fractional. All closes are total-return compatible, cash earns 0%, and the portfolio and VOO benchmark use the same dates and zero explicit fees. Dividends are embedded in the adjusted series. The replay stores the original fit and holdings as an immutable snapshot. Current manual weights can carry hindsight and are labeled as a fixed-weight exploration. |
| Review | Daily snapshots track cumulative return, benchmark return, peak-to-trough drawdown and asset dollar contributions. Realized volatility and Sharpe require 63 sessions. Realized geometric annualized return requires 252 sessions. Completion grants a one-time 30-day Pro trial when the user generates the review. |

Historical figures, model estimates and hypothetical outcomes appear with distinct labels. Price errors and gaps are reported or excluded through date alignment. Pre-inception data is left missing. Portfolio and benchmark use the same adjusted close basis within a replay.

## Data coverage and provenance

The primary refresh source is [Yahoo Finance via yfinance](https://ranaroussi.github.io/yfinance/reference/yfinance.price_history.html). The delivered cache combines three public Yahoo-derived archives with direct Yahoo Finance chart downloads for VXUS and SGOV. The [cache manifest](backend/data/market/manifest.json) records source URLs, retrieval dates, input checksums and per-symbol coverage.

| Cached symbols | First session | Last session | Source |
|---|---|---|---|
| VOO, VTI, QQQ, VWO, TLT, GLD, VNQ, IWM, EFA, VEU, AGG, SHY, IEF, TIP, LQD | 2014-01-02 | 2026-12-09 | [S&P 500 + ETF Historical Dataset](https://github.com/Johnbrick123/sp500-data) |
| BND, DBC, DBA, CPER, USO, SLV, BNDX, EMB, HYG, MBB, XLP, XLU, XLV | 2014-01-02 | 2026-08-20 | [marketdata Yahoo Finance archive](https://github.com/manisahni/marketdata) |
| VXUS | 2014-01-02 | 2026-12-10 | [Yahoo Finance](https://finance.yahoo.com/quote/VXUS/history/) |
| SGOV | 2020-06-01 | 2026-12-10 | [Yahoo Finance](https://finance.yahoo.com/quote/SGOV/history/) |

The 29 ETFs in the automatic recommendation pool share a latest estimation cutoff of **2026-08-20**, limited by BND and the commodity-bond archive. All 30 ETFs are available for manual allocations. The added commodity funds hold futures rather than single stocks: DBC and DBA are broad commodity and agriculture baskets, CPER tracks copper futures, USO tracks WTI crude, and SLV holds silver. BNDX, EMB, HYG and MBB add international, emerging-market, high-yield and mortgage-backed bond exposure; XLP, XLU and XLV add defensive sector equity. Historical runs require at least 252 observed daily returns for each included fund. The cache stores provider close where available and uses adjusted close for calculations. BND archive values contain adjusted close only. Providers may use slightly different dividend-adjustment conventions. Use the data locally for the course project and review applicable provider terms before redistribution.

VOO represents large US companies. VTI remains available for manual allocations and historical replay of saved manual weights. Automatic recommendations use VOO for the overlapping US equity exposure. In Portfolio Analysis, expand Fund facts for issuer-reported expenses, benchmarks and dated top holdings for VXUS and SGOV. These disclosures are for display. Sources are [Vanguard's VXUS fact sheet](https://workplace.vanguard.com/assets/corp/fund_communications/pdf_publish/us-products/fact-sheet/F3369.pdf) and the [iShares SGOV fund page](https://www.ishares.com/us/products/314116/ishares-0-3-month-treasury-bond-etf), including its [holdings download](https://www.ishares.com/us/products/314116/ishares-0-3-month-treasury-bond-etf/latest-holdings.csv).

FinPilot uses a static ETF universe, close-to-close data and back-adjusted series. It does not have point-in-time ETF constituents or original historical vendor snapshots. Re-scaling an entire pre-trade window for a later corporate action does not change its return ratios. Independent vendor revisions and survivorship effects remain possible.

## Local features and commercial scope

- **Working local flows** include guest and registered accounts, risk assessment, goal check, constrained optimization, manual allocation, diversification diagnostics, Monte Carlo, walk-forward out-of-sample validation, historical replay, VOO and 60/40 benchmarks, investment review, membership limits, rewards ledger, bilingual UI, theme persistence, and global reset.
- **Explanation modes** include the offline assistant and a configurable LLM connector. The exact configured provider is exercised only when credentials are supplied.
- **Illustrative flows** include challenge registration and account, sample leaderboard and payouts, gift redemptions, mock checkout, and the licensed-brokerage concept.
- **Planned** features include live virtual observation, a multiplayer contest trading engine, constituent-level sector and overlap analytics, advanced stress testing, and periodic portfolio reports. No commercial purchase places trades, transfers funds or collects payment details.

## Reset and storage

**Reset All Data** requires a signed-in local session, a loopback request and explicit confirmation. It removes local users and their dependent records in one SQLite transaction, clears browser storage for this origin, and returns to the welcome page. Price CSVs, metadata, app configuration, credentials, reward catalog and sample participants are retained. Set `FINPILOT_ALLOW_RESET=0` to disable this local reset endpoint.

Partial actions are **Retake Risk Assessment**, **Reset to AI Recommendation**, **Restart Simulation** and **Clear Chat History**. Completed replays stay available when restarted. Accounts use salted scrypt hashes, opaque session tokens and same-site cookies. This authentication design is scoped to a single-machine prototype.

## Verification

```sh
.venv/bin/python -m pytest -q backend/tests
npm --prefix frontend run build
npm --prefix frontend run test:e2e
```

The browser suite uses installed Google Chrome and temporary SQLite databases under `.test/`. The regular local database is outside the test process. Test ports default to 15173 and 18080 and can be changed with `FINPILOT_TEST_WEB_PORT` and `FINPILOT_TEST_API_PORT`.

See [implementation status](docs/IMPLEMENTATION_STATUS.md) for results and remaining limits. FinPilot AI is an educational investment prototype. Historical results and modeled estimates are uncertain. Codex assisted with the original development, test authoring, and verification. The walk-forward validation page, expanded ETF universe and Windows launcher were added with OpenClaw using a DeepSeek model. The project team should review the models, data rights, calculations and running application before presenting or extending the product.

## Publish to GitHub

This folder is already in an upload-ready layout: dependencies, local databases, test output and market-download scratch files are excluded by `.gitignore`, while the validated `backend/data/market` cache is included so the demo runs offline.

**Option A — GitHub web upload:** create an empty repository, then drag the contents of this folder into **Add file → Upload files**. The project has fewer than 100 tracked files, so one upload works.

**Option B — Git command line:**

```sh
git init
git add .
git commit -m "Initial commit: FinPilot AI demo with walk-forward validation"
git branch -M main
git remote add origin https://github.com/<your-account>/<repo-name>.git
git push -u origin main
```

Do not commit `.venv/`, `node_modules/`, `dist/`, `.test/`, `backend/data/*.sqlite3` or `.env`; they are already ignored.

## Render course demo

[`render.yaml`](render.yaml) configures a single Singapore-region Free web service. The build compiles the React frontend with Node and installs the Python API dependencies. The hosted entry point serves the built frontend and API on the same HTTPS origin. It accepts browser writes from the service's `RENDER_EXTERNAL_URL`, sets secure session cookies, and disables global reset. It creates a separate SQLite database at `/tmp/finpilot-render.sqlite3`.

The Render service can be provisioned from a connected private repository using the [Blueprint](https://render.com/docs/infrastructure-as-code) in the project root. Keep the local `.env`, local SQLite files, test artifacts, and dependencies out of the repository. An LLM key is optional for the hosted demo.

The Free service can sleep after inactivity. The first visit can take about a minute, and guest progress can disappear after the service sleeps or restarts. The public demo uses the bundled real-data snapshot and does not refresh from Yahoo during deployment. [Render Free limits](https://render.com/docs/free)

## Browser-only classroom link

[Open the self-contained FinPilot AI guest demo](https://weiyiyao0220-commits.github.io/finpilot-demo/). The public GitHub Pages site serves only the generated demo assets. The finance engine, SciPy optimizer, Monte Carlo scenarios and SQLite run inside the visitor's browser using a self-hosted Pyodide WebAssembly runtime. The first time a visitor starts a session, the browser downloads the calculation engine. Guest progress is stored in IndexedDB on that browser. The shareable build uses normalized historical price indices and rules-based assistant explanations. The browser edition uses guest sessions, with no shared accounts or remote database.

To regenerate the shareable build and check it with a static server:

```sh
.venv/bin/python -m backend.scripts.build_browser_demo
.venv/bin/python -m http.server 15372 --bind 127.0.0.1 --directory frontend/dist-browser
```

In a separate terminal, run `node frontend/scripts/check-browser-demo.mjs http://127.0.0.1:15372/` to check guest entry, risk and goal analysis, portfolio edits, projection, replay review, assistant, challenge, reward redemption, persistence and reset. The full-stack build supports separate deployments with shared server-side persistence and configured AI integrations.
