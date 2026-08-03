import React, { useEffect, useState, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap, ZoomControl, useMapEvents, Polyline } from 'react-leaflet';
import { Navigation, Camera, AlertTriangle, ShieldAlert, Car, Gauge, Map as MapIcon, Route, Signal, Radio, Search, MapPin, LocateFixed, Crosshair } from 'lucide-react';
import L from 'leaflet';

const egoIcon = new L.DivIcon({
  className: 'ego-marker',
  html: `<div style="background-color: #10b981; width: 16px; height: 16px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 15px #10b981;"></div>`,
  iconSize: [16, 16],
  iconAnchor: [8, 8]
});

const vehicleIcon = new L.DivIcon({
  className: 'vehicle-marker',
  html: `<div style="background-color: #3b82f6; width: 10px; height: 10px; border-radius: 50%; border: 1px solid #fff;"></div>`,
  iconSize: [10, 10],
  iconAnchor: [5, 5]
});

const brakingIcon = new L.DivIcon({
  className: 'braking-marker',
  html: `<div style="background-color: #ef4444; width: 12px; height: 12px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 15px #ef4444;"></div>`,
  iconSize: [12, 12],
  iconAnchor: [6, 6]
});

const hazardIcon = new L.DivIcon({
  className: 'hazard-marker',
  html: `<div class="animate-bounce flex flex-col items-center">
            <div class="bg-critical text-white px-2 py-0.5 rounded text-[10px] font-bold shadow-lg text-nowrap mb-1 border border-white/20">HAZARD AHEAD</div>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="filter: drop-shadow(0 0 5px #ef4444);">
                <path d="M12 2v20M17 15l-5 5-5-5"/>
            </svg>
         </div>`,
  iconSize: [100, 60],
  iconAnchor: [50, 60]
});

function MapUpdater({ center, isFollowing }) {
  const map = useMap();
  useEffect(() => {
    if (center && center.lat && center.lng && isFollowing) {
       map.setView([center.lat, center.lng], map.getZoom(), { animate: true, duration: 0.2 });
    }
  }, [center, isFollowing, map]);
  return null;
}

function MapEvents({ onInteract, onClick }) {
    useMapEvents({
        dragstart: () => onInteract && onInteract(),
        zoomstart: () => onInteract && onInteract(),
        click: (e) => onClick && onClick(e),
    });
    return null;
}

export default function Dashboard() {
  const [vehicles, setVehicles] = useState([]);
  const [events, setEvents] = useState([]);
  const [egoStats, setEgoStats] = useState({});
  const [connected, setConnected] = useState(false);
  const wsRef = useRef(null);

  const [navigationMode, setNavigationMode] = useState(false);
  const [startQuery, setStartQuery] = useState('Mumbai');
  const [endQuery, setEndQuery] = useState('Pune');
  const [isLoading, setIsLoading] = useState(false);
  const [isFollowing, setIsFollowing] = useState(true);
  const [isPickingOnMap, setIsPickingOnMap] = useState(false);

  useEffect(() => {
    const wsUrl = import.meta.env.VITE_WS_URL || 'ws://localhost:3001';
    wsRef.current = new WebSocket(wsUrl);
    
    wsRef.current.onopen = () => setConnected(true);
    wsRef.current.onclose = () => setConnected(false);
    
    wsRef.current.onmessage = (msg) => {
      try {
        const data = JSON.parse(msg.data);
        if (data.type === 'STATE_UPDATE') {
          setVehicles(data.vehicles);
          setEvents(data.events);
          setEgoStats(data.egoStats);
        }
      } catch(e) {}
    };

    return () => wsRef.current.close();
  }, []);

  const handleGetCurrentLocation = () => {
      if (navigator.geolocation) {
          setIsLoading(true);
          navigator.geolocation.getCurrentPosition(
              (pos) => {
                  setStartQuery(`${pos.coords.latitude}, ${pos.coords.longitude}`);
                  setIsLoading(false);
              },
              (err) => {
                  alert('Error getting location: ' + err.message);
                  setIsLoading(false);
              }
          );
      } else {
          alert('Geolocation is not supported by this browser.');
      }
  };

  const handleStartNavigation = async () => {
      if (!startQuery || !endQuery) {
          alert('Please enter both start and destination.');
          return;
      }
      setIsLoading(true);
      
      const geocode = async (query) => {
          const parts = query.split(',');
          if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
              return { lat: parseFloat(parts[0]), lng: parseFloat(parts[1]) };
          }
          const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}`);
          const data = await res.json();
          if (data && data.length > 0) return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
          return null;
      };

      const startCoords = await geocode(startQuery);
      const endCoords = await geocode(endQuery);

      setIsLoading(false);

      if (!startCoords || !endCoords) {
          alert('Could not resolve one or both locations.');
          return;
      }

      setIsFollowing(true);
      setNavigationMode(true);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({
              type: 'START_SIMULATION',
              startLat: startCoords.lat,
              startLng: startCoords.lng,
              endLat: endCoords.lat,
              endLng: endCoords.lng
          }));
      }
  };

  const myVehicle = vehicles.find(v => v.isEgo) || null;
  const activeAlerts = events;

  return (
    <div className="relative w-full h-[800px] rounded-xl overflow-hidden border border-white/10 shadow-2xl bg-[#0B0F19]">
      
      {!navigationMode ? (
          isPickingOnMap ? (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[2000] glass-panel px-6 py-4 flex items-center gap-4 shadow-2xl border border-primary animate-fade-in pointer-events-auto">
                  <MapPin size={24} className="text-primary animate-bounce" />
                  <span className="text-white font-bold tracking-wide text-sm">Click anywhere on the map to set destination</span>
                  <button onClick={() => setIsPickingOnMap(false)} className="ml-4 text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded text-white transition-colors border border-white/20">Cancel</button>
              </div>
          ) : (
          <div className="absolute inset-0 z-[2000] flex items-center justify-center bg-black/50 backdrop-blur-sm">
              <div className="glass-panel p-8 w-full max-w-md flex flex-col gap-6 shadow-2xl border-t-4 border-t-primary relative">
                  <div className="text-center">
                      <div className="w-16 h-16 bg-primary/20 rounded-full flex items-center justify-center mx-auto mb-4 border border-primary/50">
                          <Navigation size={32} className="text-primary" />
                      </div>
                      <h2 className="text-2xl font-black uppercase tracking-wider text-white">Setup Navigation</h2>
                      <p className="text-sm text-textMuted mt-1">Enter your route to initialize V2X network</p>
                  </div>

                  <div className="flex flex-col gap-4">
                      <div className="relative">
                          <div className="absolute left-3 top-3"><MapPin size={18} className="text-success" /></div>
                          <input 
                              type="text" 
                              value={startQuery}
                              onChange={(e) => setStartQuery(e.target.value)}
                              placeholder="Starting location or coordinates" 
                              className="w-full bg-black/40 border border-white/10 rounded-lg py-2.5 pl-10 pr-10 text-white focus:outline-none focus:border-primary transition-colors"
                          />
                          <button onClick={handleGetCurrentLocation} className="absolute right-3 top-3 hover:text-primary transition-colors" title="Use Current GPS">
                              <LocateFixed size={18} className="text-textMuted hover:text-primary" />
                          </button>
                      </div>

                      <div className="relative">
                          <div className="absolute left-3 top-3"><MapPin size={18} className="text-critical" /></div>
                          <input 
                              type="text" 
                              value={endQuery}
                              onChange={(e) => setEndQuery(e.target.value)}
                              placeholder="Destination address or landmark" 
                              className="w-full bg-black/40 border border-white/10 rounded-lg py-2.5 pl-10 pr-10 text-white focus:outline-none focus:border-primary transition-colors"
                          />
                          <button onClick={() => setIsPickingOnMap(true)} className="absolute right-3 top-3 hover:text-primary transition-colors" title="Pick on Map">
                              <MapIcon size={18} className="text-textMuted hover:text-primary" />
                          </button>
                      </div>
                  </div>

                  <button 
                      onClick={handleStartNavigation}
                      disabled={isLoading || !connected}
                      className="w-full bg-primary hover:bg-blue-500 text-white font-bold uppercase tracking-widest py-4 rounded-lg transition-all shadow-[0_0_15px_rgba(59,130,246,0.5)] hover:shadow-[0_0_25px_rgba(59,130,246,0.8)] disabled:opacity-50 disabled:cursor-not-allowed flex justify-center items-center gap-2"
                  >
                      {isLoading ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div> : 'Start Navigation'}
                  </button>

                  {!connected && <p className="text-critical text-xs text-center font-bold">Waiting for V2X Server connection...</p>}
              </div>
          </div>
          )
      ) : null}

      {/* Map Layer */}
      <div className="absolute inset-0 z-0">
         <MapContainer 
            center={[19.0760, 72.8777]} // Default Mumbai
            zoom={13} 
            zoomControl={false}
            style={{ height: '100%', width: '100%', backgroundColor: '#0B0F19' }}
         >
            <TileLayer
               url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
               attribution='&copy; <a href="https://carto.com/">Carto</a>'
            />
            <ZoomControl position="topleft" />
            <MapEvents 
                onInteract={() => setIsFollowing(false)} 
                onClick={(e) => {
                    if (isPickingOnMap) {
                        setEndQuery(`${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`);
                        setIsPickingOnMap(false);
                    }
                }}
            />

            {myVehicle && <MapUpdater center={myVehicle} isFollowing={isFollowing} />}
            
            {myVehicle && (
                <Circle 
                    center={[myVehicle.lat, myVehicle.lng]} 
                    pathOptions={{ color: '#3b82f6', fillColor: '#3b82f6', fillOpacity: 0.05, weight: 1, dashArray: '4 4' }} 
                    radius={1000} // 1km radius
                />
            )}

            {egoStats.routeCoords && (
                <Polyline positions={egoStats.routeCoords} color="#3b82f6" weight={5} opacity={0.6} />
            )}

            {egoStats.hazards && egoStats.hazards.map(h => (
                <Marker key={h.id} position={[h.lat, h.lng]} icon={hazardIcon}>
                    <Popup className="bg-card text-white font-bold p-2 text-sm text-center">
                        <AlertTriangle className="text-critical mx-auto mb-1" />
                        {h.name}
                    </Popup>
                </Marker>
            ))}

            {vehicles.map(v => (
               <Marker 
                  key={v.id} 
                  position={[v.lat, v.lng]} 
                  icon={v.isEgo ? egoIcon : (v.braking ? brakingIcon : vehicleIcon)}
               >
                  {!v.isEgo && (
                      <Popup className="bg-card text-white">
                         <div className="font-bold">{v.id}</div>
                         <div className="text-xs">Speed: {Math.round(v.speed)} km/h</div>
                         {v.braking && <div className="text-xs text-critical font-bold mt-1">Braking actively</div>}
                      </Popup>
                  )}
               </Marker>
            ))}
         </MapContainer>
      </div>

      {navigationMode && (
          <>
            {/* Exit / New Route Button */}
            <div className="absolute top-[20px] left-4 z-[1000] pointer-events-auto">
                <button 
                    onClick={() => { setNavigationMode(false); setEgoStats({}); setEvents([]); setVehicles([]); }}
                    className="bg-card/90 border border-white/20 px-4 py-2 rounded-lg shadow-xl hover:bg-critical/20 hover:border-critical/50 transition-colors flex items-center justify-center gap-2 text-white font-bold text-sm"
                    title="End Navigation and Start New Route"
                >
                    <MapPin size={16} className="text-critical" />
                    New Route
                </button>
            </div>

            {/* Re-center Button */}
            {!isFollowing && (
                <div className="absolute top-[80px] left-4 z-[1000] pointer-events-auto">
                    <button 
                        onClick={() => setIsFollowing(true)}
                        className="bg-card/90 border border-white/20 p-2 rounded-lg shadow-xl hover:bg-black transition-colors flex items-center justify-center animate-pulse"
                        title="Recenter on Vehicle"
                    >
                        <Crosshair size={24} className="text-primary" />
                    </button>
                </div>
            )}

            {/* UI Overlay: Top Bar (Alerts & Diversion) */}
            <div className="absolute top-4 left-0 right-0 z-[1000] flex justify-center pointer-events-none px-4">
                {activeAlerts.length > 0 && (
                <div className="flex flex-col gap-2 w-full max-w-xl pointer-events-auto">
                    {activeAlerts.map(alert => (
                        <div key={alert.id} className={`glass-panel px-4 py-3 flex items-center justify-between border-l-4 ${alert.type === 'CRITICAL' ? 'border-l-critical bg-critical/10' : 'border-l-accent bg-accent/10'} animate-fade-in shadow-xl`}>
                            <div className="flex items-center gap-3">
                            {alert.type === 'CRITICAL' ? <AlertTriangle className="text-critical"/> : <Route className="text-accent"/>}
                            <div>
                                <h3 className="text-sm font-bold text-white tracking-wide uppercase">{alert.type === 'CRITICAL' ? 'Critical Safety Warning' : 'Early Diversion Suggested'}</h3>
                                <p className="text-xs text-textMuted">{alert.message}</p>
                            </div>
                            </div>
                            <div className="text-right">
                            <span className="text-xl font-black text-white">{alert.distance}</span>
                            <span className="text-xs text-textMuted ml-1">km</span>
                            </div>
                        </div>
                    ))}
                </div>
                )}
            </div>

            {/* UI Overlay: Top Right (Long-Range Radar) */}
            <div className="absolute top-4 right-4 z-[1000] pointer-events-auto">
                <div className="glass-panel p-4 flex flex-col items-end gap-2 shadow-2xl w-64 border-t-2 border-t-primary">
                    <div className="flex items-center gap-2 mb-2 w-full justify-between">
                        <span className="text-xs uppercase tracking-wider text-textMuted font-bold">10KM Radar</span>
                        <Radio size={14} className="text-primary animate-pulse" />
                    </div>
                    
                    <div className="w-full space-y-3">
                        <div className="flex justify-between items-center text-sm">
                            <span className="text-textMuted">Traffic Density</span>
                            <span className={`font-bold ${egoStats.trafficStatus === 'HEAVY' ? 'text-critical' : (egoStats.trafficStatus === 'MODERATE' ? 'text-accent' : 'text-success')}`}>{egoStats.trafficStatus || 'CALCULATING'}</span>
                        </div>
                        
                        <div className="h-2 w-full bg-black/50 rounded-full overflow-hidden flex">
                            <div className="h-full bg-success transition-all duration-500" style={{width: egoStats.trafficStatus === 'CLEAR' ? '100%' : (egoStats.trafficStatus === 'MODERATE' ? '40%' : '10%')}}></div>
                            <div className="h-full bg-accent transition-all duration-500" style={{width: egoStats.trafficStatus === 'MODERATE' ? '60%' : '0%'}}></div>
                            <div className="h-full bg-critical transition-all duration-500" style={{width: egoStats.trafficStatus === 'HEAVY' ? '90%' : '0%'}}></div>
                        </div>

                        <div className="flex justify-between items-center text-xs text-textMuted">
                            <span>Cars tracked:</span>
                            <span className="text-white font-mono">{egoStats.density10km || 0}</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* UI Overlay: Bottom Left (Ego Telemetry) */}
            <div className="absolute bottom-4 left-4 z-[1000] pointer-events-auto">
                <div className="glass-panel p-5 flex flex-col gap-4 shadow-2xl border-b-2 border-b-success">
                    <div className="flex items-center gap-2 pb-2 border-b border-white/10">
                        <Navigation size={16} className="text-success" />
                        <span className="text-xs uppercase tracking-wider font-bold text-white">Driver Telemetry</span>
                    </div>
                    
                    <div className="flex items-center gap-6">
                        <div className="relative w-24 h-24 rounded-full border-4 border-black/40 bg-card/80 flex flex-col items-center justify-center shadow-inner">
                            <svg className="absolute inset-0 w-full h-full transform -rotate-90">
                            <circle cx="50%" cy="50%" r="42%" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="6"></circle>
                            <circle cx="50%" cy="50%" r="42%" fill="none" stroke={myVehicle?.speed > 80 ? '#3b82f6' : '#10b981'} strokeWidth="6" strokeDasharray="250" strokeDashoffset={250 - ((myVehicle?.speed || 0) / 120) * 250} className="transition-all duration-300"></circle>
                            </svg>
                            <span className="text-2xl font-black text-white">{Math.round(myVehicle?.speed || 0)}</span>
                            <span className="text-[10px] text-textMuted uppercase">km/h</span>
                        </div>

                        <div className="space-y-3">
                            <div className="flex items-center gap-2">
                                <Signal size={14} className="text-primary"/>
                                <span className="text-xs text-white">V2X Active</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <ShieldAlert size={14} className="text-success"/>
                                <span className="text-xs text-white">Systems Nominal</span>
                            </div>
                            <div className="text-[10px] text-textMuted font-mono mt-2">
                                LAT: {myVehicle?.lat?.toFixed(5)}<br/>
                                LNG: {myVehicle?.lng?.toFixed(5)}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* UI Overlay: Bottom Right (PiP 360 Camera) */}
            <div className="absolute bottom-4 right-4 z-[1000] pointer-events-auto flex flex-col gap-2">
                <div className="glass-panel overflow-hidden shadow-2xl border border-white/20 w-72">
                    <div className="bg-black/60 px-3 py-2 flex items-center justify-between border-b border-white/10">
                        <div className="flex items-center gap-2">
                            <Camera size={14} className="text-textMain" />
                            <span className="text-xs font-bold tracking-wider uppercase text-white">V2V Photo Feed</span>
                        </div>
                        <div className="flex items-center gap-1">
                            <span className="animate-pulse w-2 h-2 rounded-full bg-critical"></span>
                            <span className="text-[9px] uppercase tracking-wider text-critical font-bold">Live</span>
                        </div>
                    </div>
                    <div className="relative h-44 bg-[#0a0a0a] w-full flex items-center justify-center overflow-hidden">
                        
                        {/* Received Photo Images based on Hazard Status */}
                        {egoStats.cameraStatus === 'ROAD_DAMAGE' && (
                            <img src="https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?auto=format&fit=crop&q=80&w=400" alt="Road damage" className="absolute inset-0 w-full h-full object-cover opacity-60" />
                        )}
                        {egoStats.cameraStatus === 'OBSTACLE_DETECTED' && (
                            <img src="https://images.unsplash.com/photo-1566378246598-5b11a0e486bf?auto=format&fit=crop&q=80&w=400" alt="Traffic" className="absolute inset-0 w-full h-full object-cover opacity-60" />
                        )}
                        {egoStats.cameraStatus === 'NORMAL' && (
                            <div className="absolute inset-0 opacity-20 pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle, transparent 20%, #000 120%)' }}></div>
                        )}

                        {/* Scanline effect */}
                        <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(0,255,0,0.02),rgba(0,0,255,0.06))] bg-[length:100%_4px,3px_100%]"></div>
                        
                        {egoStats.cameraStatus === 'ROAD_DAMAGE' ? (
                        <div className="flex flex-col items-center z-10 animate-pulse bg-black/60 p-2 rounded-lg border border-critical/50">
                            <AlertTriangle size={32} className="text-critical mb-1 drop-shadow-[0_0_10px_rgba(239,68,68,0.8)]" />
                            <span className="text-xs font-bold text-white uppercase tracking-widest text-center">Photo Rcvd:<br/>Road Damage</span>
                        </div>
                        ) : egoStats.cameraStatus === 'OBSTACLE_DETECTED' ? (
                        <div className="flex flex-col items-center z-10 bg-black/60 p-2 rounded-lg border border-accent/50">
                            <ShieldAlert size={32} className="text-accent mb-1" />
                            <span className="text-xs font-bold text-white uppercase tracking-widest text-center">Photo Rcvd:<br/>Traffic jam</span>
                        </div>
                        ) : (
                        <div className="flex flex-col items-center z-10 opacity-50">
                            <Navigation size={24} className="text-success mb-2" />
                            <span className="text-[10px] font-mono text-success tracking-widest">PATH CLEAR</span>
                        </div>
                        )}

                        {/* V2V ID Overlay */}
                        <div className="absolute bottom-2 right-2 bg-black/80 px-2 py-0.5 rounded text-[9px] font-mono text-white/70 border border-white/10 flex items-center gap-1">
                            <Radio size={10} className="text-success" />
                            SRC: {egoStats.frontVehicleId || 'N/A'}
                        </div>
                    </div>
                </div>

                {/* Broadcast Button */}
                <button 
                    onClick={() => {
                        const btn = document.getElementById('broadcast-btn');
                        if (btn) {
                            btn.innerHTML = '<span class="text-xs font-bold">Uploading...</span>';
                            setTimeout(() => {
                                btn.innerHTML = '<span class="text-xs font-bold text-success">Photo Sent to Rear Vehicles</span>';
                                setTimeout(() => {
                                    btn.innerHTML = '<span class="text-xs font-bold">Broadcast View Backward</span>';
                                }, 3000);
                            }, 1000);
                        }
                    }}
                    id="broadcast-btn"
                    className="glass-panel w-full py-2 hover:bg-white/10 transition-colors border border-white/20 shadow-xl flex items-center justify-center gap-2 group"
                >
                    <Camera size={14} className="text-primary group-hover:text-white transition-colors" />
                    <span className="text-xs font-bold tracking-wider uppercase text-white">Broadcast View Backward</span>
                </button>
            </div>
          </>
      )}

    </div>
  );
}
