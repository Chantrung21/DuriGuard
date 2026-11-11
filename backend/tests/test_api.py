"""
Automated API tests for the DuriGuard backend (pytest + FastAPI TestClient).
Run from the backend folder:   py -m pytest -v
The server does NOT need to be running: TestClient starts the app in memory,
loads the real CSV and both .pkl models, and sends real HTTP requests to it.
No test calls NASA POWER, so the tests also pass offline.
"""
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # so "import main" finds backend/main.py
from main import app  # noqa: E402

VALID = {   # a valid Advanced-mode input (expected result: Medium)
    "rainfall_mm": 0.4, "rain_7day_sum": 58.4, "humidity_7day_avg": 89.0,
    "wind_speed_ms": 1.1, "temp_7day_avg": 26.3, "consecutive_dry_days": 4,
}
HIGH = {**VALID, "rainfall_mm": 12.5, "rain_7day_sum": 96.3, "humidity_7day_avg": 90.2,
        "wind_speed_ms": 1.6, "temp_7day_avg": 25.8, "consecutive_dry_days": 0}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:   # "with" runs the start-up code (loads CSV and models)
        yield c


def advanced(client, features, save=False):
    return client.post("/predict", json={"mode": "advanced", "features": features, "save": save})


# ---------------- TC01-TC03: basic availability ----------------
def test_tc01_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json() == {"status": "ok"}


def test_tc02_meta(client):
    body = client.get("/meta").json()
    assert len(body["districts"]) == 6
    assert body["date_min"] == "2015-01-01" and body["date_max"] == "2025-12-25"
    assert set(body["parameters"]) == set(VALID)
    assert set(body["thresholds"]) == {"rain_7day_sum", "humidity_7day_avg", "wind_speed_ms"}


def test_tc03_features_valid(client):
    r = client.get("/features", params={"district": "Raub & Lipis", "date": "2025-10-30"})   # "&" must be encoded correctly
    assert r.status_code == 200
    assert r.json()["source"] == "csv" and set(r.json()["features"]) == set(VALID)


# ---------------- TC04-TC06: /features errors (equivalence partitions of district and date) ----------------
@pytest.mark.parametrize("params, status", [
    ({"district": "Nowhere", "date": "2025-10-30"}, 404),     # unknown district
    ({"district": "Bentong", "date": "2014-12-31"}, 404),     # one day before the first date (boundary)
    ({"district": "Bentong", "date": "30/10/2025"}, 422),     # wrong date format
])
def test_tc04_06_features_errors(client, params, status):
    r = client.get("/features", params=params)
    assert r.status_code == status
    assert isinstance(r.json()["detail"], str)                # one error shape: {"detail": "..."}


# ---------------- TC07-TC10: /predict results (decision table of the risk rule) ----------------
def test_tc07_predict_basic(client):
    body = client.post("/predict", json={"mode": "basic", "district": "Bentong", "date": "2025-10-30"}).json()
    assert body["risk"]["label"] in {"Low", "Medium", "High"}
    assert len(body["factors"]) == 3
    assert body["dry"]["if_no_rain_days"] == body["dry"]["current_days"] + 7
    assert body["dry"]["model_estimate_day7"] >= 0            # Ridge output is clipped at 0


@pytest.mark.parametrize("features, label", [
    (HIGH, "High"),                                            # 3 of 3 factors in the High zone
    (VALID, "Medium"),                                         # only humidity in the High zone
    ({**HIGH, "rainfall_mm": 0, "consecutive_dry_days": 6}, "Low"),   # no rain today -> always Low
])
def test_tc08_10_predict_labels(client, features, label):
    r = advanced(client, features)
    assert r.status_code == 200 and r.json()["risk"]["label"] == label


# ---------------- TC11-TC15: validation (boundary values and cross-field rules) ----------------
@pytest.mark.parametrize("change, status", [
    ({"humidity_7day_avg": 100.0}, 200),                       # upper boundary, valid
    ({"humidity_7day_avg": 100.1}, 422),                       # just above the boundary
    ({"wind_speed_ms": -0.1}, 422),                            # below the lower boundary
    ({"rainfall_mm": "abc"}, 422),                             # wrong type
    ({"rainfall_mm": 12.5, "rain_7day_sum": 8.0, "consecutive_dry_days": 0}, 400),   # 7-day rain < today's rain
    ({"rainfall_mm": 5.0, "rain_7day_sum": 60.0, "consecutive_dry_days": 3}, 400),   # rain >= 1 mm but dry days > 0
])
def test_tc11_16_validation(client, change, status):
    assert advanced(client, {**VALID, **change}).status_code == status


def test_tc17_missing_inputs(client):
    r = client.post("/predict", json={"mode": "basic"})
    assert r.status_code == 422 and "district" in r.json()["detail"]


def test_tc18_soft_warning(client):
    r = advanced(client, {**VALID, "wind_speed_ms": 25.0})   # allowed, but outside the training range
    assert r.status_code == 200 and len(r.json()["warnings"]) >= 1


# ---------------- TC19-TC21: history (save, list, delete) ----------------
def test_tc19_21_history(client):
    saved = advanced(client, VALID, save=True).json()["id"]
    assert saved is not None
    ids = [h["id"] for h in client.get("/predictions").json()]
    assert ids[0] == saved                                     # newest first
    assert client.delete(f"/predictions/{saved}").status_code == 200
    assert client.delete(f"/predictions/{saved}").status_code == 404   # already gone


# ---------------- TC22-TC26: Trends data ----------------
def test_tc22_weather_daily(client):
    body = client.get("/weather", params={"district": "Bentong", "start": "2025-10-17", "end": "2025-10-30"}).json()
    assert body["resolution"] == "daily" and len(body["points"]) == 14


def test_tc23_weather_long_range_is_weekly(client):
    body = client.get("/weather", params={"district": "Muar", "start": "2015-01-01", "end": "2025-12-25"}).json()
    assert body["resolution"] == "weekly" and len(body["points"]) < 731


@pytest.mark.parametrize("params, status", [
    ({"district": "Muar", "start": "2025-06-30", "end": "2025-01-01"}, 400),                         # end before start
    ({"district": "Muar", "start": "2025-06-01", "end": "2026-03-01"}, 404),                         # outside the data
    ({"district": "Muar", "start": "2025-06-01", "end": "2025-06-30", "resolution": "hourly"}, 422),  # bad option
])
def test_tc24_26_weather_errors(client, params, status):
    assert client.get("/weather", params=params).status_code == status


# ---------------- TC27-TC28: calendar, and consistency with /predict ----------------
def test_tc27_calendar(client):
    days = client.get("/risk-calendar", params={"district": "Segamat", "year": 2025}).json()["days"]
    assert days[0]["date"] == "2025-01-01" and days[-1]["date"] == "2025-12-25"
    assert client.get("/risk-calendar", params={"district": "Segamat", "year": 2030}).status_code == 404


def test_tc28_calendar_matches_predict(client):
    days = client.get("/risk-calendar", params={"district": "Segamat", "year": 2025}).json()["days"]
    for day in days[::30]:                                     # about 12 days spread over the year
        r = client.post("/predict", json={"mode": "basic", "district": "Segamat", "date": day["date"]}).json()
        assert r["risk"]["label"] == day["risk"]


# ---------------- TC29-TC32: Home, About and extra endpoints ----------------
def test_tc29_overview(client):
    body = client.get("/overview", params={"date": "2025-06-01"}).json()   # a fixed CSV date, so no NASA call
    assert body["source"] == "csv" and len(body["districts"]) == 6
    assert all(len(d["recent_rain"]) == 14 for d in body["districts"])


def test_tc30_model_info(client):
    body = client.get("/model-info").json()
    assert body["model1"]["accuracy"] > 0.95                   # the model reproduces the labelling rule
    assert len(body["model1"]["confusion"]) == 3


def test_tc31_climatology_year_wrap(client):
    days = client.get("/climatology", params={"district": "Bentong", "date": "2025-12-30"}).json()["days"]
    assert len(days) == 7 and days[0]["date"] == "2025-12-31"


def test_tc32_scenario_grid(client):
    body = client.post("/scenario-grid", json={"rainfall_mm": 12.5, "wind_speed_ms": 1.6}).json()
    assert len(body["cells"]) == len(body["x"]) * len(body["y"])
    assert all(not c["possible"] for c in body["cells"] if c["rain_7day_sum"] < 12.5)
    no_rain = client.post("/scenario-grid", json={"rainfall_mm": 0, "wind_speed_ms": 1.6}).json()
    assert {c["risk"] for c in no_rain["cells"]} == {"Low"}