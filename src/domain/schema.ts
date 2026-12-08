/**
 * The trip data model, and the single source of truth for its shape.
 * Everything that enters the app (the edit forms, a backup file, a share link)
 * passes through `parseTrip`, so the views can trust the data.
 *
 * Dates are local calendar dates ("2027-02-14") and times are local wall-clock
 * times ("08:30") at the place where they happen. No Date objects and no
 * timezones are stored: a 06:00 bus in Cusco is 06:00 on the ticket.
 */
import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'תאריך בפורמט YYYY-MM-DD');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'שעה בפורמט HH:MM');

export const ITEM_TYPES = [
  'flight',
  'bus',
  'transfer',
  'stay',
  'activity',
  'tour',
  'food',
  'note',
] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export const PlaceSchema = z.object({
  name: z.string().min(1),
  address: z.string().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  /** true once the user confirmed the pin on the map (not just a geocoder guess). */
  verified: z.boolean().default(false),
});
export type Place = z.infer<typeof PlaceSchema>;

/** A stay in one city or area: the colored band in the calendar. */
export const StopSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  country: z.string().min(1),
  from: isoDate,
  to: isoDate,
  place: PlaceSchema.optional(),
  color: z.string().optional(),
});
export type Stop = z.infer<typeof StopSchema>;

export const CostSchema = z.object({
  amount: z.number().nonnegative(),
  currency: z.string().length(3),
  paid: z.boolean().default(false),
});

/** One thing that happens: a flight, a night, a tour, a reservation. */
export const ItemSchema = z.object({
  id: z.string().min(1),
  type: z.enum(ITEM_TYPES),
  title: z.string().min(1),
  date: isoDate,
  /** last day, for multi-day items such as a 4-day trek or a hotel. */
  endDate: isoDate.optional(),
  start: hhmm.optional(),
  end: hhmm.optional(),
  stopId: z.string().optional(),
  place: PlaceSchema.optional(),
  /** where a flight / bus arrives. */
  to: PlaceSchema.optional(),
  confirmation: z.string().optional(),
  link: z.string().url().optional(),
  notes: z.string().optional(),
  cost: CostSchema.optional(),
  booked: z.boolean().default(false),
});
export type Item = z.infer<typeof ItemSchema>;

export const TripSchema = z
  .object({
    schemaVersion: z.literal(1).default(1),
    id: z.string().min(1),
    name: z.string().min(1),
    startDate: isoDate,
    endDate: isoDate,
    homeCurrency: z.string().length(3).default('ILS'),
    stops: z.array(StopSchema).default([]),
    items: z.array(ItemSchema).default([]),
    updatedAt: z.string().optional(),
  })
  .superRefine((trip, ctx) => {
    if (trip.endDate < trip.startDate) {
      ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'סוף הטיול לפני ההתחלה' });
    }
    const stopIds = new Set(trip.stops.map((s) => s.id));
    trip.stops.forEach((s, i) => {
      if (s.to < s.from) {
        ctx.addIssue({ code: 'custom', path: ['stops', i, 'to'], message: `"${s.name}": סוף לפני התחלה` });
      }
    });
    trip.items.forEach((it, i) => {
      if (it.stopId && !stopIds.has(it.stopId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['items', i, 'stopId'],
          message: `"${it.title}": עצירה "${it.stopId}" לא קיימת`,
        });
      }
      if (it.endDate && it.endDate < it.date) {
        ctx.addIssue({ code: 'custom', path: ['items', i, 'endDate'], message: `"${it.title}": סוף לפני התחלה` });
      }
    });
  });
export type Trip = z.infer<typeof TripSchema>;

export type ParseResult = { ok: true; trip: Trip } | { ok: false; errors: string[] };

export function parseTrip(input: unknown): ParseResult {
  const res = TripSchema.safeParse(input);
  if (res.success) return { ok: true, trip: res.data };
  return {
    ok: false,
    errors: res.error.issues.map((i) => `${i.path.join('.') || 'trip'}: ${i.message}`),
  };
}
