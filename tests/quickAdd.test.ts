import { describe, expect, it } from 'vitest';
import sample from '../docs/sample-trip.json';
import { parseTrip } from '../src/domain/schema';
import { parseQuickAdd } from '../src/domain/quickAdd';
import { emptyRuns } from '../src/domain/queries';
import { eachDay } from '../src/domain/dates';

const r = parseTrip(sample);
if (!r.ok) throw new Error('sample');
const trip = r.trip;
const id = () => 'x1';

describe('quick add', () => {
  it('reads a dinner with a time', () => {
    const it = parseQuickAdd('ארוחת ערב 20:00', trip, '2026-12-08', id)!;
    expect(it).toMatchObject({ type: 'food', title: 'ארוחת ערב', start: '20:00', date: '2026-12-08', stopId: 'cusco' });
    expect(it.end).toBeUndefined();
  });
  it('reads a time range and a place, pads the hour', () => {
    const it = parseQuickAdd('סיור בעיר העתיקה 9:30-12:00 @ Plaza de Armas', trip, '2026-12-09', id)!;
    expect(it).toMatchObject({ type: 'tour', title: 'סיור בעיר העתיקה', start: '09:30', end: '12:00' });
    expect(it.place?.name).toBe('Plaza de Armas');
  });
  it('defaults to activity, keeps text without a time', () => {
    expect(parseQuickAdd('רפטינג', trip, '2026-12-09', id)).toMatchObject({ type: 'activity', title: 'רפטינג' });
  });
  it('does not take a non-time number as a time', () => {
    const it = parseQuickAdd('שוק 24:99', trip, '2026-12-09', id)!;
    expect(it.start).toBeUndefined();
  });
  it('rejects empty input', () => {
    expect(parseQuickAdd('   ', trip, '2026-12-09', id)).toBeNull();
  });
  it('produces an item that passes the schema', () => {
    const it = parseQuickAdd('טיסה 06:40 @ Lima', trip, '2026-12-07', id)!;
    expect(parseTrip({ ...trip, items: [...trip.items, it] }).ok).toBe(true);
  });
});

describe('empty-day runs', () => {
  it('groups consecutive days without items', () => {
    const t = { ...trip, items: trip.items.filter((i) => i.date <= '2026-12-07' && (i.endDate ?? i.date) <= '2026-12-07') };
    const runs = emptyRuns(t, eachDay(t.startDate, t.endDate));
    expect(runs[0]).toEqual({ kind: 'day', date: '2026-12-05' });
    expect(runs.find((r) => r.kind === 'empty')).toEqual({ kind: 'empty', from: '2026-12-08', to: '2026-12-20', count: 13 });
  });
  it('keeps a single empty day as a day', () => {
    const t = { ...trip, items: trip.items.filter((i) => i.id !== 'a1') }; // 6.12 has the stay only... still has items
    const runs = emptyRuns(t, ['2026-12-05', '2026-12-06']);
    expect(runs.every((r) => r.kind === 'day')).toBe(true);
  });
});
