import data_service, model_service

data_service.load_data()
model_service.load_models()

meta = data_service.get_meta(model_service.get_thresholds())
seen = {k: v["seen"] for k, v in meta["parameters"].items()}

cases = {
    "medium": dict(rainfall_mm=0.4, rain_7day_sum=58.4, humidity_7day_avg=89.0, wind_speed_ms=1.1, temp_7day_avg=26.3, consecutive_dry_days=4),
    "high":   dict(rainfall_mm=12.5, rain_7day_sum=96.3, humidity_7day_avg=90.2, wind_speed_ms=1.6, temp_7day_avg=25.8, consecutive_dry_days=0),
    "low":    dict(rainfall_mm=3, rain_7day_sum=10, humidity_7day_avg=80, wind_speed_ms=0.3, temp_7day_avg=26, consecutive_dry_days=0),
}
for name, f in cases.items():
    r = model_service.predict_all(f, seen)
    print(name, "->", r["risk"]["label"], "|", r["risk"]["closeness"], "|", r["dry"])