import { useEffect, useRef, useState } from 'react';

// Leaflet is free and open source. We load it from a CDN the first time a map is shown.
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
let leafletPromise;

function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (!leafletPromise) {
    leafletPromise = new Promise((resolve, reject) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = LEAFLET_CSS;
      document.head.appendChild(css);
      const script = document.createElement('script');
      script.src = LEAFLET_JS;
      script.onload = () => resolve(window.L);
      script.onerror = () => {
        leafletPromise = undefined;
        reject(new Error('Leaflet failed to load'));
      };
      document.body.appendChild(script);
    });
  }
  return leafletPromise;
}

function popupFor(clinic) {
  const box = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = clinic.name;
  box.appendChild(title);
  if (clinic.city) {
    const city = document.createElement('div');
    city.textContent = clinic.city;
    box.appendChild(city);
  }
  const link = document.createElement('a');
  link.href = 'https://www.google.com/maps/dir/?api=1&destination=' + clinic.lat + ',' + clinic.lng;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Get directions';
  box.appendChild(link);
  return box;
}

// clinics: [{ id, name, city, lat, lng, accepts_emergency }]
// me: { lat, lng } or null. radiusKm draws a circle around me. onPick(lat, lng) lets the
// person tap the map to set their own location.
export default function VetMap({ clinics, me, radiusKm, onPick, onSelect, selectedId, kind = 'clinic' }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const pickRef = useRef(onPick);
  const selectRef = useRef(onSelect);
  useEffect(() => {
    pickRef.current = onPick;
    selectRef.current = onSelect;
  });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadLeaflet()
      .then((L) => {
        if (cancelled || !el.current) return;
        // Centre of Sri Lanka until we know better.
        map.current = L.map(el.current).setView([7.8731, 80.7718], 7);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(map.current);
        layer.current = L.layerGroup().addTo(map.current);
        map.current.on('click', (e) => {
          if (pickRef.current) pickRef.current(e.latlng.lat, e.latlng.lng);
        });
        setReady(true);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      setReady(false);
      if (map.current) {
        map.current.remove();
        map.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const L = window.L;
    if (!ready || !map.current || !L) return;
    layer.current.clearLayers();
    const points = [];

    clinics.forEach((c) => {
      const classes = ['pin'];
      if (kind === 'shelter') classes.push('shelter');
      else if (c.accepts_emergency) classes.push('emerg');
      if (selectedId != null && c.id === selectedId) classes.push('selected');
      const icon = L.divIcon({
        className: classes.join(' '),
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      const marker = L.marker([c.lat, c.lng], { icon, title: c.name }).addTo(layer.current);
      if (selectRef.current) marker.on('click', () => selectRef.current(c));
      else marker.bindPopup(popupFor(c));
      points.push([c.lat, c.lng]);
    });

    let bounds = null;
    if (me) {
      const icon = L.divIcon({ className: 'pin me', iconSize: [22, 22], iconAnchor: [11, 11] });
      L.marker([me.lat, me.lng], { icon, title: 'You are here' })
        .bindPopup('You are here')
        .addTo(layer.current);
      points.push([me.lat, me.lng]);
      if (radiusKm) {
        const circle = L.circle([me.lat, me.lng], {
          radius: radiusKm * 1000,
          color: '#0d4a50',
          weight: 2,
          fillColor: '#0d4a50',
          fillOpacity: 0.08,
          interactive: false,
        }).addTo(layer.current);
        bounds = circle.getBounds();
      }
    }

    map.current.invalidateSize();
    if (bounds) map.current.fitBounds(bounds, { padding: [20, 20] });
    else if (points.length === 1) map.current.setView(points[0], 14);
    else if (points.length > 1) map.current.fitBounds(points, { padding: [40, 40], maxZoom: 15 });
  }, [ready, clinics, me, radiusKm, selectedId, kind]);

  if (failed) {
    return <div className="empty"><p>The map could not load. Check your internet connection.</p></div>;
  }
  return <div ref={el} className={'vet-map' + (onPick ? ' pickable' : '')} role="region" aria-label={kind === 'shelter' ? 'Map of shelters' : 'Map of vet clinics'} />;
}
