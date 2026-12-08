import { describe, expect, it } from 'vitest';
import sample from '../docs/sample-trip.json';
import { editTripInfo, newTrip, nextStopDates, removeStop, upsertItem, upsertStop } from '../src/domain/edit';
import { parseTrip, type Trip } from '../src/domain/schema';

const base = (): Trip => {
  const r = parseTrip(structuredClone(sample));
  if (!r.ok) throw new Error('sample invalid');
  return r.trip;
};
const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return (r as unknown as { trip: Trip }).trip;
};

describe('editing a trip in the app', () => {
  it('creates a new empty trip and rejects bad input', () => {
    const t = ok(newTrip('t1', ' פטגוניה ', '2027-03-01', '2027-03-10'));
    expect(t).toMatchObject({ id: 't1', name: 'פטגוניה', stops: [], items: [] });
    expect(newTrip('t2', '', '2027-03-01', '2027-03-10').ok).toBe(false);
    expect(newTrip('t3', 'x', '2027-03-10', '2027-03-01').ok).toBe(false);
  });

  it('adds a city after the last one, links items by date, and grows the trip dates', () => {
    const t0 = ok(newTrip('t', 'x', '2027-03-01', '2027-03-10'));
    const t1 = ok(upsertItem(t0, { id: 'i1', type: 'activity', title: 'סיור', date: '2027-03-05', booked: false }));
    expect(t1.items[0]!.stopId).toBeUndefined();
    const t2 = ok(upsertStop(t1, { id: 's1', name: 'Cusco', country: 'Peru', from: '2027-03-03', to: '2027-03-12' }));
    expect(t2.items[0]!.stopId).toBe('s1');
    expect(t2.endDate).toBe('2027-03-12'); // grew to cover the city
    expect(nextStopDates(t2)).toEqual({ from: '2027-03-12', to: '2027-03-12' });
  });

  it('moving an item to another date re-picks its city; removing a city unlinks its items', () => {
    const t = base();
    const a1 = t.items.find((i) => i.id === 'a1')!;
    const later = t.stops.find((s) => s.id !== a1.stopId && s.from > a1.date)!;
    const moved = ok(upsertItem(t, { ...a1, date: later.from }));
    expect(moved.items.find((i) => i.id === 'a1')!.stopId).toBe(later.id);

    const gone = ok(removeStop(t, a1.stopId!));
    expect(gone.stops.some((s) => s.id === a1.stopId)).toBe(false);
    expect(gone.items.every((i) => i.stopId !== a1.stopId)).toBe(true);
  });

  it('will not shrink the trip dates past its cities and items', () => {
    const t = base();
    expect(editTripInfo(t, t.name, addOne(t.startDate), t.endDate).ok).toBe(false);
    expect(ok(editTripInfo(t, 'שם חדש', t.startDate, t.endDate)).name).toBe('שם חדש');
  });

  it('rejects an end time before the start time on a one-day item', () => {
    const t = base();
    expect(upsertItem(t, { id: 'z', type: 'food', title: 'ארוחה', date: t.startDate, start: '20:00', end: '19:00', booked: false }).ok).toBe(false);
  });
});

function addOne(d: string): string {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
}
