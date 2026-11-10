"""Reads the CSV once and answers questions about it."""
import datetime as dt

import pandas as pd

import config


class DataNotFound(Exception):
    """Raised when a district or date has no data (the API turns it into HTTP 404)."""


_df = None  # the whole dataset, loaded once


def load_data():
    """Read the CSV into memory. Called once when the server starts."""
    global _df
    _df = pd.read_csv(config.CSV_PATH, parse_dates=["date"])
    _df = _df.sort_values(["district", "date"]).reset_index(drop=True)


def get_dataframe():
    return _df


def date_max() -> dt.date:
    return _df["date"].max().date()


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
        "date_min": dt.date.fromisoformat(config.DATE_MIN),
        "date_max": date_max(),
        "parameters": parameters,
        "thresholds": {k: {"p25": float(v[0]), "p75": float(v[1])} for k, v in thresholds.items()},
    }


def get_features(district: str, day: dt.date) -> dict:
    """The 6 values of one district on one date, taken from the CSV."""
    known = [d["name"] for d in config.DISTRICTS]
    if district not in known:
        raise DataNotFound(f"Unknown district '{district}'. Choose one of: {', '.join(known)}.")
    first, last = dt.date.fromisoformat(config.DATE_MIN), date_max()
    if not (first <= day <= last):
        raise DataNotFound(f"No data for {day:%d/%m/%Y}. Available dates: {first:%d/%m/%Y} to {last:%d/%m/%Y}.")
    rows = _df[(_df["district"] == district) & (_df["date"] == pd.Timestamp(day))]
    if rows.empty:
        raise DataNotFound(f"No data for {district} on {day:%d/%m/%Y}.")
    row = rows.iloc[0]
    values = {key: round(float(row[key]), 2) for key in config.FEATURE_KEYS}   # round away float noise
    values["consecutive_dry_days"] = int(row["consecutive_dry_days"])
    return {"district": district, "date": day, "source": "csv", "features": values, "warnings": []}


MAX_DAILY_POINTS = 731   # longer ranges are averaged by week so charts stay light


def _district_rows(district: str) -> pd.DataFrame:
    known = [x["name"] for x in config.DISTRICTS]
    if district not in known:
        raise DataNotFound(f"Unknown district '{district}'. Choose one of: {', '.join(known)}.")
    return _df[_df["district"] == district]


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