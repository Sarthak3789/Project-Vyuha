import React, { useEffect, useState, useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, Tooltip } from 'react-leaflet';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import sensors from './melbourne_sensors.json';
import 'leaflet/dist/leaflet.css';

// Melbourne Base Coordinates
const BASE_LAT = -37.8136;
const BASE_LON = 144.9631;

export default function MelbourneMap() {
  const navigate = useNavigate();
  const [nodes, setNodes] = useState({});
  const [hoursAhead, setHoursAhead] = useState(0);
  const [forecastTime, setForecastTime] = useState(null);
  const [loading, setLoading] = useState(false);

  // Initialize nodes to 0 density
  useEffect(() => {
    const initNodes = {};
    sensors.forEach(s => {
      initNodes[s.id] = { ...s, density: 0, confidence: 0 };
    });
    setNodes(initNodes);
    fetchBatchPrediction(0);
  }, []);

  const fetchBatchPrediction = async (hours) => {
    setLoading(true);
    try {
      const res = await fetch(`http://localhost:8000/predict_melbourne_batch?hours_ahead=${hours}`);
      if (!res.ok) throw new Error("API Error");
      const data = await res.json();
      
      setForecastTime(data.forecast_time);
      
      setNodes(prev => {
        const next = { ...prev };
        data.predictions.forEach(p => {
          if (next[p.id]) {
            next[p.id] = {
              ...next[p.id],
              density: p.predicted_density,
              confidence: p.confidence
            };
          }
        });
        return next;
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleTimeChange = (e) => {
    const val = parseInt(e.target.value);
    setHoursAhead(val);
    fetchBatchPrediction(val);
  };

  const getNodeColor = (density) => {
    if (density < 100) return '#66fcf1'; // Safe
    if (density < 500) return '#ff8800'; // Warning
    return '#ff003c'; // Critical
  };

  const stats = useMemo(() => {
    const nodesArr = Object.values(nodes);
    const total = nodesArr.reduce((acc, n) => acc + n.density, 0);
    const avg = total / (nodesArr.length || 1);
    
    const sorted = [...nodesArr].sort((a, b) => b.density - a.density).slice(0, 3);
    
    let level = 'SAFE';
    let levelColor = '#66fcf1';
    if (avg > 300) { level = 'SEVERE'; levelColor = '#ff003c'; }
    else if (avg > 100) { level = 'MODERATE'; levelColor = '#ff8800'; }

    return { total, avg, topNodes: sorted, level, levelColor };
  }, [nodes]);

  return (
    <>
      <div className="ui-overlay" style={{ width: '400px' }}>
        <button 
          onClick={() => navigate('/')} 
          style={{ pointerEvents: 'auto', background: 'transparent', border: '1px solid #888', color: '#888', padding: '5px 15px', borderRadius: '15px', cursor: 'pointer', marginBottom: '20px' }}
        >
          ← Back to Hub
        </button>
        
        <div className="title" style={{ color: '#ff8800' }}>Melbourne AI</div>
        <div className="subtitle">24-Hour Predictive Mesh</div>
        <div className="status" style={{ color: '#c5c6c7', marginBottom: '20px' }}>
          {loading ? 'CALCULATING FUTURES...' : `FORECAST TIME: ${forecastTime}`}
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', color: '#ff8800', marginBottom: '10px' }}>
            Predict Future Time (+{hoursAhead} Hours)
          </label>
          <input 
            type="range" 
            min="0" max="24" 
            value={hoursAhead} 
            onChange={handleTimeChange}
            style={{ width: '100%', cursor: 'pointer', accentColor: '#ff8800' }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#888', marginTop: '5px' }}>
            <span>Now</span>
            <span>+12h</span>
            <span>+24h</span>
          </div>
        </div>

        <div style={{ background: 'rgba(0,0,0,0.5)', padding: '15px', borderRadius: '10px', fontSize: '13px', lineHeight: '1.5', color: '#aaa' }}>
          <strong>How it works:</strong>
          <p>Drag the slider to peer into the future. The Random Forest model will predict the exact pedestrian density at all 80 sensor locations simultaneously based on historical temporal patterns.</p>
        </div>
      </div>

      {/* Premium Glassmorphic Analytics Sidebar */}
      <AnimatePresence>
        <motion.div
          key="sidebar"
          initial={{ x: 300, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 100, damping: 20 }}
          style={{
            position: 'absolute', top: '30px', right: '30px', width: '350px', zIndex: 1000, pointerEvents: 'none',
            background: 'rgba(11, 12, 16, 0.7)', padding: '25px', borderRadius: '16px',
            border: '1px solid rgba(102, 252, 241, 0.2)', backdropFilter: 'blur(20px)', color: '#c5c6c7'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <h3 style={{ margin: 0, color: '#fff', fontSize: '1.5rem' }}>AI Analytics</h3>
            <motion.div 
              animate={{ scale: [1, 1.2, 1] }} 
              transition={{ repeat: Infinity, duration: 2 }}
              style={{ width: '10px', height: '10px', borderRadius: '50%', background: loading ? '#888' : '#66fcf1' }} 
            />
          </div>

          <div style={{ marginBottom: '25px', padding: '15px', background: 'rgba(255,255,255,0.05)', borderRadius: '10px' }}>
            <div style={{ fontSize: '0.8rem', color: '#888', textTransform: 'uppercase', letterSpacing: '1px' }}>Congestion Level</div>
            <motion.div 
              key={stats.level}
              initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
              style={{ fontSize: '2rem', fontWeight: 'bold', color: stats.levelColor, textShadow: `0 0 10px ${stats.levelColor}88` }}
            >
              {stats.level}
            </motion.div>
          </div>

          <div style={{ marginBottom: '25px', display: 'flex', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '0.8rem', color: '#888', textTransform: 'uppercase' }}>Total Pedestrians</div>
              <motion.div key={stats.total} initial={{ scale: 0.8 }} animate={{ scale: 1 }} style={{ fontSize: '1.5rem', color: '#fff' }}>
                {Math.round(stats.total).toLocaleString()}
              </motion.div>
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', color: '#888', textTransform: 'uppercase' }}>Nodes Active</div>
              <div style={{ fontSize: '1.5rem', color: '#fff' }}>80 / 80</div>
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.8rem', color: '#888', textTransform: 'uppercase', marginBottom: '10px' }}>Top 3 Hotspots</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {stats.topNodes.map((n, idx) => (
                <motion.div 
                  key={`${n.id}-${hoursAhead}`}
                  initial={{ x: 20, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: idx * 0.1 }}
                  style={{ display: 'flex', justifyContent: 'space-between', padding: '10px', background: 'rgba(0,0,0,0.4)', borderRadius: '8px', borderLeft: `3px solid ${getNodeColor(n.density)}` }}
                >
                  <span style={{ fontSize: '0.9rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '180px' }}>{n.name}</span>
                  <span style={{ fontWeight: 'bold', color: getNodeColor(n.density) }}>{Math.round(n.density)}</span>
                </motion.div>
              ))}
            </div>
          </div>
        </motion.div>
      </AnimatePresence>

      <MapContainer 
        center={[BASE_LAT, BASE_LON]} 
        zoom={14} 
        style={{ width: '100vw', height: '100vh', backgroundColor: '#0b0c10' }}
        zoomControl={false}
      >
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}{r}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />
        
        {Object.values(nodes).map(node => (
          <CircleMarker
            key={node.id}
            center={[node.lat, node.lon]}
            radius={node.density > 0 ? Math.max(5, Math.min(20, node.density / 30)) : 5}
            pathOptions={{ 
              color: getNodeColor(node.density), 
              fillColor: getNodeColor(node.density), 
              fillOpacity: 0.6,
              weight: 2
            }}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={0.9}>
              <div style={{ backgroundColor: '#0b0c10', padding: '10px', borderRadius: '8px', border: `1px solid ${getNodeColor(node.density)}`, color: '#fff', fontSize: '12px', fontFamily: 'sans-serif' }}>
                <strong style={{ color: '#66fcf1', display: 'block', marginBottom: '5px' }}>{node.name}</strong>
                <div>Predicted Pedestrians: <span style={{ color: getNodeColor(node.density), fontWeight: 'bold' }}>{node.density}</span></div>
                <div>AI Confidence: <span style={{ color: '#ff8800' }}>{node.confidence}%</span></div>
              </div>
            </Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </>
  );
}
