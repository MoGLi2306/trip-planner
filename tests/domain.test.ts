import { describe, expect, it } from 'vitest';
import sample from '../docs/sample-trip.json';
import { addDays, daysBetween, eachDay, weekday } from '../src/domain/dates';
import { itemsOn, nightsWithoutStay, nowAndNext, phase, stopOn } from '../src/domain/queries';
import { parseTrip } from '../src/domain/schema';
import { parseTripText } from '../src/data/transfer';

const trip = (() => {
  const r = parseTrip(sample);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.trip;
})();

describe('dates', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29'); // leap year
    expect(daysBetween('2026-12-05', '2026-12-20')).toBe(15);
    expect(eachDay('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });
  it('knows the weekday', () => {
    expect(weekday('2026-12-07')).toBe('ב׳'); // Monday
  });
});

describe('schema', () => {
  it('accepts the sample trip', () => {
    expect(trip.items.length).toBeGreaterThan(5);
  });
  it('rejects a broken stop reference and a bad time, with readable errors', () => {
    const bad = structuredClone(sample) as typeof sample;
    bad.items[0]!.stopId = 'nowhere';
    bad.items[1]!.start = '25:00' as never;
    const r = parseTrip(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.join('\n')).toMatch(/nowhere/);
      expect(r.errors.join('\n')).toMatch(/HH:MM/);
    }
  });
  it('reads JSON wrapped in a ChatGPT code fence', () => {
    const r = parseTripText('הנה הטיול:\n```json\n' + JSON.stringify(sample) + '\n```\nבהצלחה!');
    expect(r.ok).toBe(true);
  });
});

describe('queries', () => {
  it('finds the stop on a changeover day as the new one', () => {
    expect(stopOn(trip, '2026-12-07')?.id).toBe('cusco');
    expect(stopOn(trip, '2026-12-06')?.id).toBe('lima');
  });
  it('includes multi-day items on every day they span', () => {
    expect(itemsOn(trip, '2026-12-15').map((i) => i.id)).toContain('t3');
  });
  it('sorts timed items before untimed ones', () => {
    const ids = itemsOn(trip, '2026-12-07').map((i) => i.id);
    expect(ids.indexOf('f2')).toBeLessThan(ids.indexOf('s2'));
  });
  it('finds now and next', () => {
    const { now, next } = nowAndNext(trip, '2026-12-08', '09:00');
    expect(now?.id).toBe('t1');
    expect(next?.id).toBe('t2'); // tomorrow has nothing timed, so the next timed item
  });
  it('flags nights with nowhere to sleep', () => {
    const gaps = nightsWithoutStay(trip, eachDay(trip.startDate, trip.endDate));
    expect(gaps).toContain('2026-12-12'); // night bus, no stay
    expect(gaps).not.toContain('2026-12-08');
  });
  it('knows the trip phase', () => {
    expect(phase(trip, '2026-12-01')).toBe('before');
    expect(phase(trip, '2026-12-10')).toBe('during');
    expect(phase(trip, '2027-01-01')).toBe('after');
  });
});
