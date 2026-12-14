import { describe, expect, it } from 'vitest';
import { annuity, project, realRate } from './engine';
import { emptyPlan, type Plan } from './types';

const base = (over: Partial<Plan> = {}): Plan => ({ ...emptyPlan(), birthYear: 1986, inflationPct: 0, returnAfterPct: 0, includePortfolio: false, ...over });

describe('hulpfuncties', () => {
  it('rekent reëel rendement', () => {
    expect(realRate(2, 2)).toBeCloseTo(0);
    expect(realRate(6, 2)).toBeCloseTo(0.0392, 4);
  });
  it('annuïteit zonder rendement is kapitaal gedeeld door jaren', () => {
    expect(annuity(230000, 0, 23)).toBeCloseTo(10000);
  });
  it('annuïteit met rendement put het kapitaal exact uit', () => {
    let c = 100000;
    const a = annuity(c, 0.03, 20);
    for (let i = 0; i < 20; i++) c = c * 1.03 - a;
    expect(c).toBeCloseTo(0, 4);
  });
});

describe('project', () => {
  it('geeft niets zonder geboortejaar', () => {
    expect(project(emptyPlan(), 2026)).toBeNull();
  });

  it('laat een potje groeien met stortingen tot het pensioen', () => {
    const p = project(base({ pots: [{ id: 'a', kind: 'sparen', name: 's', value: 10000, yearly: 1000, returnPct: 0, payoutTaxPct: 0 }] }), 2026)!;
    expect(p.ageNow).toBe(40);
    // 27 jaar x 1000 + 10000
    expect(p.capitalAtRetirement).toBeCloseTo(37000);
    expect(p.income.capital).toBeCloseTo(37000 / 23 / 12);
  });

  it('houdt belasting in bij uitkering', () => {
    const p = project(base({ pots: [{ id: 'a', kind: 'groepsverzekering', name: 'g', value: 100000, yearly: 0, returnPct: 0, payoutTaxPct: 20 }] }), 2026)!;
    expect(p.capitalAtRetirement).toBeCloseTo(80000);
    expect(p.payoutTax).toBeCloseTo(20000);
  });

  it('berekent tekort en wat je extra moet sparen', () => {
    const p = project(base({ wantMonthly: 2000, statePension: 1500, portfolioReturnPct: 0 }), 2026)!;
    expect(p.gap).toBeCloseTo(-500);
    // nodig: 500 x 12 x 23 jaar = 138000, gespreid over 27 jaar
    expect(p.extraSavingMonthly).toBeCloseTo(138000 / 27 / 12);
    const check = project(base({ wantMonthly: 2000, statePension: 1500, pots: [{ id: 'x', kind: 'beleggen', name: 'x', value: 0, yearly: p.extraSavingMonthly * 12, returnPct: 0, payoutTaxPct: 0 }] }), 2026)!;
    expect(check.gap).toBeCloseTo(0, 6);
  });

  it('extra sparen klopt ook met rendement en inflatie', () => {
    const plan = base({ wantMonthly: 2400, statePension: 1500, inflationPct: 2, returnAfterPct: 3, portfolioReturnPct: 6 });
    const p = project(plan, 2026)!;
    const check = project({ ...plan, pots: [{ id: 'x', kind: 'beleggen', name: 'x', value: 0, yearly: p.extraSavingMonthly * 12, returnPct: 6, payoutTaxPct: 0 }] }, 2026)!;
    expect(check.gap).toBeCloseTo(0, 4);
  });

  it('put het kapitaal uit als je meer uitgeeft dan haalbaar', () => {
    const p = project(base({ wantMonthly: 2000, statePension: 1000, pots: [{ id: 'a', kind: 'sparen', name: 's', value: 120000, yearly: 0, returnPct: 0, payoutTaxPct: 0 }] }), 2026)!;
    // 12000 per jaar uit 120000: op na 10 jaar
    expect(p.depletedAt).toBe(77);
    expect(p.rows[p.rows.length - 1].liquid).toBe(0);
  });

  it('raakt niet uitgeput als het inkomen volstaat', () => {
    const p = project(base({ wantMonthly: 1500, statePension: 1500, pots: [{ id: 'a', kind: 'sparen', name: 's', value: 50000, yearly: 0, returnPct: 0, payoutTaxPct: 0 }] }), 2026)!;
    expect(p.depletedAt).toBeUndefined();
    expect(p.gap).toBeGreaterThan(0);
  });

  it('lost een lening af en telt huur mee', () => {
    const p = project(
      base({
        properties: [{ id: 'h', name: 'huis', value: 300000, growthPct: 0, rentMonthly: 700 }],
        loans: [{ id: 'l', name: 'krediet', balance: 120000, ratePct: 0, monthly: 1000 }],
      }),
      2026,
    )!;
    expect(p.rows[0].propertyNet).toBeCloseTo(180000);
    expect(p.rows[5].debt).toBeCloseTo(60000);
    expect(p.loansEndAge).toBe(50);
    expect(p.income.rent).toBe(700);
    expect(p.income.loans).toBe(0);
  });

  it('meldt een lening die nooit afbetaald raakt', () => {
    const p = project(base({ loans: [{ id: 'l', name: 'bullet', balance: 100000, ratePct: 4, monthly: 300 }] }), 2026)!;
    expect(p.neverRepaid).toEqual(['bullet']);
  });

  it('telt de portefeuille uit Meerwaardebelasting mee als dat aanstaat', () => {
    const on = project(base({ includePortfolio: true, portfolioReturnPct: 0 }), 2026, 50000)!;
    const off = project(base(), 2026, 50000)!;
    expect(on.capitalAtRetirement).toBeCloseTo(50000);
    expect(off.capitalAtRetirement).toBe(0);
  });

  it('werkt als je al met pensioen bent', () => {
    const p = project(base({ birthYear: 1950, statePension: 1800, wantMonthly: 1800 }), 2026)!;
    expect(p.retireAge).toBe(76);
    expect(p.gap).toBeCloseTo(0);
  });
});
