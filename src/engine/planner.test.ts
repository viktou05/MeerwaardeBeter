import { describe, it, expect } from 'vitest';
import { harvestPlan, gainForQuantity } from './planner';
import { runEngine, holdingsFrom } from './tax';
import { emptyData, type AppData } from './types';

const TODAY = '2026-12-22';

function world(): AppData {
  const d = emptyData();
  d.accounts = [
    { id: 'be', name: 'MeDirect', withholds: true },
    { id: 'cr', name: 'Bitvavo', withholds: false },
  ];
  d.assets = [
    { id: 'etf', name: 'World ETF', type: 'ETF', tobRate: 0.12, currentPrice: 130 },
    { id: 'btc', name: 'Bitcoin', type: 'Crypto', tobRate: 0, currentPrice: 90000 },
    { id: 'dud', name: 'Verliezer', type: 'Aandeel', tobRate: 0.35, currentPrice: 5 },
  ];
  d.startPositions = [
    { id: 's1', accountId: 'be', assetId: 'etf', quantity: 500, value20251231PerUnit: 100 }, // 30 winst per stuk
    { id: 's2', accountId: 'cr', assetId: 'btc', quantity: 0.5, value20251231PerUnit: 80000 }, // 5.000 winst
    { id: 's3', accountId: 'be', assetId: 'dud', quantity: 100, value20251231PerUnit: 10 }, // verlies
  ];
  return d;
}
const plan = (d: AppData) => {
  const e = runEngine(d);
  const y = e.years.find((x) => x.year === 2026)!;
  return { p: harvestPlan(d, holdingsFrom(d, e.lots, TODAY), y.exemptionRemaining, TODAY), y };
};

describe('plan om de vrijstelling op te gebruiken', () => {
  it('verdeelt de vrijstelling over posities, goedkoopste eerst, en blijft eronder', () => {
    const { p } = plan(world());
    expect(p).not.toBeNull();
    // crypto heeft geen beurstaks: die komt eerst en gaat volledig (5.000), de rest komt uit de ETF
    expect(p!.steps[0].holding.assetId).toBe('btc');
    expect(p!.steps[0].gain).toBeCloseTo(5000);
    expect(p!.steps[1].holding.assetId).toBe('etf');
    expect(p!.gain).toBeLessThanOrEqual(10000);
    expect(p!.gain).toBeGreaterThan(9900);
    expect(p!.steps.every((s) => s.holding.assetId !== 'dud')).toBe(true);
  });
  it('rondt aandelen en ETF’s af op hele stuks, naar beneden', () => {
    const { p } = plan(world());
    const etf = p!.steps.find((s) => s.holding.assetId === 'etf')!;
    expect(Number.isInteger(etf.quantity)).toBe(true);
    expect(etf.quantity).toBe(166); // 5.000 / 30 = 166,67
    expect(etf.gain).toBeCloseTo(166 * 30);
  });
  it('na het plan is er geen belasting en schuift er niets meer door', () => {
    const d = world();
    const { p, y } = plan(d);
    expect(y.carriedForward).toBeCloseTo(1000);
    expect(p!.carryLost).toBeCloseTo(1000);
    expect(p!.carryLostValue).toBeCloseTo(100);
    expect(p!.netBenefit).toBeCloseTo(p!.taxSaved - p!.costs - 100);
    const after = runEngine(d, p!.steps.map((s, i) => ({ id: `x${i}`, date: TODAY, type: 'verkoop' as const, accountId: s.holding.accountId, assetId: s.holding.assetId, quantity: s.quantity, amountEUR: s.quantity * s.price }))).years.find((x) => x.year === 2026)!;
    expect(after.taxable).toBe(0);
    expect(after.carriedForward).toBe(0);
  });
  it('meldt wat een Belgische bank inhoudt', () => {
    const { p } = plan(world());
    const etf = p!.steps.find((s) => s.holding.assetId === 'etf')!;
    expect(etf.withheldByBank).toBeCloseTo(etf.gain * 0.1);
    expect(p!.steps.find((s) => s.holding.assetId === 'btc')!.withheldByBank).toBe(0);
  });
  it('geen plan als er geen vrijstelling of geen winst is', () => {
    const d = world();
    const e = runEngine(d);
    expect(harvestPlan(d, holdingsFrom(d, e.lots, TODAY), 0, TODAY)).toBeNull();
    d.assets.forEach((a) => (a.currentPrice = 1));
    const e2 = runEngine(d);
    expect(harvestPlan(d, holdingsFrom(d, e2.lots, TODAY), 10000, TODAY)).toBeNull();
  });
  it('winst voor een aantal stuks volgt FIFO over de aankopen', () => {
    const d = world();
    d.transactions = [{ id: 'k', date: '2026-03-01', type: 'koop', accountId: 'be', assetId: 'etf', quantity: 100, amountEUR: 12000 }];
    const e = runEngine(d);
    const h = holdingsFrom(d, e.lots, TODAY).find((x) => x.assetId === 'etf')!;
    // eerst de 500 van 31/12/2025 (30 winst), dan de 100 van maart (10 winst)
    expect(gainForQuantity(h, 550, 130, TODAY, '2030-12-31')).toBeCloseTo(500 * 30 + 50 * 10);
  });
});
