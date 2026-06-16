const fs = require('fs');

async function fetchStreets() {
  const query = `
    [out:json];
    way["highway"](25.295,83.000,25.315,83.015);
    node(w);
    out 500;
  `;
  
  try {
    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: 'data=' + encodeURIComponent(query),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    const data = await response.json();
    
    const nodes = data.elements.filter(e => e.type === 'node').slice(0, 500);
    
    let cppArray = `// Auto-generated 500 exact street coordinates for Varanasi\nstruct Anchor { float lat; float lon; };\nconst Anchor STREET_NODES[500] = {\n`;
    
    nodes.forEach((n, i) => {
      cppArray += `    {${n.lat}f, ${n.lon}f}${i === nodes.length - 1 ? '' : ','}\n`;
    });
    cppArray += `};\n`;
    
    fs.writeFileSync('streets.h', cppArray);
    console.log(`Successfully extracted ${nodes.length} street coordinates and saved to streets.h`);
  } catch(e) {
    console.error(e);
  }
}

fetchStreets();
