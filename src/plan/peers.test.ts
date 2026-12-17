import { describe, expect, it } from 'vitest';
import { groupFor, peerHeadline, placeIn } from './peers';

describe('vergelijking met leeftijdsgenoten', () => {
  it('kiest de leeftijdsgroep', () => {
    expect(groupFor(21).label).toBe('16 tot 34 jaar');
    expect(groupFor(40).label).toBe('35 tot 44 jaar');
    expect(groupFor(90).label).toBe('75 jaar of ouder');
  });
  it('legt het midden op 50', () => {
    const g = groupFor(21);
    const r = placeIn(12.7 * 1.2 * 1000, 'fin', g);
    expect(r.pct).toBeCloseTo(50, 5);
    expect(r.p50).toBeCloseTo(15240, 0);
    expect(r.p25).toBeLessThan(r.p50);
    expect(r.p75).toBeGreaterThan(r.p50);
  });
  it('loopt op met het bedrag en blijft tussen 0 en 100', () => {
    const g = groupFor(30);
    const vals = [-5000, 0, 100, 1000, 20000, 80000, 300000, 5e6].map((v) => placeIn(v, 'net', g).pct);
    for (let i = 1; i < vals.length; i++) expect(vals[i]).toBeGreaterThanOrEqual(vals[i - 1]);
    expect(vals[0]).toBe(0);
    expect(vals[vals.length - 1]).toBeLessThan(100);
  });
  it('zegt het in gewone woorden', () => {
    expect(peerHeadline(56)).toBe('55 van de 100 hebben minder dan jij');
    expect(peerHeadline(1)).toBe('Bijna iedereen heeft meer dan jij');
    expect(peerHeadline(99)).toBe('Bijna niemand heeft meer dan jij');
  });
});
