#!/bin/bash
set -e

echo "==========================================="
echo "   PROJECT VYUHA - PRODUCTION DEPLOYMENT   "
echo "==========================================="

echo "1. Building Premium Frontend UI (Vite -> dist/)..."
cd /Users/sarthaks/Desktop/ProJect/frontend
npm install
npm run build
echo "Frontend built successfully."

echo "2. Stopping existing development servers..."
pkill -f "node server.js" || true
pkill -f "python ml_engine.py" || true
pkill -f "vite" || true

echo "3. Starting Python ML Engine (Port 8001)..."
cd /Users/sarthaks/Desktop/ProJect/routing_engine
source venv/bin/activate
nohup python ml_engine.py > ml_prod.log 2>&1 &
sleep 2

echo "4. Starting Node.js Production Gateway (Port 8000)..."
nohup node server.js > routing_prod.log 2>&1 &

echo "==========================================="
echo " DEPLOYMENT COMPLETE! "
echo " Access the live hub at: http://localhost:8000 "
echo "==========================================="
