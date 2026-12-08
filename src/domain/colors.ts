import type { ItemType, Stop, Trip } from './schema';

/** One color per item type: the icon and the calendar dot of every event. */
export const TYPE_META: Record<ItemType, { label: string; color: string }> = {
  flight: { label: 'טיסה', color: '#2d5ba6' },
  bus: { label: 'אוטובוס', color: '#5d4f96' },
  transfer: { label: 'הסעה', color: '#7a5a9c' },
  stay: { label: 'לינה', color: '#1f6e5e' },
  activity: { label: 'פעילות', color: '#bd5a24' },
  tour: { label: 'סיור', color: '#8d6510' },
  food: { label: 'אוכל', color: '#a23b5c' },
  note: { label: 'הערה', color: '#6b7178' },
};

/**
 * Line colors for stops (one per city on the route). Distinct from each
 * other, readable under white text in both themes.
 */
const STOP_PALETTE = [
  '#1f6e5e', '#b4532a', '#2d5ba6', '#a23b5c', '#5e7b22',
  '#0f7a8a', '#946a10', '#6a4c93', '#2f7d4c', '#8a3b2e',
];
/** A stop's color: its own if set, else a stable pick from the palette by order. */
export function stopColor(trip: Trip, stop: Stop): string {
  if (stop.color) return stop.color;
  const idx = trip.stops.findIndex((s) => s.id === stop.id);
  return STOP_PALETTE[(idx < 0 ? 0 : idx) % STOP_PALETTE.length]!;
}
