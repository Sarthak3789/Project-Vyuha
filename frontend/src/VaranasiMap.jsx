import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Polyline, Tooltip, useMapEvents } from 'react-leaflet';
import { useNavigate } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';

// Varanasi Base Coordinates mapping
const BASE_LAT = 25.3000;
const BASE_LON = 83.0100;

const LOCATIONS = [
  { name: "Assi Ghat", lat: 25.2886, lon: 83.0067 },
  { name: "Dashashwamedh Ghat", lat: 25.3062, lon: 83.0106 },
  { name: "Manikarnika Ghat", lat: 25.3108, lon: 83.0140 },
  { name: "Godowlia Chowk", lat: 25.3096, lon: 83.0056 },
  { name: "Kashi Vishwanath Temple", lat: 25.3108, lon: 83.0107 },
  { name: "Lanka Crossing (BHU)", lat: 25.2815, lon: 82.9972 },
  { name: "Sankat Mochan Temple", lat: 25.2818, lon: 83.0016 },
  { name: "Sarnath", lat: 25.3811, lon: 83.0241 },
  { name: "Cantonment Station", lat: 25.3289, lon: 82.9868 },
  { name: "Sigra", lat: 25.3175, lon: 82.9904 },
  { name: "Namo Ghat", lat: 25.3262, lon: 83.0294 },
  { name: "Ramnagar Fort", lat: 25.2699, lon: 83.0256 }
];

function getNearestLocationName(lat, lon) {
  let nearest = LOCATIONS[0];
  let minDistance = Infinity;
  LOCATIONS.forEach(loc => {
    const dist = Math.sqrt(Math.pow(loc.lat - lat, 2) + Math.pow(loc.lon - lon, 2));
    if (dist < minDistance) {
      minDistance = dist;
      nearest = loc;
    }
  });
  return nearest.name;
}

function MapClickHandler({ selectionMode, setSelectionMode, setStartCoords, setEndCoords }) {
  useMapEvents({
    click(e) {
      if (selectionMode === 'start') {
        setStartCoords({ name: "Map Pinned (Start)", lat: e.latlng.lat, lon: e.latlng.lng });
        setSelectionMode(null);
      } else if (selectionMode === 'end') {
        setEndCoords({ name: "Map Pinned (Dest)", lat: e.latlng.lat, lon: e.latlng.lng });
        setSelectionMode(null);
      }
    }
  });
  return null;
}

export default function VaranasiMap() {
  const navigate = useNavigate();
  const [nodes, setNodes] = useState({});
  const [connected, setConnected] = useState(false);
  const [routePath, setRoutePath] = useState([]);
  
  const [startCoords, setStartCoords] = useState(LOCATIONS[0]);
  const [endCoords, setEndCoords] = useState(LOCATIONS[1]);
  const [selectionMode, setSelectionMode] = useState(null); // 'start' | 'end'
  
  const [mode, setMode] = useState('walking');
  const [historical, setHistorical] = useState(null);
  const [incident, setIncident] = useState(null);

  useEffect(() => {
    let socket;
    let retryTimeout;

    const connectWS = () => {
      socket = new WebSocket('ws://127.0.0.1:9000/ws');
      socket.onopen = () => setConnected(true);
      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'telemetry_update' && data.nodes) {
            setNodes(prev => {
              const updated = { ...prev };
              data.nodes.forEach(node => { 
                updated[node.id] = node; 
              });
              
              const criticalNodes = Object.values(updated)
                .filter(n => n.avg_density >= 20)
                .map(n => n.id);
              
              setIncident(criticalNodes.length > 0 ? criticalNodes : null);
              
              return updated;
            });
          }
        } catch (e) { console.error(e); }
      };
      socket.onclose = () => {
        setConnected(false);
        retryTimeout = setTimeout(connectWS, 2000);
      };
    };

    connectWS();
    return () => { if (socket) socket.close(); clearTimeout(retryTimeout); };
  }, []);

  const fetchRoute = async (overrideStart = null, overrideEnd = null, overrideMode = null) => {
    const s = overrideStart || startCoords;
    const e = overrideEnd || endCoords;
    const m = overrideMode || mode;

    try {
      const res = await fetch(`http://localhost:8000/route?startLat=${s.lat}&startLon=${s.lon}&endLat=${e.lat}&endLon=${e.lon}&mode=${m}`);
      const data = await res.json();
      
      if (res.ok && data.path && data.path.length > 0) {
        // Fix 1: Insert exact Start and End coordinates to ensure the path fully reaches the user's pins
        const fullPath = [
          { lon: s.lon, lat: s.lat },
          ...data.path,
          { lon: e.lon, lat: e.lat }
        ];

        // Render the mathematically pure A* Mesh Path directly
        // Bypassing OSRM entirely eliminates the "Looping" hallucinations and forces the line 
        // to strictly obey the stampede avoidance zones.
        const mappedPath = fullPath.map(node => [node.lat, node.lon]);
        setRoutePath(mappedPath);
      } else {
        // FALLBACK: If A* fails (due to islands or unmonitored zones), gracefully degrade to pure shortest-path routing
        console.warn("AI Routing failed or unmonitored zone detected. Falling back to pure shortest path.");
        const osrmRes = await fetch(`https://router.project-osrm.org/route/v1/foot/${s.lon},${s.lat};${e.lon},${e.lat}?overview=full&geometries=geojson`);
        const osrmData = await osrmRes.json();
        if (osrmData.routes && osrmData.routes.length > 0) {
          const streetSnappedPath = osrmData.routes[0].geometry.coordinates.map(coord => [coord[1], coord[0]]);
          setRoutePath(streetSnappedPath);
        } else {
          alert("Routing completely failed. Are the coordinates valid?");
        }
      }
    } catch (e) {
      console.error("Failed to fetch route:", e);
    }
  };

  const calculateEscapeRoute = (incidentNodeId) => {
    const incNode = nodes[incidentNodeId];
    if (!incNode) return;

    let bestSafeNode = null;
    let minDistance = Infinity;

    // Find nearest safe node (teal/blue dots meaning density < 5)
    Object.values(nodes).forEach(n => {
      if (n.avg_density < 5) {
        const dist = Math.sqrt(Math.pow(n.lat - incNode.lat, 2) + Math.pow(n.lon - incNode.lon, 2));
        if (dist < minDistance) {
          minDistance = dist;
          bestSafeNode = n;
        }
      }
    });

    if (bestSafeNode) {
      const locName = getNearestLocationName(incNode.lat, incNode.lon);
      const incCoords = { name: `Incident at ${locName}`, lat: incNode.lat, lon: incNode.lon };
      const safeCoords = { name: "Nearest Safe Zone", lat: bestSafeNode.lat, lon: bestSafeNode.lon };
      
      setStartCoords(incCoords);
      setEndCoords(safeCoords);
      setMode('walking'); // Pedestrians escape by walking
      fetchRoute(incCoords, safeCoords, 'walking');
    } else {
      alert("No safe zones found nearby!");
    }
  };

  const fetchHistorical = async () => {
    try {
      if (historical) {
        setHistorical(null);
        return;
      }
      const res = await fetch('http://localhost:8000/historical');
      const data = await res.json();
      if (data.status === "Success") {
        setHistorical({ peaks: data.peaks, ml_status: data.ml_status });
      } else {
        alert("ML Engine Error: " + data.message);
      }
    } catch (e) {
      console.error("Failed to fetch ML forecast:", e);
      alert("Failed to connect to backend server.");
    }
  };

  const useMyLocation = (target) => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((pos) => {
        const coords = { name: "My Live Location", lat: pos.coords.latitude, lon: pos.coords.longitude };
        if (target === 'start') setStartCoords(coords);
        if (target === 'end') setEndCoords(coords);
      }, (err) => {
        alert("Failed to get GPS location. " + err.message);
      });
    } else {
      alert("Geolocation is not supported by this browser.");
    }
  };

  return (
    <>
      <div className="ui-overlay">
        <button 
          onClick={() => navigate('/')} 
          style={{ pointerEvents: 'auto', background: 'transparent', border: '1px solid #888', color: '#888', padding: '5px 15px', borderRadius: '15px', cursor: 'pointer', marginBottom: '20px' }}
        >
          ← Back to Hub
        </button>
        <div className="title">Project Vyuha</div>
        <div className="subtitle">Varanasi Smart City | Mesh Telemetry</div>
        <div className="status" style={{ 
            color: connected ? '#66fcf1' : '#ff003c',
            borderColor: connected ? 'rgba(102, 252, 241, 0.3)' : 'rgba(255, 0, 60, 0.3)',
            marginBottom: '15px'
          }}>
          {connected ? '● LINK ESTABLISHED' : '○ WAITING FOR C++ SERVER...'}
        </div>
        
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <label style={{ color:'#45a29e', fontSize: '14px' }}>Mode:</label>
          <select value={mode} onChange={e => setMode(e.target.value)} style={{ width: '180px', fontSize: '13px' }}>
            <option value="walking">Pedestrian Walking</option>
            <option value="emergency">Emergency Vehicle</option>
          </select>
        </div>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '15px' }}>
          <div>
            <label style={{display:'block', marginBottom:'4px', color:'#45a29e', fontSize: '12px'}}>Start Location:</label>
            <div style={{display:'flex', gap:'10px', alignItems:'center'}}>
              <select 
                value={LOCATIONS.findIndex(l => l.name === startCoords.name)} 
                onChange={e => {
                  if (e.target.value !== "-1") setStartCoords(LOCATIONS[e.target.value]);
                }}
                style={{width: '180px'}}
              >
                <option value="-1">{startCoords.name.includes("Map") || startCoords.name.includes("Live") ? startCoords.name : "Custom..."}</option>
                {LOCATIONS.map((loc, idx) => (
                  <option key={idx} value={idx}>{loc.name}</option>
                ))}
              </select>
              <button className="action-button" style={{marginTop:'0', padding:'5px 10px'}} onClick={() => useMyLocation('start')}>📍 GPS</button>
              <button className="action-button" style={{marginTop:'0', padding:'5px 10px', backgroundColor: selectionMode === 'start' ? '#ff8800' : '#66fcf1'}} onClick={() => setSelectionMode('start')}>
                {selectionMode === 'start' ? 'Click Map...' : '📌 Map'}
              </button>
            </div>
          </div>
          
          <div>
            <label style={{display:'block', marginBottom:'4px', color:'#45a29e', fontSize: '12px'}}>Destination:</label>
            <div style={{display:'flex', gap:'8px', alignItems:'center'}}>
              <select 
                value={LOCATIONS.findIndex(l => l.name === endCoords.name)} 
                onChange={e => {
                  if (e.target.value !== "-1") setEndCoords(LOCATIONS[e.target.value]);
                }}
                style={{width: '180px'}}
              >
                <option value="-1">{endCoords.name.includes("Map") || endCoords.name.includes("Live") ? endCoords.name : "Custom..."}</option>
                {LOCATIONS.map((loc, idx) => (
                  <option key={idx} value={idx}>{loc.name}</option>
                ))}
              </select>
              <button className="action-button" style={{marginTop:'0', padding:'5px 10px'}} onClick={() => useMyLocation('end')}>📍 GPS</button>
              <button className="action-button" style={{marginTop:'0', padding:'5px 10px', backgroundColor: selectionMode === 'end' ? '#ff8800' : '#66fcf1'}} onClick={() => setSelectionMode('end')}>
                {selectionMode === 'end' ? 'Click Map...' : '📌 Map'}
              </button>
            </div>
          </div>
        </div>

        <button className="action-button" onClick={() => fetchRoute()} style={{ backgroundColor: mode === 'emergency' ? '#ff003c' : '#66fcf1', color: '#0b0c10', width: '100%' }}>
          Calculate {mode === 'emergency' ? 'Emergency' : 'Safe'} Route
        </button>

        {incident && incident.length > 0 && (() => {
          const locationMap = {};
          incident.forEach(id => {
            if (nodes[id]) {
              const locName = getNearestLocationName(nodes[id].lat, nodes[id].lon);
              if (!locationMap[locName]) locationMap[locName] = id;
            }
          });

          return (
            <div className="scrollable-incidents">
              {Object.entries(locationMap).map(([locName, repId], idx) => (
                <div key={idx} style={{ marginBottom: '15px', padding: '15px', backgroundColor: 'rgba(255, 0, 60, 0.9)', border: '1px solid #ff003c', color: 'white', fontWeight: 'bold', borderRadius: '8px', animation: 'pulse 2s infinite' }}>
                  ⚠️ CRITICAL INCIDENT DETECTED<br/>
                  Stampede risk near {locName}. Avoid area immediately!
                  <button 
                    className="action-button" 
                    style={{ backgroundColor: '#ffffff', color: '#ff003c', width: '100%', marginTop: '10px', padding: '8px', fontSize: '13px' }}
                    onClick={() => calculateEscapeRoute(repId)}
                  >
                    Find Escape Route to Safe Zone
                  </button>
                </div>
              ))}
            </div>
          );
        })()}
        
        {historical && (() => {
          let locationName = "Unknown Hotspot";
          if (historical.peaks.length > 0) {
            const nId = historical.peaks[0].node_id;
            if (nId && nodes[nId]) {
              locationName = getNearestLocationName(nodes[nId].lat, nodes[nId].lon);
            }
          }
          return (
            <div style={{ marginTop: '15px', padding: '10px', backgroundColor: 'rgba(0,0,0,0.8)', border: '1px solid #66fcf1', borderRadius: '5px' }}>
              <h4 style={{ margin: '0 0 5px 0', color: '#ff8800' }}>AI Forecast: {locationName}</h4>
              <div style={{ fontSize: '10px', color: '#888', marginBottom: '10px' }}>
                Engine Status: {historical.ml_status === 'active' ? '🟢 Random Forest Active' : '🟡 Untrained Fallback'}
              </div>
              <ul style={{ margin: 0, paddingLeft: '20px', fontSize: '12px' }}>
                {historical.peaks.map((p, i) => (
                  <li key={i}>
                    Time {p.hour_of_day} - Predicted Density: <strong style={{color: p.highest_peak > 20 ? '#ff003c' : '#66fcf1'}}>{parseFloat(p.highest_peak).toFixed(1)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          );
        })()}
      </div>

      <MapContainer 
        center={[BASE_LAT, BASE_LON]} 
        zoom={13} 
        scrollWheelZoom={true} 
        className="map-container"
        style={{ cursor: selectionMode ? 'crosshair' : 'grab' }}
      >
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          attribution='&copy; OpenStreetMap contributors &copy; CARTO'
        />

        <MapClickHandler selectionMode={selectionMode} setSelectionMode={setSelectionMode} setStartCoords={setStartCoords} setEndCoords={setEndCoords} />

        {Object.values(nodes).map(node => {
          let color = '#66fcf1'; // Teal
          if (node.avg_density >= 15) color = '#ff003c'; // Red
          else if (node.avg_density >= 5) color = '#ff8800'; // Orange
          
          return (
            <CircleMarker 
              key={node.id}
              center={[node.lat, node.lon]}
              radius={4 + (node.avg_density / 25) * 6}
              color={color}
              fillColor={color}
              fillOpacity={0.7}
              weight={1}
            >
              <Tooltip direction="top" opacity={1}>
                <span>Node: {node.id} <br/> Density: {node.avg_density.toFixed(1)}</span>
              </Tooltip>
            </CircleMarker>
          );
        })}

        {/* Start and End Markers */}
        <CircleMarker center={[startCoords.lat, startCoords.lon]} radius={8} color="#00ff00" fillColor="#00ff00" fillOpacity={1} weight={2}>
           <Tooltip permanent direction="top">Start: {startCoords.name}</Tooltip>
        </CircleMarker>
        <CircleMarker center={[endCoords.lat, endCoords.lon]} radius={8} color="#ff0000" fillColor="#ff0000" fillOpacity={1} weight={2}>
           <Tooltip permanent direction="top">Dest: {endCoords.name}</Tooltip>
        </CircleMarker>

        {/* Draw the visual path connecting the actual coordinates */}
        {routePath.length > 1 && (
          <Polyline 
            positions={routePath} 
            color={mode === 'emergency' ? '#ff003c' : '#ffffff'} 
            weight={6} 
            opacity={0.8}
            dashArray="10, 10" 
          />
        )}
      </MapContainer>
    </>
  );
}
