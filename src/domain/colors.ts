import type { ItemType, Stop, Trip } from './schema';

/** One color per item type: the dot/strip on every event, everywhere. */
export const TYPE_META: Record<ItemType, { label: string; icon: string; color: string }> = {
  flight: { label: 'טיסה', icon: '✈️', color: '#2563eb' },
  bus: { label: 'אוטובוס', icon: '🚌', color: '#7c3aed' },
  transfer: { label: 'הסעה', icon: '🚐', color: '#9333ea' },
  stay: { label: 'לינה', icon: '🛏️', color: '#0d9488' },
  activity: { label: 'פעילות', icon: '🥾', color: '#ea580c' },
  tour: { label: 'סיור', icon: '🧭', color: '#d97706' },
  food: { label: 'אוכל', icon: '🍽️', color: '#db2777' },
  note: { label: 'הערה', icon: '📝', color: '#64748b' },
};

/**
 * Palette for stops (city bands). Chosen to stay distinct from each other,
 * readable under white text, and different from the type colors above.
 */
const STOP_PALETTE = [
  '#0f766e', '#b45309', '#1d4ed8', '#be123c', '#4d7c0f',
  '#7e22ce', '#0369a1', '#a16207', '#15803d', '#c2410c',
];

/** A stop's color: its own if set, else a stable pick from the palette by order. */
export function stopColor(trip: Trip, stop: Stop): string {
  if (stop.color) return stop.color;
  const idx = trip.stops.findIndex((s) => s.id === stop.id);
  return STOP_PALETTE[(idx < 0 ? 0 : idx) % STOP_PALETTE.length]!;
}
