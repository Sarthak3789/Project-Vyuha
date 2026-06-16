<h1 align="center">
  <br>
  Project Vyuha
  <br>
</h1>

<h4 align="center">A Next-Gen Smart City Platform for Live Crowd Telemetry, Stampede Prediction, and AI-Driven Emergency Routing.</h4>

<p align="center">
  <a href="#overview">Overview</a> •
  <a href="#features">Features</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#technologies">Technologies</a> •
  <a href="#installation">Installation</a>
</p>

---

## Overview

**Project Vyuha** is a massive, full-stack Smart City platform designed to handle real-time crowd telemetry, predict stampedes, and orchestrate dynamic emergency routing in high-density urban topologies. It features a multi-city architecture, currently supporting both the complex corridors of Varanasi, India (Live IoT Mesh) and Melbourne, Australia (24-Hour Predictive ML).

## Features

* **Multi-City Hub**: A premium, cinematic, Framer Motion-powered landing page acting as a portal between live routing (Varanasi) and predictive analytics (Melbourne).
* **Live IoT Telemetry Engine**: Mathematically simulates a massive IoT camera/sensor mesh network comprising **1,500 geographic nodes** and blasts live telemetry payloads to frontend clients via WebSockets at a rapid **1Hz pulse rate**.
* **Dynamic A* AI Routing**: Optimizes for *survival* over distance. Continuously re-weights the city's streets based on live crowd telemetry, actively steering pedestrians and emergency vehicles completely clear of "Red Zones".
* **24-Hour Predictive Machine Learning**: Built on Python/FastAPI and **scikit-learn**. Uses Random Forest Regression to predict the exact peak density of major bottlenecks up to 24 hours into the future, dynamically visualized on an interactive glassmorphism UI.
* **Massive Data Ingestion**: The high-performance C++ ingestion engine handles a dataset of over **6.5 million** historical telemetry rows seamlessly using PostgreSQL.

## Architecture

1. **The Edge Telemetry Engine (C++)**: High-throughput ingestion utilizing ZeroMQ and `pqxx` to simulate and record massive spatial density patterns.
2. **The AI Routing Gateway (Node.js/Express)**: Manages dynamic A* graph searches, 4-Quadrant graph injections for precise GPS tracking, and acts as a central proxy.
3. **The Predictive ML Pipeline (Python/FastAPI)**: Connects to PostgreSQL, trains a Random Forest model on historical data, and serves real-time batch predictions for city-wide congestion forecasting.
4. **The Glassmorphic UI (React)**: A highly interactive frontend utilizing Leaflet.js maps, reverse-geolocation alerts, and elegant Framer Motion animated statistics.

## Technologies

* **Frontend:** React, React Router Dom, Framer Motion, Leaflet.js
* **API Gateway:** Node.js, Express.js, Socket.io
* **Machine Learning:** Python, FastAPI, scikit-learn, Pandas, Joblib
* **Ingestion/Edge:** C++, ZeroMQ, WebSockets
* **Database:** PostgreSQL, PostGIS

## Installation

### Prerequisites
- Node.js & npm
- Python 3.9+
- PostgreSQL
- C++ Compiler (GCC/Clang)

### 1. Database Setup
```bash
createdb vyuha
# Setup your tables according to the schema (not included in repo)
```

### 2. Python ML Engine
```bash
cd routing_engine
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python ml_engine.py
```

### 3. Node.js Gateway
```bash
cd routing_engine
npm install
node server.js
```

### 4. React Frontend
```bash
cd frontend
npm install
npm run dev
# For production build:
# npm run build && ./deploy.sh
```

---
<p align="center"><i>Developed by Sarthak3789</i></p>
