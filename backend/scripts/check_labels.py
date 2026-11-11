import pickle
import pandas as pd

df = pd.read_csv("data/durian_weather_final.csv", parse_dates=["date"])
m1 = pickle.load(open("models/model1.pkl", "rb"))
th = m1["thresholds_p25_p75"]
(r25, r75), (h25, h75), (_, w75) = th["rain_7day_sum"], th["humidity_7day_avg"], th["wind_speed_ms"]

# the rule the model was trained on (same as plan_label in model01.py)
R, H, W = df.rain_7day_sum >= r75, df.humidity_7day_avg >= h75, df.wind_speed_ms >= w75
n = R.astype(int) + H.astype(int) + W.astype(int)
mid = (df.rain_7day_sum >= r25) & (df.rain_7day_sum < r75) & (df.humidity_7day_avg >= h25) & (df.humidity_7day_avg < h75)
rule = pd.Series("Low", index=df.index)
rule[(n == 1) & (R | H)] = "Medium"
rule[mid] = "Medium"
rule[n >= 2] = "High"
rule[(df.rainfall_mm == 0) | (df.temp_avg_c < 10) | (df.temp_avg_c > 35)] = "Low"

test = df[df.date >= "2024-01-01"]
pred = pd.Series(m1["model"].predict(test[m1["features"]]), index=test.index)

print("CSV label  == rule  (all rows):  ", round((rule == df.disease_risk_label).mean(), 4))
print("model      == rule  (2024-2025):", round((pred == rule[test.index]).mean(), 4))
print("model      == CSV   (2024-2025):", round((pred == test.disease_risk_label).mean(), 4), "<- this is /model-info accuracy")
print(pd.crosstab(rule, df.disease_risk_label, rownames=["rule"], colnames=["CSV label"]))