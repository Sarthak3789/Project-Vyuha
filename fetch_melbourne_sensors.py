import pandas as pd
import json

url = "https://data.melbourne.vic.gov.au/api/explore/v2.1/catalog/datasets/pedestrian-counting-system-sensor-locations/exports/csv?limit=100"
df = pd.read_csv(url, sep=';')

# Keep only active ones with valid lat/lon
df = df.dropna(subset=['latitude', 'longitude', 'location_id'])
df = df[df['status'] == 'A']

sensors = []
for _, row in df.head(80).iterrows():
    sensors.append({
        "id": int(row['location_id']),
        "name": row['sensor_description'],
        "lat": float(row['latitude']),
        "lon": float(row['longitude'])
    })

with open('frontend/src/melbourne_sensors.json', 'w') as f:
    json.dump(sensors, f, indent=2)

print(f"Extracted {len(sensors)} sensors.")
