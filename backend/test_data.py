import datetime as dt
import data_service, schemas

data_service.load_data()
thresholds = {"rain_7day_sum": [24.64, 67.10], "humidity_7day_avg": [83.77, 88.30], "wind_speed_ms": [0.58, 1.29]}

print(schemas.MetaResponse(**data_service.get_meta(thresholds)).date_max)
print(schemas.FeaturesResponse(**data_service.get_features("Bentong", dt.date(2025, 10, 30))).features)