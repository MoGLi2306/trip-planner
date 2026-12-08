/**
 * A MapLibre map rendered as a 3D globe in space: zoomed out it is a planet
 * with an atmosphere over a starfield (CSS, behind the transparent canvas);
 * zoomed in it becomes a normal flat map. Used by the home screen and the map.
 *
 * Changing the basemap replaces the style, which drops our own layers and
 * the projection, so `onStyle` callbacks re-add them after every style load.
 */
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { basemapStyle, type Basemap } from './basemaps';

export interface Globe {
  map: maplibregl.Map;
  setBasemap(b: Basemap): void;
  /** runs now (if loaded) and after every style change */
  onStyle(fn: () => void): void;
  /** slow spin until the user touches the map */
  spin(on: boolean): void;
  destroy(): void;
}

export function createGlobe(container: HTMLElement, basemap: Basemap, opts: { center?: [number, number]; zoom?: number } = {}): Globe {
  container.classList.add('space');
  const map = new maplibregl.Map({
    container,
    style: basemapStyle(basemap),
    center: opts.center ?? [-60, -15],
    zoom: opts.zoom ?? 1.6,
    attributionControl: { compact: true },
    maxPitch: 70,
  });
  const styleFns: Array<() => void> = [];

  map.on('style.load', () => {
    map.setProjection({ type: 'globe' });
    // atmosphere glow while zoomed out, fading away as the map flattens
    map.setSky({
      'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0],
    });
    styleFns.forEach((fn) => fn());
  });

  // Spin = one long linear easeTo, chained on moveend (MapLibre's own pattern).
  // Moving the center every frame instead keeps the map "moving" forever and
  // the satellite tiles never get drawn: a black globe.
  let spinning = false;
  const spinStep = () => {
    if (!spinning || map.getZoom() > 4) return;
    const c = map.getCenter();
    map.easeTo({ center: [c.lng - 20, c.lat], duration: 12_000, easing: (t) => t });
  };
  map.on('moveend', spinStep);
  const stopSpin = () => {
    spinning = false;
    map.stop();
  };
  map.on('mousedown', stopSpin);
  map.on('touchstart', stopSpin);
  map.on('wheel', stopSpin);

  return {
    map,
    setBasemap(b) {
      map.setStyle(basemapStyle(b));
    },
    onStyle(fn) {
      styleFns.push(fn);
      if (map.isStyleLoaded()) fn();
    },
    spin(on) {
      spinning = on && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (spinning) spinStep();
      else map.stop();
    },
    destroy() {
      spinning = false;
      map.remove();
    },
  };
}

/** Adds (or updates) a dashed route line through the given points. */
export function setRouteLine(map: maplibregl.Map, coords: [number, number][], color = '#f4f5f2'): void {
  const data = { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: coords } };
  const src = map.getSource('route') as maplibregl.GeoJSONSource | undefined;
  if (src) {
    src.setData(data);
    return;
  }
  map.addSource('route', { type: 'geojson', data });
  map.addLayer({
    id: 'route-glow',
    type: 'line',
    source: 'route',
    paint: { 'line-color': color, 'line-width': 8, 'line-opacity': 0.25, 'line-blur': 4 },
  });
  map.addLayer({
    id: 'route',
    type: 'line',
    source: 'route',
    paint: { 'line-color': color, 'line-width': 2.5, 'line-dasharray': [2, 1.5] },
  });
}

export { maplibregl };
