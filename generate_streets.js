const fs = require('fs');

async function fetchOSRMStreets() {
  // We define a few major walking routes around the Ghats to create a web of streets
  const routes = [
    // Core Ghats
    "83.0067,25.2886;83.0140,25.3108", // Assi to Manikarnika
    "83.0056,25.3096;83.0106,25.3062", // Godowlia to Dashashwamedh
    "83.0056,25.3096;83.0067,25.2886", // Godowlia to Assi
    
    // Massive City-Wide Expansion
    "83.0107,25.3108;83.0241,25.3811", // Kashi Vishwanath to Sarnath
    "82.9972,25.2815;83.0067,25.2886", // Lanka Crossing (Fixed) to Assi Ghat
    "83.0016,25.2818;83.0056,25.3096", // Sankat Mochan to Godowlia
    "82.9868,25.3289;83.0056,25.3096", // Cantonment Station to Godowlia
    "83.0294,25.3262;83.0140,25.3108", // Namo Ghat to Manikarnika
    "83.0256,25.2699;83.0067,25.2886", // Ramnagar Fort to Assi Ghat
    "82.9904,25.3175;83.0067,25.2886"  // Sigra to Assi
  ];

  let allCoords = [];

  for (const r of routes) {
    try {
      const url = `http://router.project-osrm.org/route/v1/foot/${r}?overview=full&geometries=geojson`;
      const res = await fetch(url);
      const data = await res.json();
      
      if (data.routes && data.routes.length > 0) {
        const coords = data.routes[0].geometry.coordinates; // [lon, lat]
        allCoords.push(...coords);
      }
    } catch(e) {
      console.error("Failed to fetch route:", r, e.message);
    }
  }

  // Deduplicate coordinates to avoid redundant points (using a simple string key)
  const uniqueMap = new Map();
  allCoords.forEach(c => {
    const key = `${c[0].toFixed(5)},${c[1].toFixed(5)}`;
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, { lon: c[0], lat: c[1] });
    }
  });

  const finalCoords = Array.from(uniqueMap.values());
  console.log(`Generated ${finalCoords.length} unique street points.`);

  // Write to a C++ Header File
  let cppArray = `// Auto-generated detailed street coordinates from OSRM\n`;
  cppArray += `#pragma once\n`;
  cppArray += `struct StreetNode { float lat; float lon; };\n`;
  cppArray += `const int NUM_STREET_NODES = ${finalCoords.length};\n`;
  cppArray += `const StreetNode STREET_NODES[${finalCoords.length}] = {\n`;
  
  finalCoords.forEach((n, i) => {
    cppArray += `    {${n.lat.toFixed(5)}f, ${n.lon.toFixed(5)}f}${i === finalCoords.length - 1 ? '' : ','}\n`;
  });
  
  cppArray += `};\n`;
  
  fs.writeFileSync('src/streets.h', cppArray);
  console.log('Saved to src/streets.h');
}

fetchOSRMStreets();
