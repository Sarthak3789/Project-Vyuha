import psycopg2
import networkx as nx
import math
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List

app = FastAPI(title="Project Vyuha Routing Engine")

# Local PostGIS Connection
DB_URI = "postgresql://localhost/vyuha"

def get_db_connection():
    return psycopg2.connect(DB_URI)

def haversine(lat1, lon1, lat2, lon2):
    """Calculate distance between two coordinates in meters."""
    R = 6371000 
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)
    a = math.sin(delta_phi/2.0)**2 + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda/2.0)**2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1-a))
    return R * c

def build_live_graph():
    """
    Connects to PostGIS, fetches the latest telemetry for all nodes, 
    and constructs a NetworkX graph with dynamic weights.
    """
    conn = get_db_connection()
    cur = conn.cursor()
    
    # Get latest density and location for each node
    query = """
    SELECT DISTINCT ON (node_id) 
        node_id, 
        density, 
        ST_Y(location::geometry) as lat, 
        ST_X(location::geometry) as lon
    FROM telemetry_history
    ORDER BY node_id, recorded_at DESC;
    """
    cur.execute(query)
    rows = cur.fetchall()
    
    G = nx.Graph()
    
    nodes = {}
    for row in rows:
        node_id, density, lat, lon = row
        nodes[node_id] = {'lat': lat, 'lon': lon, 'density': density}
        G.add_node(node_id, lat=lat, lon=lon, density=density)
        
    # Connect nodes that are close to each other (forming a mesh)
    node_ids = list(nodes.keys())
    for i in range(len(node_ids)):
        for j in range(i + 1, len(node_ids)):
            n1 = node_ids[i]
            n2 = node_ids[j]
            dist = haversine(nodes[n1]['lat'], nodes[n1]['lon'], nodes[n2]['lat'], nodes[n2]['lon'])
            
            # Connect if within 5km
            if dist < 5000:
                # Dynamic Weight: Distance * (1 + congestion penalty)
                max_density = max(nodes[n1]['density'], nodes[n2]['density'])
                
                penalty = 1.0
                if max_density >= 15:
                    penalty = 50.0  # Critical Bottleneck - Avoid at all costs
                elif max_density >= 5:
                    penalty = 5.0   # Medium congestion
                    
                weight = dist * penalty
                G.add_edge(n1, n2, weight=weight, dist=dist)

    cur.close()
    conn.close()
    return G, nodes

class RouteRequest(BaseModel):
    start_node: int
    end_node: int

@app.post("/route")
def calculate_route(req: RouteRequest):
    try:
        G, nodes = build_live_graph()
        
        if req.start_node not in G or req.end_node not in G:
            raise HTTPException(status_code=400, detail="Node ID not found in live telemetry graph")
            
        def heuristic(n1, n2):
            return haversine(nodes[n1]['lat'], nodes[n1]['lon'], nodes[n2]['lat'], nodes[n2]['lon'])
            
        # A* Search using dynamic weights
        path = nx.astar_path(G, source=req.start_node, target=req.end_node, heuristic=heuristic, weight='weight')
        
        total_dist = 0
        total_cost = 0
        for i in range(len(path)-1):
            edge = G[path[i]][path[i+1]]
            total_dist += edge['dist']
            total_cost += edge['weight']
            
        return {
            "path": path,
            "total_distance_meters": round(total_dist, 2),
            "total_cost": round(total_cost, 2),
            "status": "Success",
            "message": "Dynamic route calculated avoiding congested zones."
        }
        
    except nx.NetworkXNoPath:
        raise HTTPException(status_code=404, detail="No path found between nodes")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
