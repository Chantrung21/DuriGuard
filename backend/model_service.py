"""Loads the two trained models and turns 6 weather values into a full prediction."""
import pickle

import pandas as pd

import config

_m1 = None   # dict saved by training: model, name, features, classes, thresholds_p25_p75
_m2 = None   # dict saved by training: model, name, features, clip_min

FACTOR_KEYS = ["rain_7day_sum", "humidity_7day_avg", "wind_speed_ms"]   # the 3 factors the risk rule uses
SHORT_NAMES = {"rain_7day_sum": "7-day rain", "humidity_7day_avg": "7-day humidity", "wind_speed_ms": "wind speed"}

ADVICE = {
    "Low": ["Keep up your regular orchard checks", "Make sure drainage channels stay clear"],
    "Medium": ["Check drainage in low-lying plots", "Inspect trees weekly during wet weather"],
    "High": ["Check drainage and clear standing water around trees",
             "Inspect roots and trunks for signs of disease, and ask your local extension officer if you see any"],
}


def load_models():
    """Open both pickle files once, when the server starts."""
    global _m1, _m2
    with open(config.MODEL1_PATH, "rb") as f:
        _m1 = pickle.load(f)
    with open(config.MODEL2_PATH, "rb") as f:
        _m2 = pickle.load(f)


def get_thresholds() -> dict:
    """p25 and p75 of the 3 factors, stored inside model1.pkl (computed on 2015-2023 only)."""
    return _m1["thresholds_p25_p75"]


def zone_of(value: float, p25: float, p75: float) -> str:
    """Low below p25, High from p75 upwards, Medium in between (same rule used to label the data)."""
    if value < p25:
        return "Low"
    if value >= p75:
        return "High"
    return "Medium"


def build_factors(features: dict) -> list[dict]:
    """The 3 factors with their zone, used by the threshold chart."""
    factors = []
    for key in FACTOR_KEYS:
        p25, p75 = get_thresholds()[key]
        info = config.PARAMETERS[key]
        factors.append({"key": key, "label": info["label"], "value": features[key], "unit": info["unit"],
                        "p25": float(p25), "p75": float(p75), "zone": zone_of(features[key], p25, p75)})
    return factors


def closeness_text(label: str, high_count: int, rain_today: float) -> str:
    """One line that tells the user how near they are to the next level (no percentages)."""
    if label == "High":
        return "All 3 factors are in the high zone" if high_count == 3 else f"{high_count} of 3 factors are in the high zone"
    if label == "Medium":
        need = max(2 - high_count, 1)
        return f"Borderline: {need} more high factor{'s' if need > 1 else ''} would make this High"
    if rain_today == 0:
        return "No rain today, so the risk is always Low"
    return "Comfortably low: conditions are below the levels that favor disease"


def explanation_text(label: str, factors: list[dict], rain_today: float) -> str:
    high_names = [SHORT_NAMES[f["key"]] for f in factors if f["zone"] == "High"]
    if label == "High":
        return f"{_join(high_names).capitalize()} are in the high range, so conditions strongly favor root rot."
    if label == "Medium":
        if high_names:
            return (f"{_join(high_names).capitalize()} is in the high range and the rest are not low, "
                    "so conditions are moderately favorable for root rot.")
        return "Rain and humidity over the past week are in the middle range, so conditions are moderately favorable for root rot."
    if rain_today == 0:
        return "There is no rain today and the disease needs free water to spread, so the risk is Low."
    return "Rain and humidity are low enough that root rot is unlikely to spread right now."


def _join(names: list[str]) -> str:
    return " and ".join(names) if len(names) <= 2 else ", ".join(names[:-1]) + " and " + names[-1]


def soft_warnings(features: dict, seen: dict | None) -> list[str]:
    """Warn (not reject) when a value is outside the range the models were trained on."""
    warnings = []
    for key, (low, high) in (seen or {}).items():
        value = features[key]
        if value < low or value > high:
            info = config.PARAMETERS[key]
            warnings.append(f"{info['label']} ({value} {info['unit']}) is outside the range the model was trained on "
                            f"({low:g} to {high:g}). Results may be less reliable.")
    return warnings


def predict_all(features: dict, seen: dict | None = None) -> dict:
    """Run both models. `features` holds the 6 values. Returns risk, factors, dry and warnings."""
    # Model 1 (disease risk): columns must be in the order stored in the pickle
    x1 = pd.DataFrame([features])[_m1["features"]]
    label = str(_m1["model"].predict(x1)[0])

    factors = build_factors(features)
    high_count = sum(1 for f in factors if f["zone"] == "High")

    # Model 2 (dry days at day +7): Ridge can return negatives, so clip at the stored minimum
    x2 = pd.DataFrame([features])[_m2["features"]]
    estimate = max(float(_m2["model"].predict(x2)[0]), _m2.get("clip_min", 0.0))
    current = int(features["consecutive_dry_days"])

    return {
        "risk": {"label": label, "high_factor_count": high_count,
                 "closeness": closeness_text(label, high_count, features["rainfall_mm"]),
                 "explanation": explanation_text(label, factors, features["rainfall_mm"]), "advice": ADVICE[label]},
        "factors": factors,
        "dry": {"current_days": current, "if_no_rain_days": current + 7,
                "model_estimate_day7": round(estimate, 1), "reliability": "low"},
        "warnings": soft_warnings(features, seen),
    }


def get_model1() -> dict:
    return _m1


def get_model2() -> dict:
    return _m2


def scenario_grid(rainfall_mm: float, wind_speed_ms: float) -> dict:
    """Predicted risk for many (7-day rain, 7-day humidity) pairs, with today's rain and wind kept fixed."""
    r0, r1, r_step = config.SCENARIO_RAIN
    h0, h1, h_step = config.SCENARIO_HUMIDITY
    xs = list(range(r0, r1 + 1, r_step))
    ys = list(range(h0, h1 + 1, h_step))
    pairs = [(x, y) for y in ys for x in xs]

    table = pd.DataFrame({
        "rain_7day_sum": [x for x, _ in pairs], "humidity_7day_avg": [y for _, y in pairs],
        "wind_speed_ms": wind_speed_ms, "rainfall_mm": rainfall_mm,
    })[_m1["features"]]
    labels = _m1["model"].predict(table)                      # all cells in one batch

    cells = [{"rain_7day_sum": float(x), "humidity_7day_avg": float(y), "risk": str(label),
              "possible": x >= rainfall_mm}                    # 7-day rain can never be below today's rain
             for (x, y), label in zip(pairs, labels)]
    note = "No rain today, so the risk is always Low." if rainfall_mm == 0 else None
    return {"x": [float(v) for v in xs], "y": [float(v) for v in ys], "rainfall_mm": rainfall_mm,
            "wind_speed_ms": wind_speed_ms, "note": note, "cells": cells}


def rule_labels(df: pd.DataFrame) -> pd.Series:
    """Risk label of every row from the fixed rule, with the p25/p75 thresholds stored in model1.pkl.
    This is the rule the model was trained on, so the labels and the model always agree."""
    th = get_thresholds()
    (r25, r75), (h25, h75), (_, w75) = th["rain_7day_sum"], th["humidity_7day_avg"], th["wind_speed_ms"]
    rain_high, hum_high, wind_high = df["rain_7day_sum"] >= r75, df["humidity_7day_avg"] >= h75, df["wind_speed_ms"] >= w75
    high_count = rain_high.astype(int) + hum_high.astype(int) + wind_high.astype(int)
    rain_mid = (df["rain_7day_sum"] >= r25) & (df["rain_7day_sum"] < r75)
    hum_mid = (df["humidity_7day_avg"] >= h25) & (df["humidity_7day_avg"] < h75)

    labels = pd.Series("Low", index=df.index)
    labels[(high_count == 1) & (rain_high | hum_high)] = "Medium"
    labels[rain_mid & hum_mid] = "Medium"
    labels[high_count >= 2] = "High"
    labels[(df["rainfall_mm"] == 0) | (df["temp_avg_c"] < 10) | (df["temp_avg_c"] > 35)] = "Low"   # no free water / wrong temperature
    return labels