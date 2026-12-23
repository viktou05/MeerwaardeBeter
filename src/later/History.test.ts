import { describe, expect, it } from 'vitest';
import { historyPoints, inRange, thinSnapshots } from './History';

const snap = (date: string, liquid = 100) => ({ date, liquid, property: 50, debt: 20 });

describe('geschiedenis van je vermogen', () => {
  it('zet de vastgelegde standen om en sluit af met de stand van nu', () => {
    const pts = historyPoints([snap('2026-10-01', 100), snap('2026-11-01', 150), snap('2026-12-23', 999)], '2026-12-23', 400, 300);
    expect(pts.map((p) => p.date)).toEqual(['2026-10-01', '2026-11-01', '2026-12-23']);
    expect(pts[0]).toMatchObject({ net: 130, financial: 100 });
    // de stand van vandaag komt uit de app zelf, niet uit wat er vanochtend genoteerd werd
    expect(pts[2]).toMatchObject({ net: 400, financial: 300 });
  });
  it('houdt de laatste 90 dagen per dag bij en daarvoor één stand per week, met behoud van het begin', () => {
    const all = [];
    for (let i = 0; i < 400; i++) all.push(snap(new Date(Date.UTC(2025, 10, 19) + i * 864e5).toISOString().slice(0, 10)));
    const today = all[all.length - 1].date;
    const kept = thinSnapshots(all, today);
    expect(kept[0].date).toBe(all[0].date);
    expect(kept[kept.length - 1].date).toBe(today);
    const recent = kept.filter((s) => s.date >= new Date(new Date(today).getTime() - 90 * 864e5).toISOString().slice(0, 10));
    expect(recent.length).toBe(91);
    const older = kept.length - recent.length;
    expect(older).toBeGreaterThan(40);
    expect(older).toBeLessThan(48);
    // nog eens uitdunnen verandert niets
    expect(thinSnapshots(kept, today)).toEqual(kept);
  });
  it('toont per periode de juiste punten en begint de lijn op de stand van voor de periode', () => {
    const pt = (date: string, net: number) => ({ date, net, financial: net });
    const all = [pt('2021-06-01', 10), pt('2025-11-01', 50), pt('2026-12-01', 80), pt('2026-12-20', 90), pt('2026-12-23', 100)];
    const today = '2026-12-23';
    expect(inRange(all, 'alles', today)).toEqual(all);
    expect(inRange(all, '1w', today).map((p) => [p.date, p.net])).toEqual([['2026-12-16', 80], ['2026-12-20', 90], ['2026-12-23', 100]]);
    expect(inRange(all, '1m', today).map((p) => [p.date, p.net])).toEqual([['2026-11-23', 50], ['2026-12-01', 80], ['2026-12-20', 90], ['2026-12-23', 100]]);
    expect(inRange(all, '1j', today).map((p) => p.net)).toEqual([50, 80, 90, 100]);
    expect(inRange(all, '5j', today)[0]).toEqual(pt('2021-12-23', 10));
    // korter dan de gekozen periode in gebruik: gewoon alles
    expect(inRange(all.slice(2), '1j', today)).toEqual(all.slice(2));
  });
});
