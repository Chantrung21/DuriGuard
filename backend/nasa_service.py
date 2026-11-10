"""Fetches recent daily weather from NASA POWER and turns it into the 6 model inputs."""
import datetime as dt
import json
import time
import urllib.error
import urllib.parse
import urllib.request

import numpy as np
import pandas as pd

import config

API_URL = "https://power.larc.nasa.gov/api/temporal/daily/point"
NASA_COLUMNS = ["T2M", "RH2M", "WS2M", "PRECTOTCORR"]   # temperature, humidity, wind, rain


class DataUnavailable(Exception):
    """NASA could not be reached or has no data yet (the API turns it into HTTP 503)."""


_cache = {}   # (district, date) -> (time stored, result)


def latest_available() -> dt.date:
    """Newest date NASA is expected to have."""
    return dt.date.today() - dt.timedelta(days=config.NASA_LAG_DAYS)


def fetch_daily(district: str, start: dt.date, end: dt.date) -> pd.DataFrame:
    """One request to NASA POWER. Returns a table indexed by date with the 4 raw columns."""
    place = next(d for d in config.DISTRICTS if d["name"] == district)
    query = urllib.parse.urlencode({
        "parameters": ",".join(NASA_COLUMNS), "community": "AG",
        "latitude": place["lat"], "longitude": place["lon"],
        "start": f"{start:%Y%m%d}", "end": f"{end:%Y%m%d}", "format": "JSON",
    })
    try:
        with urllib.request.urlopen(f"{API_URL}?{query}", timeout=config.NASA_TIMEOUT_SECONDS) as response:
            payload = json.load(response)
        values = payload["properties"]["parameter"]
        table = pd.DataFrame({name: pd.Series(values[name]) for name in NASA_COLUMNS})
        table.index = pd.to_datetime(table.index, format="%Y%m%d")
        return table
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError) as error:
        raise DataUnavailable("Could not get live data from NASA POWER right now. "
                              "Choose a date up to 25/12/2025 or use Advanced mode.") from error


def build_result(raw: pd.DataFrame, day: dt.date) -> dict:
    """Clean the raw table like the training pipeline did, then compute the 6 values for `day`."""
    table = raw.replace(-999, np.nan).astype(float).sort_index()       # -999 means missing
    table = table.interpolate(method="linear", limit=3)                # fill gaps of up to 3 days
    stamp = pd.Timestamp(day)
    if stamp not in table.index or table.loc[stamp].isna().any():
        raise DataUnavailable("NASA POWER does not have complete data for that date yet. Try an earlier date.")

    rain = table["PRECTOTCORR"]
    dry = rain < 1
    streak = dry.groupby((~dry).cumsum()).cumsum()                     # consecutive days with rain < 1 mm
    row = stamp
    features = {
        "rainfall_mm": round(float(rain[row]), 2),
        "rain_7day_sum": round(float(rain.rolling(7, min_periods=1).sum()[row]), 2),
        "humidity_7day_avg": round(float(table["RH2M"].rolling(7, min_periods=1).mean()[row]), 2),
        "wind_speed_ms": round(float(table["WS2M"][row]), 2),
        "temp_7day_avg": round(float(table["T2M"].rolling(7, min_periods=1).mean()[row]), 2),
        "consecutive_dry_days": int(streak[row]),
    }
    last14 = table.loc[:stamp].tail(14)
    recent = [{"date": d.date(), "rainfall_mm": None if np.isnan(v) else round(float(v), 2)}
              for d, v in last14["PRECTOTCORR"].items()]
    return {"features": features, "recent_rain": recent}


def _get(district: str, day: dt.date) -> dict:
    key = (district, day)
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < config.NASA_CACHE_SECONDS:
        return hit[1]
    raw = fetch_daily(district, day - dt.timedelta(days=config.NASA_HISTORY_DAYS - 1), day)
    result = build_result(raw, day)
    _cache[key] = (time.time(), result)
    return result


def get_features_live(district: str, day: dt.date) -> dict:
    return _get(district, day)["features"]


def recent_rain(district: str, day: dt.date, days: int = 14) -> list[dict]:
    return _get(district, day)["recent_rain"][-days:]