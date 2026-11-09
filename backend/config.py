from pathlib import Path

BASE_DIR = Path(__file__).parent
CSV_PATH = BASE_DIR / "data" / "durian_weather_final.csv"
MODEL1_PATH = BASE_DIR / "models" / "model1.pkl"
MODEL2_PATH = BASE_DIR / "models" / "model2.pkl"

# React dev servers: create-react-app uses 3000, Vite uses 5173
FRONTEND_ORIGINS = ["http://localhost:3000", "http://localhost:5173"]

DATE_MIN = "2015-01-01"

# Names must match the "district" column of the CSV exactly
DISTRICTS = [
    {"name": "Raub & Lipis", "state": "Pahang", "lat": 3.79, "lon": 101.86},
    {"name": "Bentong", "state": "Pahang", "lat": 3.52, "lon": 101.92},
    {"name": "Jerantut", "state": "Pahang", "lat": 3.94, "lon": 102.36},
    {"name": "Kluang & Batu Pahat", "state": "Johor", "lat": 2.03, "lon": 103.32},
    {"name": "Segamat", "state": "Johor", "lat": 2.52, "lon": 102.82},
    {"name": "Muar", "state": "Johor", "lat": 2.04, "lon": 102.57},
]

# The 6 inputs. "hard" = reject outside this range. Keys must match the model feature names.
PARAMETERS = {
    "rainfall_mm":          {"label": "Rain today",                "unit": "mm",  "step": 0.1, "hard": (0, 500),  "integer": False},
    "rain_7day_sum":        {"label": "Rain, last 7 days",         "unit": "mm",  "step": 0.1, "hard": (0, 1000), "integer": False},
    "humidity_7day_avg":    {"label": "Humidity, 7-day average",   "unit": "%",   "step": 0.1, "hard": (0, 100),  "integer": False},
    "wind_speed_ms":        {"label": "Wind speed",                "unit": "m/s", "step": 0.1, "hard": (0, 30),   "integer": False},
    "temp_7day_avg":        {"label": "Temperature, 7-day average","unit": "°C",  "step": 0.1, "hard": (0, 45),   "integer": False},
    "consecutive_dry_days": {"label": "Dry days in a row",         "unit": "days","step": 1,   "hard": (0, 60),   "integer": True},
}
FEATURE_KEYS = list(PARAMETERS)