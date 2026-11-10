"""All API endpoints. Each function checks the input, calls a service, and returns JSON."""
import datetime as dt
from functools import lru_cache
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException

import data_service
import insights_service
import model_service
import schemas

router = APIRouter()

_history: list[dict] = []   # saved predictions, kept in memory (lost when the server restarts)
_next_id = 1


@lru_cache
def _meta() -> dict:
    """Build the meta information once and reuse it."""
    return data_service.get_meta(model_service.get_thresholds())


def _seen_ranges() -> dict:
    return {key: info["seen"] for key, info in _meta()["parameters"].items()}


@router.get("/meta", response_model=schemas.MetaResponse)
def get_meta():
    """Districts, date range, limits of the 6 inputs and the p25/p75 thresholds. Called once by the frontend."""
    return _meta()


@router.get("/features", response_model=schemas.FeaturesResponse)
def get_features(district: str, date: dt.date):
    """The 6 weather values of one district on one date (Basic mode uses this)."""
    return data_service.get_features(district, date)


@router.post("/predict", response_model=schemas.PredictResponse)
def predict(request: schemas.PredictRequest):
    """Run both models. Basic: look up district and date. Advanced: use the 6 values sent."""
    global _next_id

    if request.mode == "basic":
        info = data_service.get_features(request.district, request.date)
        features, source = info["features"], info["source"]   # "csv", or "nasa" for recent dates
        district, day = request.district, request.date
        data_warnings = info["warnings"]
    else:
        errors = request.features.rule_errors()
        if errors:
            raise HTTPException(status_code=400, detail=" ".join(errors))
        features, source = request.features.model_dump(), "manual"
        district, day = None, None
        data_warnings = []

    result = model_service.predict_all(features, _seen_ranges())
    result["warnings"] = data_warnings + result["warnings"]

    saved_id = None
    if request.save:
        saved_id = _next_id
        _next_id += 1
        _history.append({
            "id": saved_id, "time": dt.datetime.now().isoformat(timespec="seconds"),
            "mode": request.mode, "district": district, "date": day,
            "risk": result["risk"]["label"], "dry_estimate": result["dry"]["model_estimate_day7"],
            "features": features,
        })

    return {"id": saved_id, "mode": request.mode, "district": district, "date": day,
            "source": source, "features": features, **result}


@router.get("/predictions", response_model=list[schemas.HistoryItem])
def list_predictions():
    """Saved predictions, newest first."""
    return list(reversed(_history))


@router.delete("/predictions/{prediction_id}")
def delete_prediction(prediction_id: int):
    """Remove one saved prediction."""
    for item in _history:
        if item["id"] == prediction_id:
            _history.remove(item)
            return {"deleted": prediction_id}
    raise HTTPException(status_code=404, detail="Prediction not found.")


@router.get("/weather", response_model=schemas.WeatherResponse)
def get_weather(district: str, start: dt.date, end: dt.date, resolution: Literal["daily", "weekly"] = "daily"):
    """Weather series for the Trends line chart. Long ranges are returned as weekly averages."""
    if end < start:
        raise HTTPException(status_code=400, detail="End date cannot be before the start date.")
    return data_service.get_weather(district, start, end, resolution)


@router.get("/risk-calendar", response_model=schemas.CalendarResponse)
def get_risk_calendar(district: str, year: int):
    """The risk label of every day of one year (calendar heatmap)."""
    return data_service.get_calendar(district, year)


@router.get("/climatology", response_model=schemas.ClimatologyResponse)
def get_climatology(district: str, date: dt.date):
    """What the 7 days after `date` are typically like (from 2015-2025). Not a forecast."""
    return data_service.get_climatology(district, date)


@router.get("/overview", response_model=schemas.OverviewResponse)
def get_overview(date: Optional[dt.date] = None):
    """Risk and dry days of the 6 districts for the Home page (default: the newest available date)."""
    return insights_service.get_overview(_seen_ranges(), date)


@router.get("/model-info", response_model=schemas.ModelInfoResponse)
def get_model_info():
    """Test-set results of both models, for the About page."""
    return insights_service.get_model_info()


@router.post("/scenario-grid", response_model=schemas.ScenarioResponse)
def scenario_grid(request: schemas.ScenarioRequest):
    """Predicted risk over a grid of 7-day rain and 7-day humidity (Advanced mode heatmap)."""
    return model_service.scenario_grid(request.rainfall_mm, request.wind_speed_ms)