# DuriGuard – Frontend (React + D3)

COS30049 Assignment 3, frontend only. React 18, React Router, Axios, **D3 for every chart** (no other chart library), Tailwind CSS for styling.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

## Mock mode vs real backend

`.env` controls it (copy from `.env.example`):

| `VITE_USE_MOCK` | What happens |
| --- | --- |
| `true` (default) | No server needed. `src/mock/engine.js` answers every call with the same JSON shapes and `{ "detail": "..." }` errors as the FastAPI contract, using your **real data** (`src/mock/dataset.json`, built from `durian_weather_final.csv`: 6 districts, 2015-01-01 to 2025-12-25). |
| `false` | Calls go to `/api/*`. `vite.config.js` proxies `/api` to `http://localhost:8000` (the `/api` prefix is stripped). For a production build set `VITE_API_BASE`. |

### What is real and what is stand-in in mock mode

| Real (from your CSV and report) | Stand-in until the backend is connected |
| --- | --- |
| Weather, 6 features per day, risk labels, p25/p75 thresholds, date range, trained value ranges | Disease **probabilities** (the label itself follows your labelling rule, which matches the CSV labels 99.8 %) |
| Trends line chart, risk calendar, Home cards (all read from the CSV) | Dry-spell estimate: a Ridge refit on the CSV, not your saved `model2.pkl` |
| About text, limitations and score notes (from the report) | Confusion matrices and importance: regenerated from the CSV with scikit-learn (Model 1: GB 0.999, RF 0.998, LR 0.779). Your Table 3 shows LR 0.804, so replace them with `model1_confusion.json` and the importance files through `/model-info` |

Mock extras: `window.__duriguardOffline(true)` in the browser console simulates a dead server (shows the red banner and Retry); `window.__duriguardOffline(false)` restores it. Mock history is kept in `localStorage`.

## Folder map

```
src/
  index.js  App.js  api.js  constants.js  utils.js  context.js  styles.css
  pages/        Home.js  RiskCheck.js  Trends.js  About.js
  components/   Layout.js  ParameterField.js  ResultCard.js  HistoryTable.js  RiskBadge.js  Icon.js
  charts/       LineChart.js  Heatmap.js  ThresholdScale.js  DryProgress.js  BarChart.js  chartUtils.js
  mock/         meta  features  predict  predictions  weather  calendar  overview  model-info (.json)  engine.js
```

## Charts (all D3)

| ID | Where | File | Interactions |
| --- | --- | --- | --- |
| CH1 | Home cards | `LineChart` (`variant="spark"`) | hover tooltip |
| CH2 | About | `Heatmap` (confusion matrix) | algorithm selector, tooltip |
| CH3 | About | `BarChart` (importance) | Model 1 / Model 2 toggle with animation |
| CH4 | Risk Check | `BarChart` (class probabilities) | animated, tooltip, predicted class in bold |
| CH5 | Risk Check | `ThresholdScale` | % of p75, dashed 100 % line, red above 100 %, fixed scale |
| CH6 | Risk Check | `DryProgress` | 0–15 day bar, today dot, hollow 7-day estimate, one tooltip at a time |
| CH7 | Trends | `LineChart` (`variant="full"`) | brush zoom, Reset zoom, crosshair + tooltip, metric switch without refetch |
| CH8 | Trends | `Heatmap` (12 × 31 calendar) | tooltip, click opens Risk Check, redraw on year change |

## Backend contract the frontend expects

All errors: `{ "detail": "plain message" }` with status 400, 404, 422 or 503.

| Call | Notes |
| --- | --- |
| `GET /meta` | `date_min`, `date_max`, `districts[{key,name,state,lat,lon}]`, `params[{key,label,unit,step,min,max,soft_min,soft_max,typical}]`, `thresholds{rain_7day_sum|humidity_7day_avg|wind_speed_ms:{p25,p75}}`. **`district` everywhere else is `districts[].key`.** |
| `GET /features?district=&date=` | `{ features, source: "csv"|"nasa", warnings[] }` |
| `POST /predict` | body `{ mode, district?, date?, features?, save }` → `{ id, source, risk{label,probabilities{low,medium,high},explanation,advice[]}, factors[{key,label,unit,value,p25,p75,pct_of_p75,over}], dry{current,if_no_rain,estimate,reliability}, features, warnings[] }` |
| `GET /predictions`, `DELETE /predictions/{id}`, `GET /predictions/export` | list item: `{ id, timestamp, mode, district, district_name, date, risk, dry_days, features }`; export is a CSV file |
| `GET /weather?district=&start=&end=` | `{ district, start, end, resolution: "daily"|"weekly", points[{date,rain,humidity,temp,risk}] }` |
| `GET /risk-calendar?district=&year=` | `{ year, days[{date, risk|null}] }` |
| `GET /overview?date=` | `{ date, fallback, districts[{key,name,state,risk,dry_days,rain14[{date,mm}],cumulative_mm}] }` |
| `GET /model-info` | see `src/mock/model-info.json` |

Example responses are in `src/mock/*.json`. If your backend uses different names, change them in `api.js` only (one normaliser per call).

Parameter limits live in `src/constants.js` and must match `backend/config.py`. `/meta` values override the local ones at runtime.
