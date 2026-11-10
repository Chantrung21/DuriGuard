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