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
});
