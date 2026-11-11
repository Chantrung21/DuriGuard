# DuriGuard: Durian Disease Risk and Dry-Spell Web App

**COS30049 Computing Technology Innovation Project · Assignment 3 · Group 08**

DuriGuard is a full-stack web app for durian growers in Pahang and Johor (Malaysia). It turns daily weather into:

- a **disease-risk level** (Low / Medium / High) for Phytophthora root rot (Model 1, Gradient Boosting), and
- a **dry-spell outlook** for flowering (Model 2, Ridge Regression, reference only).

**Stack:** React 18 + Vite + D3.js (frontend) · FastAPI + pandas + scikit-learn (backend) · NASA POWER API (live weather after the dataset ends).

---

## 1. Requirements

| Tool | Version |
|---|---|
| Python | 3.14 (3.11 or newer should work) |
| Node.js | 18 or newer (tested on 24) |
| npm | comes with Node.js |

The `.pkl` models were saved with **scikit-learn 1.9.1**. Install exactly the versions in `backend/requirements.txt`, otherwise the models may not load.

---

## 2. Folder structure

```
cos30049-g8-a3/
├── backend/
│   ├── main.py              # FastAPI app: CORS, start-up loading, error handlers
│   ├── config.py            # districts, input limits, file paths, NASA settings
│   ├── schemas.py           # Pydantic request/response models (input validation)
│   ├── routes.py            # all API endpoints
│   ├── data_service.py      # reads the CSV, weather series, calendar, climatology
│   ├── model_service.py     # loads the 2 models, runs predictions, scenario grid
│   ├── nasa_service.py      # NASA POWER live data (cache + fallback)
│   ├── insights_service.py  # Home overview and About page model results
│   ├── requirements.txt
│   ├── data/                # durian_weather_final.csv (2015-01-01 to 2025-12-25)
│   ├── models/              # model1.pkl, model2.pkl (trained in Assignment 2)
│   ├── scripts/             # check_files.py, check_labels.py (data/model checks)
│   └── tests/               # test_api.py (30 automated API tests)
├── frontend/
│   ├── index.html, package.json, vite.config.js, tailwind.config.js, .env.example
│   └── src/
│       ├── index.js, App.js, api.js, constants.js, context.js, utils.js, styles.css
│       ├── pages/           # Home, RiskCheck, Trends, About
│       ├── components/      # Layout, ResultCard, HistoryTable, ParameterField, RiskBadge, Icon
│       ├── charts/          # D3 charts: LineChart, Heatmap, BarChart, ThresholdScale, DryProgress
│       └── mock/            # sample data to run the frontend without the backend
└── README.md
```

---

## 3. Run the backend

**Windows (Command Prompt):**

```bat
cd backend
py -m pip install -r requirements.txt
py -m uvicorn main:app --reload
```

**macOS / Linux:**

```bash
cd backend
python3 -m pip install -r requirements.txt
python3 -m uvicorn main:app --reload
```

- API: http://localhost:8000
- Interactive API docs (Swagger): **http://localhost:8000/docs**
- On start-up the server loads the CSV and both models once.

**Live NASA data:** dates after 25/12/2025 are fetched from NASA POWER (needs internet, cached for 1 hour). To run fully offline, set `ENABLE_NASA = False` in `backend/config.py`; the app then uses the dataset only.

---

## 4. Run the frontend

Open a second terminal (keep the backend running):

**Windows (Command Prompt):**

```bat
cd frontend
npm install
copy .env.example .env
npm run dev
```

**macOS / Linux:**

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open **http://localhost:5173**.

- `.env` must contain `VITE_USE_MOCK=false` to use the real backend. **Without `.env` the app runs on mock data.**
- Vite forwards `/api/*` to `http://localhost:8000`, so no extra CORS setup is needed.
- If PowerShell blocks `npm`, use Command Prompt (cmd) instead.

---

## 5. Run the tests

```bat
cd backend
py -m pip install pytest httpx
py -m pytest -v
```

On macOS / Linux use `python3` instead of `py`.

Expected result: **30 passed**. The server does not need to be running, and no test calls NASA.
If pytest fails with `No module named 'platformdirs.pytest_plugin'`, run `py -m pip install --upgrade platformdirs`.

---

## 6. API endpoints

All dates use `yyyy-mm-dd`. Every error returns `{"detail": "message"}` with status 400, 404, 422, 503 or 500.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Server check |
| GET | `/meta` | Districts, date range, input limits, p25/p75 thresholds |
| GET | `/features?district=&date=` | The 6 weather inputs for a district and date (CSV or NASA) |
| POST | `/predict` | Run both models (Basic: district + date; Advanced: 6 values) |
| GET | `/predictions` | Saved prediction history (newest first) |
| DELETE | `/predictions/{id}` | Delete one saved prediction |
| GET | `/weather?district=&start=&end=&resolution=` | Weather series for Trends (daily, or weekly for long ranges) |
| GET | `/risk-calendar?district=&year=` | Daily risk level for one year |
| GET | `/climatology?district=&date=` | Typical next 7 days (not a forecast) |
| GET | `/overview?date=` | Risk and dry days for all 6 districts (Home) |
| GET | `/model-info` | Test-set results of both models (About) |
| POST | `/scenario-grid` | Predicted risk over 7-day rain × humidity |

Example request (`POST /predict`, Advanced mode):

```json
{
  "mode": "advanced",
  "features": {
    "rainfall_mm": 12.5, "rain_7day_sum": 96.3, "humidity_7day_avg": 90.2,
    "wind_speed_ms": 1.6, "temp_7day_avg": 25.8, "consecutive_dry_days": 0
  },
  "save": false
}
```

Full request and response schemas: http://localhost:8000/docs

---

## 7. Notes and limitations

- Disease labels come from a fixed weather rule (no real outbreak records), so Model 1's high accuracy shows it learned the rule, not that it forecasts outbreaks.
- Model 2 (dry spell) is weak (R² ≈ 0) and is shown as **reference only**.
- History is kept in memory and is cleared when the backend restarts.
- Trends shows historical data (2015 to 25/12/2025) only; live NASA data is used in Home and Risk Check.

## Data sources

- **NASA POWER Data Access Viewer** (historical training data, 2015–2025, downloaded as CSV in Assignment 2): https://power.larc.nasa.gov/data-access-viewer/
- **NASA POWER Daily API** (live data for dates after 25/12/2025, called by `backend/nasa_service.py`): https://power.larc.nasa.gov/api/temporal/daily/point
- **NOAA CPC Niño 3.4 index** (used in the Assignment 2 analysis): https://www.cpc.ncep.noaa.gov/data/indices/sstoi.indices