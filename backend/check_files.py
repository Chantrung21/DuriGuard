import pickle
import pandas as pd

for path in ["models/model1.pkl", "models/model2.pkl"]:
    data = pickle.load(open(path, "rb"))
    print(path, {k: (v if k != "model" else type(v).__name__) for k, v in data.items()})

df = pd.read_csv("data/durian_weather_final.csv", parse_dates=["date"])
print(df.shape, df["date"].min(), df["date"].max())
print(sorted(df["district"].unique()))
print(df.columns.tolist())