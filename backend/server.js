const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

let vehicles = [];
let events = [];
let simulationRunning = false;

let routePoints = [];
let routeDistances = [];
let totalRouteLength = 0;

let roadDamageLocation = null;
let congestionLocation = null;
let hazardsList = []; // For broadcasting to frontend

const UPDATE_INTERVAL_MS = 100; // 10Hz
const UPDATE_HOURS = UPDATE_INTERVAL_MS / 3600000;

function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371; // Earth radius in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = 
        Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
        Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
    return R * c;
}

async function startSimulation(startLat, startLng, endLat, endLng) {
    console.log(`Fetching route from OSRM: ${startLat},${startLng} to ${endLat},${endLng}`);
    try {
        const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson`);
        const data = await res.json();
        
        if (!data.routes || data.routes.length === 0) {
            console.error("No route found");
            return;
        }
        
        const coords = data.routes[0].geometry.coordinates; // [lng, lat]
        routePoints = coords.map(c => ({ lat: c[1], lng: c[0] }));
        
        routeDistances = [0];
        totalRouteLength = 0;
        for (let i = 1; i < routePoints.length; i++) {
            const d = haversine(routePoints[i-1].lat, routePoints[i-1].lng, routePoints[i].lat, routePoints[i].lng);
            totalRouteLength += d;
            routeDistances.push(totalRouteLength);
        }

        vehicles = [];
        events = [];
        hazardsList = [];
        
        const NUM_VEHICLES = 40;
        for (let i = 0; i < NUM_VEHICLES; i++) {
            let distOffset = (Math.random() * 10 - 1); // -1 to +9 km around start
            if (distOffset < 0) distOffset = 0;
            
            vehicles.push({
                id: i === 0 ? 'V-100' : `V-${i + 100}`,
                isEgo: i === 0,
                distanceAlongRoute: distOffset,
                speed: 60 + Math.random() * 40, // 60-100 km/h
                hazard: false,
                braking: false,
                lat: 0, lng: 0, heading: 0
            });
        }
        
        // Define hazards based on ego's initial position
        roadDamageLocation = { distance: 2.5, type: 'ROAD_DAMAGE', lat: 0, lng: 0 };
        congestionLocation = { distance: 8.0, type: 'CONGESTION', lat: 0, lng: 0 };
        
        const rdPos = getPosAtDistance(roadDamageLocation.distance);
        if(rdPos) { 
            roadDamageLocation.lat = rdPos.lat; roadDamageLocation.lng = rdPos.lng; 
            hazardsList.push({ id: 'h1', type: 'ROAD_DAMAGE', lat: rdPos.lat, lng: rdPos.lng, name: 'Road Damaged / Closed' });
        }
        
        const cgPos = getPosAtDistance(congestionLocation.distance);
        if(cgPos) { 
            congestionLocation.lat = cgPos.lat; congestionLocation.lng = cgPos.lng; 
            hazardsList.push({ id: 'h2', type: 'CONGESTION', lat: cgPos.lat, lng: cgPos.lng, name: 'Heavy Congestion' });
        }

        updateVehiclePositions();
        simulationRunning = true;
    } catch(err) {
        console.error("Error fetching route:", err);
    }
}

function getPosAtDistance(d) {
    if (routePoints.length === 0) return null;
    if (d <= 0) return { ...routePoints[0], heading: 0 };
    if (d >= totalRouteLength) return { ...routePoints[routePoints.length - 1], heading: 0 };
    
    for (let i = 0; i < routeDistances.length - 1; i++) {
        if (d >= routeDistances[i] && d < routeDistances[i+1]) {
            const p1 = routePoints[i];
            const p2 = routePoints[i+1];
            const segDist = routeDistances[i+1] - routeDistances[i];
            const t = (d - routeDistances[i]) / segDist;
            
            const lat = p1.lat + (p2.lat - p1.lat) * t;
            const lng = p1.lng + (p2.lng - p1.lng) * t;
            // Add a tiny random offset for lane variance so they aren't directly on top of each other
            const heading = Math.atan2(p2.lng - p1.lng, p2.lat - p1.lat) * 180 / Math.PI; 
            return { lat, lng, heading };
        }
    }
    return null;
}

function updateVehiclePositions() {
    vehicles.forEach(v => {
        const pos = getPosAtDistance(v.distanceAlongRoute);
        if (pos) {
            // Apply slight random jitter to simulate lanes (very rough approx)
            const jitterLat = (Math.random() - 0.5) * 0.00005;
            const jitterLng = (Math.random() - 0.5) * 0.00005;
            v.lat = pos.lat + jitterLat;
            v.lng = pos.lng + jitterLng;
            v.heading = pos.heading;
        }
    });
}

function updateSimulation() {
  if (!simulationRunning || routePoints.length === 0) return;
  events = [];

  const ego = vehicles.find(e => e.isEgo);

  vehicles.forEach((v) => {
    // Movement along route
    const moveDist = v.speed * UPDATE_HOURS;
    v.distanceAlongRoute += moveDist;

    if (v.distanceAlongRoute > totalRouteLength) {
        v.distanceAlongRoute = totalRouteLength; // Stop at end
    }

    // Loop vehicles back if they go too far ahead of ego
    if (ego && !v.isEgo) {
        if (v.distanceAlongRoute > ego.distanceAlongRoute + 12) {
            v.distanceAlongRoute = ego.distanceAlongRoute - 2; // Respawn 2km behind
            v.speed = 60 + Math.random() * 40;
        }
    }

    const distToDamage = Math.abs(v.distanceAlongRoute - roadDamageLocation.distance);
    const distToCongestion = Math.abs(v.distanceAlongRoute - congestionLocation.distance);

    if (distToDamage < 0.2) {
        v.braking = true;
        v.speed = Math.max(10, v.speed - 20); // Slow down for damage
    } 
    else if (distToCongestion < 1.0) {
        v.speed = 20 + Math.random() * 10; // Slow down for congestion
        v.braking = false;
    } else {
        v.braking = false;
        if (v.speed < 90) v.speed += 2;
    }
  });

  updateVehiclePositions();

  if (!ego) return;

  // 10km radar density
  let density10km = 0;
  vehicles.forEach(v => {
      if (v.distanceAlongRoute > ego.distanceAlongRoute && v.distanceAlongRoute < ego.distanceAlongRoute + 10) {
          density10km++;
      }
  });
  
  let trafficStatus = density10km > 20 ? 'HEAVY' : (density10km > 10 ? 'MODERATE' : 'CLEAR');

  const egoDistToDamage = roadDamageLocation.distance - ego.distanceAlongRoute;
  if (egoDistToDamage > 0 && egoDistToDamage < 2) {
      events.push({
          id: 'EV-ROADDAMAGE',
          type: 'CRITICAL',
          message: 'Road damage detected ahead by front vehicle 360° camera. Prepare to stop.',
          timestamp: Date.now(),
          distance: egoDistToDamage.toFixed(1)
      });
  }

  const egoDistToCongestion = congestionLocation.distance - ego.distanceAlongRoute;
  if (egoDistToCongestion > 0 && egoDistToCongestion < 4) {
      events.push({
          id: 'EV-DIVERSION',
          type: 'ALERT',
          message: 'Heavy congestion ahead. Suggesting alternate route to save time.',
          timestamp: Date.now(),
          distance: egoDistToCongestion.toFixed(1)
      });
  }

  // Camera feed info - find vehicle closest ahead
  let frontVehicle = null;
  let minDist = Infinity;
  vehicles.forEach(v => {
      if (v.isEgo) return;
      const d = v.distanceAlongRoute - ego.distanceAlongRoute;
      if (d > 0 && d < minDist) {
          minDist = d;
          frontVehicle = v;
      }
  });

  let cameraStatus = 'NORMAL';
  if (frontVehicle && frontVehicle.braking) cameraStatus = 'OBSTACLE_DETECTED';
  if (egoDistToDamage > 0 && egoDistToDamage < 0.8) cameraStatus = 'ROAD_DAMAGE';

  broadcast({
    type: 'STATE_UPDATE',
    vehicles,
    events,
    egoStats: {
        density10km,
        trafficStatus,
        cameraStatus,
        frontVehicleId: frontVehicle ? frontVehicle.id : null,
        hazards: hazardsList,
        routeCoords: routePoints
    }
  });
}

function broadcast(data) {
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(data));
    }
  });
}

setInterval(updateSimulation, 100);

wss.on('connection', (ws) => {
  console.log('Client connected');
  
  ws.on('message', (msg) => {
      try {
          const data = JSON.parse(msg);
          if (data.type === 'START_SIMULATION') {
              startSimulation(data.startLat, data.startLng, data.endLat, data.endLng);
          }
      } catch(e) {}
  });

  ws.on('close', () => console.log('Client disconnected'));
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Backend server running on port ${PORT}`);
});
