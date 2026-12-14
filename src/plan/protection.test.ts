import { describe, expect, it } from 'vitest';
import { protection } from './protection';
import { emptyPlan, emptyProtection, type Plan, type Protection } from './types';

const plan = (over: Partial<Plan> = {}): Plan => ({ ...emptyPlan(), birthYear: 1990, inflationPct: 0, returnAfterPct: 0, ...over });
const pr = (over: Partial<Protection> = {}): Protection => ({ ...emptyProtection(), ...over });

describe('arbeidsongeschiktheid', () => {
  it('eerste jaar: 60% van het brutoloon onder het plafond', () => {
    // 2.600 bruto per maand = 100 per dag; 60% = 60 per dag x 26
    const r = protection(plan(), pr({ grossMonthly: 2600, needDisabled: 2000 }), 0);
    expect(r.year1.benefit).toBeCloseTo(1560);
    expect(r.year1.gap).toBeCloseTo(-440);
  });
  it('eerste jaar: begrensd op het maximum per dag', () => {
    const r = protection(plan(), pr({ grossMonthly: 8000 }), 0);
    expect(r.year1.benefit).toBeCloseTo(113.62 * 26);
  });
  it('na een jaar hangt het percentage en het maximum af van de gezinssituatie', () => {
    expect(protection(plan(), pr({ grossMonthly: 2600, family: 'gezinslast' }), 0).later.benefit).toBeCloseTo(65 * 26);
    expect(protection(plan(), pr({ grossMonthly: 2600, family: 'samenwonend' }), 0).later.benefit).toBeCloseTo(40 * 26);
    expect(protection(plan(), pr({ grossMonthly: 9000, family: 'alleenstaand' }), 0).later.benefit).toBeCloseTo(104.28 * 26);
  });
  it('telt verzekering en partner mee en laat eigen cijfers voorgaan', () => {
    const r = protection(plan(), pr({ grossMonthly: 2600, insuredDisability: 500, partnerIncome: 1800, ownBenefitYear1: 1700, needDisabled: 4200 }), 0);
    expect(r.year1.total).toBeCloseTo(4000);
    expect(r.year1.gap).toBeCloseTo(-200);
    expect(protection(plan(), pr({ employee: false, grossMonthly: 2600 }), 0).year1.benefit).toBe(0);
  });
});

describe('overlijden', () => {
  it('spreidt het vrije kapitaal over de gekozen jaren', () => {
    const r = protection(plan(), pr({ deathCover: 100000, years: 20, needSurvivors: 1500, survivorPension: 600 }), 20000);
    expect(r.death.capital).toBeCloseTo(120000);
    expect(r.death.fromCapital).toBeCloseTo(500);
    expect(r.death.gap).toBeCloseTo(-400);
    // 400 x 12 x 20
    expect(r.death.extraCover).toBeCloseTo(96000);
  });
  it('trekt leningen af die niet door een schuldsaldoverzekering gedekt zijn', () => {
    const p = plan({ loans: [{ id: 'l', name: 'k', balance: 200000, ratePct: 3, monthly: 1000 }] });
    expect(protection(p, pr({ loansCoveredPct: 100 }), 50000).death.capital).toBeCloseTo(50000);
    const half = protection(p, pr({ loansCoveredPct: 50, needSurvivors: 1000, years: 10 }), 50000).death;
    expect(half.uncoveredLoans).toBeCloseTo(100000);
    expect(half.capital).toBeCloseTo(-50000);
    expect(half.fromCapital).toBe(0);
    // 1000 x 12 x 10 voor het inkomen + 50.000 om de lening af te lossen
    expect(half.extraCover).toBeCloseTo(170000);
  });
  it('geen extra dekking nodig zonder tekort', () => {
    expect(protection(plan(), pr({ partnerIncome: 3000, needSurvivors: 2500 }), 0).death.extraCover).toBe(0);
  });
});
