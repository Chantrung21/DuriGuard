"""Reads the CSV once and answers questions about it (and asks NASA for dates after the CSV ends)."""
import datetime as dt

import numpy as np
import pandas as pd

import config
import nasa_service


class DataNotFound(Exception):
    """Raised when a district or date has no data (the API turns it into HTTP 404)."""


NASA_WARNING = ("Recent data comes from NASA POWER near-real-time estimates, which can differ slightly "
                "from the data the models were trained on.")
MAX_DAILY_POINTS = 731   # longer ranges are averaged by week so charts stay light

_df = None  # the whole dataset, loaded once


def load_data():
    """Read the CSV into memory. Called once when the server starts."""
    global _df
    _df = pd.read_csv(config.CSV_PATH, parse_dates=["date"])
    _df = _df.sort_values(["district", "date"]).reset_index(drop=True)


def get_dataframe():
    return _df


def set_labels(labels) -> None:
    """Replace the risk label of every row (keeps the app and the model consistent)."""
    _df["disease_risk_label"] = list(labels)


def date_min() -> dt.date:
    return dt.date.fromisoformat(config.DATE_MIN)


def date_max() -> dt.date:
    """Last date in the CSV."""
    return _df["date"].max().date()


def date_max_live() -> dt.date:
    """Last date a user can pick: the end of the CSV, or later when NASA live data is switched on."""
    if config.ENABLE_NASA:
        return max(date_max(), nasa_service.latest_available())
    return date_max()


def _district_rows(district: str) -> pd.DataFrame:
    known = [x["name"] for x in config.DISTRICTS]
    if district not in known:
        raise DataNotFound(f"Unknown district '{district}'. Choose one of: {', '.join(known)}.")
    return _df[_df["district"] == district]


def get_meta(thresholds: dict) -> dict:
    """Everything the frontend needs once at start-up."""
    parameters = {}
    for key, info in config.PARAMETERS.items():
        column = _df[key]
        parameters[key] = {
            "label": info["label"], "unit": info["unit"], "step": info["step"],
            "hard": list(info["hard"]),
            "seen": [float(column.min()), float(column.max())],
            "typical": float(column.median()),
        }
    return {
        "districts": config.DISTRICTS,
        "date_min": date_min(),
        "date_max": date_max(),
        "date_max_live": date_max_live(),
        "parameters": parameters,
        "thresholds": {k: {"p25": float(v[0]), "p75": float(v[1])} for k, v in thresholds.items()},
    }


def get_features(district: str, day: dt.date) -> dict:
    """The 6 values of one district on one date: from the CSV, or from NASA for newer dates."""
    rows = _district_rows(district)
    last = date_max()

    if date_min() <= day <= last:
        found = rows[rows["date"] == pd.Timestamp(day)]
        if found.empty:
            raise DataNotFound(f"No data for {district} on {day:%d/%m/%Y}.")
        row = found.iloc[0]
        values = {key: round(float(row[key]), 2) for key in config.FEATURE_KEYS}   # round away float noise
        values["consecutive_dry_days"] = int(row["consecutive_dry_days"])
        return {"district": district, "date": day, "source": "csv", "features": values, "warnings": []}

    if config.ENABLE_NASA and last < day <= nasa_service.latest_available():
        values = nasa_service.get_features_live(district, day)   # may raise DataUnavailable (HTTP 503)
        return {"district": district, "date": day, "source": "nasa", "features": values, "warnings": [NASA_WARNING]}

    raise DataNotFound(f"No data for {day:%d/%m/%Y}. Available dates: {date_min():%d/%m/%Y} to {date_max_live():%d/%m/%Y}.")


def get_recent_rain(district: str, day: dt.date, days: int = 14) -> list[dict]:
    """Daily rain of the last `days` days up to `day` (for the small charts)."""
    if day > date_max():
        return nasa_service.recent_rain(district, day, days)
    rows = _district_rows(district)
    part = rows[(rows["date"] > pd.Timestamp(day) - pd.Timedelta(days=days)) & (rows["date"] <= pd.Timestamp(day))]
    return [{"date": d.date(), "rainfall_mm": round(float(v), 2)} for d, v in zip(part["date"], part["rainfall_mm"])]


def get_weather(district: str, start: dt.date, end: dt.date, resolution: str = "daily") -> dict:
    """Weather series for the Trends chart. Daily points, or weekly averages for long ranges."""
    rows = _district_rows(district)
    first, last = rows["date"].min().date(), rows["date"].max().date()
    if start < first or end > last:
        raise DataNotFound(f"No data outside {first:%d/%m/%Y} to {last:%d/%m/%Y}.")
    part = rows[(rows["date"] >= pd.Timestamp(start)) & (rows["date"] <= pd.Timestamp(end))]
    if part.empty:
        raise DataNotFound("No data for this date range.")

    if resolution == "daily" and len(part) > MAX_DAILY_POINTS:
        resolution = "weekly"
    columns = ["rainfall_mm", "humidity_pct", "temp_avg_c", "rain_7day_sum", "consecutive_dry_days"]

    if resolution == "daily":
        table = part[["date"] + columns].copy()
        table["risk"] = part["disease_risk_label"].astype(str).values
    else:
        # one point per 7 days: average of the week; most common risk label; longest dry streak
        part = part.set_index("date")
        grouped = part.resample("7D")
        table = grouped[columns].mean()
        table["rain_7day_sum"] = grouped["rain_7day_sum"].last()
        table["consecutive_dry_days"] = grouped["consecutive_dry_days"].max()
        table["risk"] = grouped["disease_risk_label"].agg(lambda s: s.astype(str).value_counts().idxmax())
        table = table.dropna(subset=["rainfall_mm"]).reset_index()

    numeric = table.select_dtypes("number").columns
    table[numeric] = table[numeric].round(2)
    table["date"] = table["date"].dt.date
    return {"district": district, "resolution": resolution, "points": table.to_dict("records")}


def get_calendar(district: str, year: int) -> dict:
    """The disease-risk label of every day of one year (for the calendar heatmap)."""
    rows = _district_rows(district)
    part = rows[rows["date"].dt.year == year]
    if part.empty:
        first, last = rows["date"].min().year, rows["date"].max().year
        raise DataNotFound(f"No data for {year}. Available years: {first} to {last}.")
    days = [{"date": d.date(), "risk": str(r)} for d, r in zip(part["date"], part["disease_risk_label"])]
    return {"district": district, "year": year, "days": days}


def get_climatology(district: str, day: dt.date, days: int = 7) -> dict:
    """What the next `days` days are TYPICALLY like: same time of year in 2015-2025 (not a forecast)."""
    rows = _district_rows(district)
    day_of_year = rows["date"].dt.day_of_year.to_numpy()
    result = []
    for k in range(1, days + 1):
        target = day + dt.timedelta(days=k)
        gap = np.abs(day_of_year - target.timetuple().tm_yday)
        gap = np.minimum(gap, 365 - gap)                       # the year wraps around (Dec 30 is close to Jan 2)
        similar = rows[gap <= config.CLIMATOLOGY_WINDOW_DAYS]
        rain, humidity = similar["rainfall_mm"], similar["humidity_pct"]
        result.append({
            "date": target,
            "rain_median": round(float(rain.median()), 2),
            "rain_p10": round(float(rain.quantile(0.10)), 2), "rain_p90": round(float(rain.quantile(0.90)), 2),
            "humidity_median": round(float(humidity.median()), 2),
            "humidity_p10": round(float(humidity.quantile(0.10)), 2), "humidity_p90": round(float(humidity.quantile(0.90)), 2),
            "dry_day_share": round(float((rain < 1).mean()), 3),
        })
    return {"district": district, "note": "Typical conditions for this time of year (2015-2025). Not a forecast.",
            "days": result}