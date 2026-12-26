import { describe, expect, it } from 'vitest';
import { emptyData } from '../engine/types';
import type { Holding } from '../engine/tax';
import { emptyPlan } from './types';
import { wealthOf } from './wealth';

describe('vermogen per soort', () => {
  const data = { ...emptyData(), accounts: [{ id: 'a', name: 'MeDirect', withholds: false }], assets: [
    { id: 'x', name: 'ACWI', type: 'ETF' as const, currentPrice: 10 },
    { id: 'y', name: 'BTC', type: 'Crypto' as const },
  ] };
  const h = (assetId: string, q: number, mv?: number): Holding => ({ key: `a|${assetId}`, accountId: 'a', assetId, quantity: q, fiscalBasis: 50, marketValue: mv, hasHistoricalShield: false, lots: [] });
  const plan = { ...emptyPlan(), pots: [{ id: 'p', kind: 'sparen' as const, name: 'Spaarrekening', value: 2000, yearly: 0, returnPct: 1, payoutTaxPct: 0 }], loans: [{ id: 'l', name: 'Lening', balance: 500, ratePct: 3, monthly: 50 }] };

  it('telt spaargeld, posities en leningen', () => {
    const w = wealthOf(plan, data, [h('x', 100, 1000), h('y', 1)]);
    expect(w.financial).toBe(3050);
    expect(w.net).toBe(2550);
    expect(w.byClass.map((c) => c.key)).toEqual(['spaargeld', 'etf', 'crypto']);
    expect(w.unpriced).toBe(1);
    expect(w.items.find((i) => i.assetId === 'y')?.where).toBe('MeDirect');
  });
  it('laat de portefeuille weg als die uitgeschakeld is', () => {
    const w = wealthOf({ ...plan, includePortfolio: false }, data, [h('x', 100, 1000)]);
    expect(w.financial).toBe(2000);
  });

  it('rekent winst tegenover wat je betaalde, en valt terug op 31/12/2025 als de aankoopprijs ontbreekt', () => {
    const lot = (q: number, basis: number, pre2026: boolean, hist?: number) => ({ id: 'l', accountId: 'a', assetId: 'x', acquisitionDate: '2026-02-01', quantityOriginal: q, quantity: q, basisPerUnit: basis, historicalPerUnit: hist, pre2026 });
    const hold = (assetId: string, mv: number | undefined, lots: ReturnType<typeof lot>[]): Holding => ({ key: `a|${assetId}`, accountId: 'a', assetId, quantity: lots.reduce((t, l) => t + l.quantity, 0), fiscalBasis: 0, marketValue: mv, hasHistoricalShield: false, lots });
    const d = { ...data, assets: [...data.assets, { id: 'z', name: 'Aandeel Z', type: 'Aandeel' as const, currentPrice: 5 }] };
    const w = wealthOf({ ...emptyPlan() }, d, [
      // 60 stuks van vóór 2026 (toen 8 waard, zelf 5 betaald) en 40 gekocht in 2026 aan 9: inleg 300 + 360 = 660
      hold('x', 1000, [lot(60, 8, true, 5), lot(40, 9, false)]),
      // van vóór 2026 zonder aankoopprijs: telt vanaf de waarde op 31/12/2025 (10 x 7 = 70), en zakte naar 50
      hold('z', 50, [lot(10, 7, true)]),
      // zonder koers: telt niet mee
      hold('y', undefined, [lot(1, 100, false)]),
    ]);
    const x = w.items.find((i) => i.assetId === 'x')!;
    expect(x).toMatchObject({ cost: 660, gain: 340, costApprox: false });
    const z = w.items.find((i) => i.assetId === 'z')!;
    expect(z).toMatchObject({ cost: 70, gain: -20, costApprox: true });
    expect(w.items.find((i) => i.assetId === 'y')!.gain).toBeUndefined();
    expect(w.invest).toMatchObject({ cost: 730, value: 1050, gain: 320, count: 2, approx: 1 });
    expect(w.invest!.pct).toBeCloseTo((320 / 730) * 100, 6);
    expect(wealthOf({ ...emptyPlan() }, d, []).invest).toBeUndefined();
  });
});
