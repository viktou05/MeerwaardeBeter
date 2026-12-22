// Wat er per maand binnenkomt als je niet meer kan werken of overlijdt.
// Bedragen RIZIV voor werknemers, geldig vanaf 1 september 2026 (zesdagenweek).
import { annuity, realRate } from './engine';
import type { Family, Plan, Protection } from './types';

export const RIZIV = {
  /** Eerste jaar: 60% van het begrensde brutoloon. */
  year1Rate: 0.6,
  year1MaxDay: 113.62,
  /** Na één jaar (invaliditeit): 65, 55 of 40% volgens gezinssituatie (RIZIV). Maxima = percentage x loongrens per dag vanaf 1/9/2026. */
  laterRate: { gezinslast: 0.65, alleenstaand: 0.55, samenwonend: 0.4 } as Record<Family, number>,
  laterMaxDay: { gezinslast: 122.95, alleenstaand: 104.28, samenwonend: 76.21 } as Record<Family, number>,
  daysPerMonth: 26,
  daysPerYear: 312,
};

export interface DisabilityResult {
  benefit: number;
  insured: number;
  partner: number;
  total: number;
  need: number;
  gap: number;
}

function disabilityAt(pr: Protection, later: boolean): DisabilityResult {
  const dayWage = (pr.grossMonthly * 12) / RIZIV.daysPerYear;
  const computed = !pr.employee
    ? 0
    : later
      ? Math.min(dayWage * RIZIV.laterRate[pr.family], RIZIV.laterMaxDay[pr.family]) * RIZIV.daysPerMonth
      : Math.min(dayWage * RIZIV.year1Rate, RIZIV.year1MaxDay) * RIZIV.daysPerMonth;
  const own = later ? pr.ownBenefitLater : pr.ownBenefitYear1;
  const benefit = own ?? computed;
  const total = benefit + pr.insuredDisability + pr.partnerIncome;
  return { benefit, insured: pr.insuredDisability, partner: pr.partnerIncome, total, need: pr.needDisabled, gap: total - pr.needDisabled };
}

export interface DeathResult {
  /** Vrij kapitaal: spaargeld en beleggingen + overlijdensdekking − leningen die niet verzekerd zijn. */
  capital: number;
  uncoveredLoans: number;
  fromCapital: number;
  pension: number;
  partner: number;
  total: number;
  need: number;
  gap: number;
  /** Extra overlijdensdekking die het tekort dicht (0 als er geen tekort is). */
  extraCover: number;
}

export function protection(plan: Plan, pr: Protection, liquidNow: number): { year1: DisabilityResult; later: DisabilityResult; death: DeathResult } {
  const debt = plan.loans.reduce((s, l) => s + l.balance, 0);
  const uncoveredLoans = debt * (1 - Math.min(100, Math.max(0, pr.loansCoveredPct)) / 100);
  const capital = liquidNow + pr.deathCover - uncoveredLoans;
  const r = realRate(plan.returnAfterPct, plan.inflationPct);
  const years = Math.max(1, pr.years);
  const perEuro = annuity(1, r, years) / 12;
  const fromCapital = Math.max(0, capital) * perEuro;
  const total = fromCapital + pr.survivorPension + pr.partnerIncome;
  const gap = total - pr.needSurvivors;
  return {
    year1: disabilityAt(pr, false),
    later: disabilityAt(pr, true),
    death: { capital, uncoveredLoans, fromCapital, pension: pr.survivorPension, partner: pr.partnerIncome, total, need: pr.needSurvivors, gap, extraCover: gap < -0.5 ? -gap / perEuro + Math.max(0, -capital) : 0 },
  };
}
