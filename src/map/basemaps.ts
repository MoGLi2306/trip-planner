/**
 * The three map looks, as in Yarigo: satellite (default), dark, light.
 * All free with no API key. Satellite = Esri World Imagery + Esri place labels.
 */
import type { StyleSpecification } from 'maplibre-gl';

export type Basemap = 'satellite' | 'dark' | 'light';

export const BASEMAP_LABELS: Record<Basemap, string> = {
  satellite: 'לוויין',
  dark: 'כהה',
  light: 'בהיר',
};

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';

const SATELLITE: StyleSpecification = {
  version: 8,
  sources: {
    sat: {
      type: 'raster',
      tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Tiles © Esri — Esri, Maxar, Earthstar Geographics',
    },
    labels: {
      type: 'raster',
      tiles: [`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`],
      tileSize: 256,
      maxzoom: 19,
    },
  },
  layers: [
    { id: 'sat', type: 'raster', source: 'sat' },
    { id: 'labels', type: 'raster', source: 'labels' },
  ],
};

export function basemapStyle(b: Basemap): StyleSpecification | string {
  switch (b) {
    case 'satellite': return SATELLITE;
    case 'dark': return 'https://tiles.openfreemap.org/styles/dark';
    case 'light': return 'https://tiles.openfreemap.org/styles/liberty';
  }
}

const KEY = 'trip-planner.basemap';
export const savedBasemap = (): Basemap => {
  const v = localStorage.getItem(KEY);
  return v === 'dark' || v === 'light' ? v : 'satellite';
};
export const saveBasemap = (b: Basemap) => localStorage.setItem(KEY, b);

