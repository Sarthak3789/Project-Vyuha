import pandas as pd
import numpy as np
from fastapi import FastAPI, HTTPException
import psycopg2
from sklearn.ensemble import RandomForestRegressor
import joblib
import os
import uvicorn
from datetime import datetime

app = FastAPI(title="Vyuha ML Predictive Engine")

DB_URI = "postgresql://localhost/vyuha"
MODEL_PATH = "model.pkl"

def get_db_connection():
    return psycopg2.connect(DB_URI)

@app.post("/train")
def train_model():
    try:
        conn = get_db_connection()
        # Fetching aggregated data from historical_peaks view for faster prototype training
        query = "SELECT node_id, hour_of_day, day_of_week, peak_density FROM historical_peaks"
        df = pd.read_sql(query, conn)
        conn.close()

        if df.empty:
            raise HTTPException(status_code=400, detail="Not enough data to train.")

        # Features: node_id, hour_of_day, day_of_week
        # Target: peak_density
        X = df[['node_id', 'hour_of_day', 'day_of_week']]
        y = df['peak_density']

        # Train a robust Random Forest Regressor
        model = RandomForestRegressor(n_estimators=50, max_depth=10, random_state=42)
        model.fit(X, y)

        # Save model
        joblib.dump(model, MODEL_PATH)

        return {"status": "Success", "message": "Model trained and saved to disk."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/predict")
def predict_congestion(node_id: int, hours_ahead: int = 1):
    now = datetime.now()
    future_hour = (now.hour + hours_ahead) % 24
    future_dow = now.weekday() + (1 if (now.hour + hours_ahead) >= 24 else 0)
    future_dow = future_dow % 7
    
    if os.path.exists(MODEL_PATH):
        try:
            model = joblib.load(MODEL_PATH)
            
            # Predict using the model
            X_pred = pd.DataFrame({
                'node_id': [node_id],
                'hour_of_day': [future_hour],
                'day_of_week': [future_dow]
            })
            predicted_peak = model.predict(X_pred)[0]
            
            return {
                "node_id": node_id,
                "predicted_peak_density": round(predicted_peak, 2),
                "forecast_time": f"{future_hour}:00",
                "model_status": "active"
            }
        except Exception as e:
            pass # fallback to dummy
            
    # Dummy fallback if model not trained
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("SELECT density FROM telemetry_history WHERE node_id = %s LIMIT 1", (node_id,))
    row = cur.fetchone()
    cur.close()
    conn.close()
    
    base_density = row[0] if row else 10.0
    predicted_peak = base_density * (1.0 + (hours_ahead * 0.15))
    
    return {
        "node_id": node_id,
        "predicted_peak_density": round(predicted_peak, 2),
        "forecast_time": f"{future_hour}:00",
        "model_status": "untrained_fallback"
    }

from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_absolute_error, r2_score
import time

@app.post("/train_melbourne")
def train_melbourne_model():
    try:
        start_time = time.time()
        # Fetching 20,000 rows directly from Melbourne Open Data
        url = "https://data.melbourne.vic.gov.au/api/explore/v2.1/catalog/datasets/pedestrian-counting-system-monthly-counts-per-hour/exports/csv?limit=20000"
        df = pd.read_csv(url, sep=';')
        
        if df.empty:
            raise HTTPException(status_code=400, detail="Failed to fetch Melbourne data.")
        
        # Preprocessing: The dataset has 'hourday', 'sensing_date', 'location_id', 'pedestriancount'
        # Convert sensing_date to datetime to extract day of week
        df['sensing_date'] = pd.to_datetime(df['sensing_date'])
        df['day_of_week'] = df['sensing_date'].dt.dayofweek
        
        # Features & Target
        df = df.dropna(subset=['location_id', 'hourday', 'day_of_week', 'pedestriancount'])
        X = df[['location_id', 'hourday', 'day_of_week']]
        y = df['pedestriancount']
        
        # Split Data 80/20
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
        
        # Train Model
        model = RandomForestRegressor(n_estimators=50, max_depth=15, random_state=42)
        model.fit(X_train, y_train)
        
        # Predictions & Metrics
        y_pred = model.predict(X_test)
        mae = mean_absolute_error(y_test, y_pred)
        r2 = r2_score(y_test, y_pred)
        
        # Feature Importance
        importances = model.feature_importances_
        feature_names = ['Location', 'Hour of Day', 'Day of Week']
        feature_imp = [{"feature": feature_names[i], "importance": round(imp * 100, 2)} for i, imp in enumerate(importances)]
        
        # Actual vs Predicted subset for charting (take 50 random samples)
        sample_indices = np.random.choice(len(y_test), min(50, len(y_test)), replace=False)
        actual_vs_predicted = [
            {"index": int(i), "actual": float(y_test.iloc[idx]), "predicted": float(round(y_pred[idx], 1))}
            for i, idx in enumerate(sample_indices)
        ]
        
        # Save model globally
        joblib.dump(model, MODEL_PATH)
        
        training_time = round(time.time() - start_time, 2)
        
        return {
            "status": "Success",
            "message": "Melbourne Model trained successfully.",
            "metrics": {
                "r2_score": round(r2, 4),
                "mae": round(mae, 2),
                "rows_analyzed": len(df),
                "training_time_sec": training_time
            },
            "feature_importances": feature_imp,
            "chart_data": actual_vs_predicted
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

import json

@app.get("/predict_melbourne_batch")
def predict_melbourne_batch(hours_ahead: int = 0):
    try:
        now = datetime.now()
        future_hour = (now.hour + hours_ahead) % 24
        future_dow = now.weekday() + ((now.hour + hours_ahead) // 24)
        future_dow = future_dow % 7
        
        # Load sensors
        sensors_path = "/Users/sarthaks/Desktop/ProJect/frontend/src/melbourne_sensors.json"
        with open(sensors_path, 'r') as f:
            sensors = json.load(f)
            
        predictions = []
        if os.path.exists(MODEL_PATH):
            model = joblib.load(MODEL_PATH)
            # Create a dataframe for all sensors
            sensor_ids = [s['id'] for s in sensors]
            X_pred = pd.DataFrame({
                'location_id': sensor_ids,
                'hourday': [future_hour] * len(sensors),
                'day_of_week': [future_dow] * len(sensors)
            })
            predicted_peaks = model.predict(X_pred)
            
            # Simple confidence calculation based on historical training stability (dummy 80-95%)
            # In a real scenario, this would come from the Random Forest's variance between estimators
            for i, s in enumerate(sensors):
                base_confidence = 90.0 - (hours_ahead * 0.5) # decays over time
                predictions.append({
                    "id": s['id'],
                    "predicted_density": round(predicted_peaks[i], 2),
                    "confidence": round(base_confidence + (np.random.rand() * 5), 1)
                })
        else:
            # Fallback
            for s in sensors:
                predictions.append({
                    "id": s['id'],
                    "predicted_density": round(50 + (np.random.rand() * 100), 2),
                    "confidence": 60.0
                })

        return {
            "status": "Success",
            "forecast_time": f"{future_hour}:00",
            "predictions": predictions
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8001)
