from pathlib import Path
BASE_DIR = Path(__file__).parent
CSV_PATH = BASE_DIR / "data" / "durian_weather_final.csv"
MODEL1_PATH = BASE_DIR / "models" / "model1.pkl"
MODEL2_PATH = BASE_DIR / "models" / "model2.pkl"
FRONTEND_ORIGINS = ["http://localhost:3000", "http://localhost:5173"]
DATE_MIN = "2015-01-01"
DISTRICTS = [
    {"name": "Raub & Lipis", "state": "Pahang", "lat": 3.79, "lon": 101.86},
    {"name": "Bentong", "state": "Pahang", "lat": 3.52, "lon": 101.92},
    {"name": "Jerantut", "state": "Pahang", "lat": 3.94, "lon": 102.36},
    {"name": "Kluang & Batu Pahat", "state": "Johor", "lat": 2.03, "lon": 103.32},
    {"name": "Segamat", "state": "Johor", "lat": 2.52, "lon": 102.82},
    {"name": "Muar", "state": "Johor", "lat": 2.04, "lon": 102.57},
]
PARAMETERS = {
    "rainfall_mm":          {"label": "Rain today", "unit": "mm", "step": 0.1, "hard": (0, 500), "integer": False},
    "rain_7day_sum":        {"label": "Rain, last 7 days", "unit": "mm", "step": 0.1, "hard": (0, 1000), "integer": False},
    "humidity_7day_avg":    {"label": "Humidity, 7-day average", "unit": "%", "step": 0.1, "hard": (0, 100), "integer": False},
    "wind_speed_ms":        {"label": "Wind speed", "unit": "m/s", "step": 0.1, "hard": (0, 30), "integer": False},
    "temp_7day_avg":        {"label": "Temperature, 7-day average", "unit": "°C", "step": 0.1, "hard": (0, 45), "integer": False},
    "consecutive_dry_days": {"label": "Dry days in a row", "unit": "days", "step": 1, "hard": (0, 60), "integer": True},
}
FEATURE_KEYS = list(PARAMETERS)


# ---- NASA POWER live data (only used for dates after the end of the CSV) ----
ENABLE_NASA = True
NASA_LAG_DAYS = 5              # NASA meteorology is available up to "today minus a few days"
NASA_TIMEOUT_SECONDS = 15
NASA_CACHE_SECONDS = 3600      # the same request is never sent twice within an hour
NASA_HISTORY_DAYS = 30         # days fetched before the chosen date (needed for the dry-day streak)

# ---- other settings ----
SCENARIO_RAIN = (0, 150, 6)        # 7-day rain axis of the scenario map: start, stop, step (mm)
SCENARIO_HUMIDITY = (75, 95, 1)    # 7-day humidity axis: start, stop, step (%)
CLIMATOLOGY_WINDOW_DAYS = 3        # "same time of year" = same day of year +/- 3 days