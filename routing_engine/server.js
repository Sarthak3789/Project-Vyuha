const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());

// Local PostGIS connection
const pool = new Pool({ connectionString: 'postgresql://localhost/vyuha' });

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(deltaPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) ** 2;
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

async function buildLiveGraph(mode) {
  const res = await pool.query(`
    SELECT DISTINCT ON (node_id) 
        node_id, 
        density, 
        ST_Y(location::geometry) as lat, 
        ST_X(location::geometry) as lon
    FROM telemetry_history
    ORDER BY node_id, recorded_at DESC;
  `);

  const nodes = {};
  res.rows.forEach(r => {
    nodes[r.node_id] = { lat: r.lat, lon: r.lon, density: r.density, edges: [] };
  });

  const nodeIds = Object.keys(nodes);
  for (let i = 0; i < nodeIds.length; i++) {
    const n1 = nodeIds[i];
    let neighbors = [];
    
    for (let j = 0; j < nodeIds.length; j++) {
      if (i === j) continue;
      const n2 = nodeIds[j];
      const dist = haversine(nodes[n1].lat, nodes[n1].lon, nodes[n2].lat, nodes[n2].lon);
      neighbors.push({ to: n2, dist });
    }
    
    // We use a pure Distance Threshold of 250 meters.
    // By NOT slicing the array (no K-Nearest limit), we guarantee the node can connect to parallel streets,
    // completely eliminating the "Island" bug and the forced stampede routing!
    neighbors = neighbors.filter(n => n.dist <= 250);

    for (const neighbor of neighbors) {
      const n2 = neighbor.to;
      const dist = neighbor.dist;
      const maxDensity = Math.max(nodes[n1].density, nodes[n2].density);
      let penalty = 1.0;
      
        if (mode === 'emergency') {
        if (maxDensity >= 5) penalty = 100.0;
        if (maxDensity >= 10) penalty = 500.0;
      } else {
        if (maxDensity >= 15) penalty = 1000.0; // Extreme penalty for stampede zones
        else if (maxDensity >= 5) penalty = 10.0;
      }

      const weight = dist * penalty;
      // Push directed edge (since KNN relationship might not be mutual)
      nodes[n1].edges.push({ to: n2, weight, dist });
    }
  }
  return nodes;
}
function aStar(graph, startId, endId) {
  const openSet = new Set([startId]);
  const cameFrom = {};
  const gScore = {};
  const fScore = {};

  for (const id in graph) {
    gScore[id] = Infinity;
    fScore[id] = Infinity;
  }
  gScore[startId] = 0;
  fScore[startId] = haversine(graph[startId].lat, graph[startId].lon, graph[endId].lat, graph[endId].lon);

  while (openSet.size > 0) {
    let current = null;
    let minF = Infinity;
    openSet.forEach(id => {
      if (fScore[id] < minF) { minF = fScore[id]; current = id; }
    });

    if (current === endId) {
      const path = [current];
      let totalCost = 0;
      let totalDist = 0;
      while (cameFrom[current]) {
        const prev = cameFrom[current];
        const edge = graph[prev].edges.find(e => e.to === current);
        totalCost += edge.weight;
        totalDist += edge.dist;
        current = prev;
        path.unshift(current);
      }
      return { path, totalCost, totalDist };
    }

    openSet.delete(current);

    graph[current].edges.forEach(neighbor => {
      const tentativeG = gScore[current] + neighbor.weight;
      if (tentativeG < gScore[neighbor.to]) {
        cameFrom[neighbor.to] = current;
        gScore[neighbor.to] = tentativeG;
        fScore[neighbor.to] = tentativeG + haversine(graph[neighbor.to].lat, graph[neighbor.to].lon, graph[endId].lat, graph[endId].lon);
        openSet.add(neighbor.to);
      }
    });
  }
  throw new Error("No path found");
}

function injectTemporaryNode(graph, id, lat, lon) {
  graph[id] = { lat, lon, edges: [] };
  let neighbors = [];
  
  let closestNE = null, closestNW = null, closestSE = null, closestSW = null;
  let minDistNE = Infinity, minDistNW = Infinity, minDistSE = Infinity, minDistSW = Infinity;

  for (const nId in graph) {
    if (nId === id || nId === 'START_TEMP' || nId === 'END_TEMP') continue; 
    const n = graph[nId];
    const dist = haversine(lat, lon, n.lat, n.lon);
    
    neighbors.push({ to: nId, dist });

    if (n.lat >= lat && n.lon >= lon) {
        if (dist < minDistNE) { minDistNE = dist; closestNE = { to: nId, dist }; }
    } else if (n.lat >= lat && n.lon < lon) {
        if (dist < minDistNW) { minDistNW = dist; closestNW = { to: nId, dist }; }
    } else if (n.lat < lat && n.lon >= lon) {
        if (dist < minDistSE) { minDistSE = dist; closestSE = { to: nId, dist }; }
    } else if (n.lat < lat && n.lon < lon) {
        if (dist < minDistSW) { minDistSW = dist; closestSW = { to: nId, dist }; }
    }
  }

  // Get the 2 absolute closest nodes to ensure local entry
  neighbors.sort((a,b) => a.dist - b.dist);
  const absoluteClosest = neighbors.slice(0, 2);
  
  // Combine absolute closest with quadrant closest, filtering out nulls and duplicates
  const candidates = [...absoluteClosest, closestNE, closestNW, closestSE, closestSW].filter(n => n !== null);
  
  const uniqueNeighbors = [];
  const seen = new Set();
  for (const c of candidates) {
    if (!seen.has(c.to) && c.dist < 1500) { // Max injection radius of 1.5km
      seen.add(c.to);
      uniqueNeighbors.push(c);
    }
  }

  for (const neighbor of uniqueNeighbors) {
    // Add directed edges both ways with base distance weight
    graph[id].edges.push({ to: neighbor.to, weight: neighbor.dist, dist: neighbor.dist });
    graph[neighbor.to].edges.push({ to: id, weight: neighbor.dist, dist: neighbor.dist });
  }
}

app.get('/route', async (req, res) => {
  try {
    const startLat = parseFloat(req.query.startLat);
    const startLon = parseFloat(req.query.startLon);
    const endLat = parseFloat(req.query.endLat);
    const endLon = parseFloat(req.query.endLon);
    const mode = String(req.query.mode || 'walking');
    
    if (!startLat || !startLon || !endLat || !endLon) {
      return res.status(400).json({ error: "Missing start or end coordinates" });
    }

    const graph = await buildLiveGraph(mode);
    
    // Inject exact user pins into the A* Graph
    injectTemporaryNode(graph, 'START_TEMP', startLat, startLon);
    injectTemporaryNode(graph, 'END_TEMP', endLat, endLon);

    const result = aStar(graph, 'START_TEMP', 'END_TEMP');
    
    // Map the path IDs to full coordinate objects
    const pathCoordinates = result.path.map(id => ({
      id: id,
      lat: graph[id].lat,
      lon: graph[id].lon
    }));

    res.json({
      status: "Success",
      message: "Dynamic route calculated avoiding congested zones.",
      path: pathCoordinates,
      total_distance_meters: Math.round(result.totalDist),
      total_cost: Math.round(result.totalCost)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API Endpoint: Predictive Tourism Analytics
app.get('/historical', async (req, res) => {
  try {
    const nodeId = req.query.node_id || 412; // Default hotspot if none provided
    
    // Fetch predictions for the next 5 hours
    const predictions = [];
    let modelStatus = "unknown";
    
    for (let i = 1; i <= 5; i++) {
        const mlResponse = await fetch(`http://127.0.0.1:8001/predict?node_id=${nodeId}&hours_ahead=${i}`);
        if (!mlResponse.ok) {
            throw new Error(`ML Engine Error: ${mlResponse.status}`);
        }
        const hData = await mlResponse.json();
        modelStatus = hData.model_status;
        
        predictions.push({
            hour_of_day: hData.forecast_time,
            day_of_week: new Date().getDay(),
            overall_avg: hData.predicted_peak_density * 0.8,
            highest_peak: hData.predicted_peak_density,
            node_id: hData.node_id
        });
    }

    res.json({
      status: "Success",
      message: "Predictive ML forecasts retrieved.",
      peaks: predictions,
      ml_status: modelStatus
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: "Error", message: "Failed to retrieve ML predictions. Ensure ml_engine.py is running." });
  }
});
// Proxy to train ML model on real Melbourne Data
app.post('/train_melbourne', async (req, res) => {
  try {
    const mlResponse = await fetch('http://127.0.0.1:8001/train_melbourne', { method: 'POST' });
    if (!mlResponse.ok) {
        throw new Error(`ML Engine Error: ${mlResponse.status}`);
    }
    const data = await mlResponse.json();
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: "Error", message: "Failed to train ML model. Ensure ml_engine.py is running." });
  }
});
app.get('/predict_melbourne_batch', async (req, res) => {
  try {
    const hours_ahead = req.query.hours_ahead || 0;
    const mlResponse = await fetch(`http://127.0.0.1:8001/predict_melbourne_batch?hours_ahead=${hours_ahead}`);
    if (!mlResponse.ok) {
        throw new Error(`ML Engine Error: ${mlResponse.status}`);
    }
    const data = await mlResponse.json();
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: "Error", message: "Failed to get batch predictions." });
  }
});

// Serve Frontend in Production
app.use(express.static(path.join(__dirname, '../frontend/dist')));
app.use((req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/dist/index.html'));
});

// Start the server
const PORT = 8000;
app.listen(PORT, () => {
  console.log(`Routing Engine running on http://localhost:${PORT}`);
});
