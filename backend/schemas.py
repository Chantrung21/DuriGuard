"""Shapes of the data the API receives and sends (the contract with the frontend)."""
import datetime as dt
from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator


class Features(BaseModel):
    """The 6 weather values. Limits here must match config.PARAMETERS (hard limits)."""
    rainfall_mm: float = Field(ge=0, le=500)
    rain_7day_sum: float = Field(ge=0, le=1000)
    humidity_7day_avg: float = Field(ge=0, le=100)
    wind_speed_ms: float = Field(ge=0, le=30)
    temp_7day_avg: float = Field(ge=0, le=45)
    consecutive_dry_days: int = Field(ge=0, le=60)

    def rule_errors(self) -> list[str]:
        """Rules that compare fields with each other. The route turns these into HTTP 400."""
        errors = []
        if self.rain_7day_sum < self.rainfall_mm:
            errors.append(f"7-day rain cannot be smaller than today's rain ({self.rainfall_mm} mm).")
        if self.rainfall_mm >= 1 and self.consecutive_dry_days != 0:
            errors.append("Dry days in a row must be 0 when today's rain is 1 mm or more (rain of 1 mm or more ends a dry spell).")
        return errors


class PredictRequest(BaseModel):
    mode: Literal["basic", "advanced"]
    district: Optional[str] = None
    date: Optional[dt.date] = None
    features: Optional[Features] = None
    save: bool = False

    @model_validator(mode="after")
    def check_inputs(self):
        if self.mode == "basic" and (not self.district or self.date is None):
            raise ValueError("Basic mode needs a district and a date.")
        if self.mode == "advanced" and self.features is None:
            raise ValueError("Advanced mode needs the 6 weather values.")
        return self


# ---------- responses ----------
class DistrictInfo(BaseModel):
    name: str
    state: str
    lat: float
    lon: float


class ParameterInfo(BaseModel):
    label: str
    unit: str
    step: float
    hard: list[float]       # rejected outside this range
    seen: list[float]       # range seen in the training data (warn outside it)
    typical: float          # value used by "Reset to typical values"


class Threshold(BaseModel):
    p25: float
    p75: float


class MetaResponse(BaseModel):
    districts: list[DistrictInfo]
    date_min: dt.date
    date_max: dt.date          # last date in the CSV
    date_max_live: dt.date     # last date a user can pick (later than date_max when NASA live data is on)
    parameters: dict[str, ParameterInfo]
    thresholds: dict[str, Threshold]


class FeaturesResponse(BaseModel):
    district: str
    date: dt.date
    source: str             # "csv" (later maybe "nasa")
    features: Features
    warnings: list[str] = []


class FactorItem(BaseModel):
    key: str
    label: str
    value: float
    unit: str
    p25: float
    p75: float
    zone: Literal["Low", "Medium", "High"]


class RiskInfo(BaseModel):
    label: Literal["Low", "Medium", "High"]
    high_factor_count: int
    closeness: str
    explanation: str
    advice: list[str]


class DryInfo(BaseModel):
    current_days: int
    if_no_rain_days: int
    model_estimate_day7: float
    reliability: str


class PredictResponse(BaseModel):
    id: Optional[int] = None
    mode: str
    district: Optional[str] = None
    date: Optional[dt.date] = None
    source: str
    features: Features
    risk: RiskInfo
    factors: list[FactorItem]
    dry: DryInfo
    warnings: list[str] = []


class HistoryItem(BaseModel):
    id: int
    time: str               # ISO timestamp, e.g. 2025-12-25T10:42:00
    mode: str
    district: Optional[str] = None
    date: Optional[dt.date] = None
    risk: str
    dry_estimate: float
    features: Features      # lets the frontend reload the values into the form


class WeatherPoint(BaseModel):
    date: dt.date
    rainfall_mm: float
    humidity_pct: float
    temp_avg_c: float
    rain_7day_sum: float
    consecutive_dry_days: float
    risk: str


class WeatherResponse(BaseModel):
    district: str
    resolution: str          # "daily" or "weekly" (long ranges are switched to weekly automatically)
    points: list[WeatherPoint]


class CalendarDay(BaseModel):
    date: dt.date
    risk: str


class CalendarResponse(BaseModel):
    district: str
    year: int
    days: list[CalendarDay]


class ClimatologyDay(BaseModel):
    date: dt.date
    rain_median: float
    rain_p10: float
    rain_p90: float
    humidity_median: float
    humidity_p10: float
    humidity_p90: float
    dry_day_share: float     # share of past years with a dry day (rain below 1 mm), 0 to 1


class ClimatologyResponse(BaseModel):
    district: str
    note: str
    days: list[ClimatologyDay]


class RainPoint(BaseModel):
    date: dt.date
    rainfall_mm: Optional[float] = None


class OverviewDistrict(BaseModel):
    name: str
    state: str
    risk: Literal["Low", "Medium", "High"]
    dry_days: int
    rain_14d_total: float
    recent_rain: list[RainPoint]


class OverviewResponse(BaseModel):
    date: dt.date
    source: str              # "csv" or "nasa"
    districts: list[OverviewDistrict]
    warnings: list[str] = []


class ImportanceItem(BaseModel):
    name: str
    value: float


class Model1Info(BaseModel):
    name: str
    labels: list[str]
    confusion: list[list[int]]   # rows = actual, columns = predicted, order Low, Medium, High
    accuracy: float
    macro_f1: float
    test_rows: int
    importance: list[ImportanceItem]


class Model2Info(BaseModel):
    name: str
    rmse: float
    mae: float
    r2: float
    test_rows: int
    importance: list[ImportanceItem]


class ModelInfoResponse(BaseModel):
    model1: Model1Info
    model2: Model2Info


class ScenarioRequest(BaseModel):
    rainfall_mm: float = Field(ge=0, le=500)
    wind_speed_ms: float = Field(ge=0, le=30)


class ScenarioCell(BaseModel):
    rain_7day_sum: float
    humidity_7day_avg: float
    risk: Literal["Low", "Medium", "High"]
    possible: bool


class ScenarioResponse(BaseModel):
    x: list[float]
    y: list[float]
    rainfall_mm: float
    wind_speed_ms: float
    note: Optional[str] = None
    cells: list[ScenarioCell]