"""Answers that need both the data and the models: the Home overview and the About page numbers."""
import datetime as dt
from functools import lru_cache

import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, mean_absolute_error, mean_squared_error, r2_score

import config
import data_service
import model_service
import nasa_service

LEVELS = ["Low", "Medium", "High"]
TEST_START = "2024-01-01"          # same split as training: the models never saw 2024-2025
SEED = 42


def _overview_for(day: dt.date, seen: dict) -> dict:
    districts, sources = [], set()
    for place in config.DISTRICTS:
        info = data_service.get_features(place["name"], day)
        prediction = model_service.predict_all(info["features"], seen)
        rain = data_service.get_recent_rain(place["name"], day, 14)
        sources.add(info["source"])
        districts.append({
            "name": place["name"], "state": place["state"], "risk": prediction["risk"]["label"],
            "dry_days": info["features"]["consecutive_dry_days"],
            "rain_14d_total": round(sum(r["rainfall_mm"] or 0 for r in rain), 1), "recent_rain": rain,
        })
    return {"date": day, "source": "nasa" if "nasa" in sources else "csv", "districts": districts, "warnings": []}


def get_overview(seen: dict, day: dt.date | None = None) -> dict:
    """Risk and dry days of the 6 districts. Default date = newest available; falls back to the CSV if NASA is down."""
    if day is not None:
        return _overview_for(day, seen)
    try:
        return _overview_for(data_service.date_max_live(), seen)
    except nasa_service.DataUnavailable:
        result = _overview_for(data_service.date_max(), seen)
        result["warnings"].append("Live NASA data is not available, showing the latest offline data.")
        return result


def _grouped_importance(model, X: pd.DataFrame, y, groups: dict, repeats: int = 10) -> list[dict]:
    """Drop in macro F1 when a group of columns is shuffled (same method as the training report)."""
    rng = np.random.RandomState(SEED)
    macro_f1 = lambda a, b: f1_score(a, b, labels=LEVELS, average="macro")
    base = macro_f1(y, model.predict(X))
    items = []
    for name, columns in groups.items():
        drops = []
        for _ in range(repeats):
            shuffled = X.copy()
            shuffled[columns] = X[columns].values[rng.permutation(len(X))]
            drops.append(base - macro_f1(y, model.predict(shuffled)))
        items.append({"name": name, "value": round(float(np.mean(drops)), 4)})
    return sorted(items, key=lambda i: i["value"], reverse=True)


def _rmse_importance(model, X: pd.DataFrame, y, clip_min: float, repeats: int = 10) -> list[dict]:
    """Rise in RMSE when one column is shuffled."""
    rng = np.random.RandomState(SEED)
    rmse = lambda p: float(np.sqrt(mean_squared_error(y, np.clip(p, clip_min, None))))
    base = rmse(model.predict(X))
    items = []
    for column in X.columns:
        rises = []
        for _ in range(repeats):
            shuffled = X.copy()
            shuffled[column] = X[column].values[rng.permutation(len(X))]
            rises.append(rmse(model.predict(shuffled)) - base)
        items.append({"name": config.PARAMETERS[column]["label"], "value": round(float(np.mean(rises)), 4)})
    return sorted(items, key=lambda i: i["value"], reverse=True)


@lru_cache
def get_model_info() -> dict:
    """Test-set results of both models (2024-2025). Computed once, then reused."""
    df = data_service.get_dataframe()
    test = df[df["date"] >= pd.Timestamp(TEST_START)]
    m1, m2 = model_service.get_model1(), model_service.get_model2()

    # Model 1: disease risk
    X1, y1 = test[m1["features"]], test["disease_risk_label"].astype(str)
    predicted = m1["model"].predict(X1)
    groups = {"Rainfall (today and 7-day total)": ["rainfall_mm", "rain_7day_sum"],
              "Humidity (7-day average)": ["humidity_7day_avg"], "Wind speed": ["wind_speed_ms"]}
    model1 = {
        "name": m1["name"], "labels": LEVELS, "test_rows": int(len(test)),
        "confusion": confusion_matrix(y1, predicted, labels=LEVELS).tolist(),
        "accuracy": round(float(accuracy_score(y1, predicted)), 4),
        "macro_f1": round(float(f1_score(y1, predicted, labels=LEVELS, average="macro")), 4),
        "importance": _grouped_importance(m1["model"], X1, y1, groups),
    }

    # Model 2: dry days at day +7
    X2, y2 = test[m2["features"]], test["dry_spell_target_7d"]
    clip_min = m2.get("clip_min", 0.0)
    guess = np.clip(m2["model"].predict(X2), clip_min, None)
    model2 = {
        "name": m2["name"], "test_rows": int(len(test)),
        "rmse": round(float(np.sqrt(mean_squared_error(y2, guess))), 4),
        "mae": round(float(mean_absolute_error(y2, guess)), 4),
        "r2": round(float(r2_score(y2, guess)), 4),
        "importance": _rmse_importance(m2["model"], X2, y2, clip_min),
    }
    return {"model1": model1, "model2": model2}