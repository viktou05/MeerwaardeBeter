// Projectie van vermogen en pensioeninkomen. Alles in euro's van vandaag:
// elk rendement wordt eerst verminderd met de inflatie.
import type { Plan } from './types';

export interface Row {
  age: number;
  year: number;
  /** Spaargeld, beleggingen en pensioenpotjes samen. */
  liquid: number;
  /** Vastgoed min openstaande leningen (kan negatief zijn). */
  propertyNet: number;
  property: number;
  debt: number;
}

export interface Projection {
  ageNow: number;
  retireAge: number;
  rows: Row[];
  /** Kapitaal op de pensioendatum, na afhoudingen. */
  capitalAtRetirement: number;
  /** Waarvan afgehouden bij uitkering. */
  payoutTax: number;
  income: { state: number; capital: number; rent: number; loans: number; total: number };
  /** Inkomen min gewenst bedrag, per maand. Negatief = tekort. */
  gap: number;
  /** Extra per maand te beleggen vanaf nu om het tekort te dichten (0 als er geen tekort is). */
  extraSavingMonthly: number;
  /** Leeftijd waarop het kapitaal op is als je je gewenste bedrag uitgeeft. */
  depletedAt?: number;
  /** Leningen waarvan de maandlast de rente niet dekt. */
  neverRepaid: string[];
  loansEndAge?: number;
}

export const realRate = (nominalPct: number, inflationPct: number) => (1 + nominalPct / 100) / (1 + inflationPct / 100) - 1;

/** Vast bedrag per jaar dat je n jaar uit een kapitaal kan halen tot het op is. */
export function annuity(capital: number, rate: number, years: number): number {
  if (years <= 0) return capital;
  if (Math.abs(rate) < 1e-9) return capital / years;
  return (capital * rate) / (1 - Math.pow(1 + rate, -years));
}

interface LoanYear {
  /** Saldo aan het begin van het jaar, in euro's van vandaag. */
  balance: number;
  /** Betalingen in dat jaar, in euro's van vandaag. */
  paid: number;
}

function loanSchedule(balance: number, ratePct: number, monthly: number, years: number, inflationPct: number): { perYear: LoanYear[]; never: boolean } {
  const perYear: LoanYear[] = [];
  let bal = Math.max(0, balance);
  const never = bal > 0 && monthly <= (bal * ratePct) / 100 / 12 + 1e-9;
  for (let t = 0; t <= years; t++) {
    const deflate = Math.pow(1 + inflationPct / 100, t);
    const start = bal;
    let paid = 0;
    for (let m = 0; m < 12 && bal > 0.005; m++) {
      const due = bal * (1 + ratePct / 100 / 12);
      const pay = Math.min(due, Math.max(0, monthly));
      bal = due - pay;
      paid += pay;
    }
    perYear.push({ balance: start / deflate, paid: paid / deflate });
  }
  return { perYear, never };
}

export function project(plan: Plan, nowYear: number, portfolioValue = 0): Projection | null {
  if (!plan.birthYear) return null;
  const ageNow = Math.max(0, nowYear - plan.birthYear);
  const endAge = Math.max(plan.endAge, ageNow + 1);
  const retireAge = Math.min(Math.max(plan.retireAge, ageNow), endAge - 1);
  const span = endAge - ageNow;
  const infl = plan.inflationPct;

  const pots = plan.pots.map((p) => ({ v: p.value, yearly: p.yearly, r: realRate(p.returnPct, infl), tax: p.payoutTaxPct / 100 }));
  if (plan.includePortfolio && portfolioValue > 0) pots.push({ v: portfolioValue, yearly: 0, r: realRate(plan.portfolioReturnPct, infl), tax: 0 });
  const eventPot = { v: 0, yearly: 0, r: realRate(plan.portfolioReturnPct, infl), tax: 0 };
  pots.push(eventPot);

  const loans = plan.loans.map((l) => ({ name: l.name, ...loanSchedule(l.balance, l.ratePct, l.monthly, span, infl) }));
  const rent = plan.properties.reduce((s, p) => s + p.rentMonthly, 0);
  const rAfter = realRate(plan.returnAfterPct, infl);
  const yearsRetired = endAge - retireAge;

  const rows: Row[] = [];
  let capital = 0;
  let capitalAtRetirement = 0;
  let payoutTax = 0;
  let depletedAt: number | undefined;
  let loanAtRetirement = 0;
  let loansEndAge: number | undefined;

  for (let t = 0; t <= span; t++) {
    const age = ageNow + t;
    const retired = age >= retireAge;
    // Eenmalige bedragen: vóór het pensioen belegd aan het portefeuillerendement, erna bij het kapitaal.
    const oneOff = (plan.events ?? []).filter((e) => Math.round(e.age) === age && (t > 0 || e.age >= ageNow)).reduce((sum, e) => sum + e.amount, 0);
    if (oneOff !== 0) {
      if (age > retireAge) capital = Math.max(0, capital + oneOff);
      else eventPot.v += oneOff;
    }
    if (age === retireAge) {
      for (const p of pots) {
        payoutTax += p.v * p.tax;
        capital += p.v * (1 - p.tax);
      }
      capitalAtRetirement = capital;
      loanAtRetirement = loans.reduce((s, l) => s + l.perYear[t].paid, 0) / 12;
    }
    const property = plan.properties.reduce((s, p) => s + p.value * Math.pow(1 + realRate(p.growthPct, infl), t), 0);
    const debt = loans.reduce((s, l) => s + l.perYear[t].balance, 0);
    if (debt <= 0.5 && loansEndAge === undefined && loans.length > 0) loansEndAge = age;
    const liquid = retired ? capital : pots.reduce((s, p) => s + p.v, 0);
    rows.push({ age, year: nowYear + t, liquid, property, debt, propertyNet: property - debt });

    if (retired) {
      const loanPaid = loans.reduce((s, l) => s + l.perYear[t].paid, 0);
      const need = Math.max(0, (plan.wantMonthly - plan.statePension - rent) * 12) + loanPaid;
      const next = capital * (1 + rAfter) - need;
      if (next <= 0 && need > 0 && depletedAt === undefined && age < endAge) depletedAt = age + 1;
      capital = Math.max(0, next);
    } else {
      for (const p of pots) p.v = p.v * (1 + p.r) + p.yearly;
    }
  }

  const fromCapital = annuity(capitalAtRetirement, rAfter, yearsRetired) / 12;
  const total = plan.statePension + rent + fromCapital - loanAtRetirement;
  const gap = total - plan.wantMonthly;

  let extraSavingMonthly = 0;
  if (gap < -0.5) {
    const perEuro = annuity(1, rAfter, yearsRetired);
    const capitalNeeded = (-gap * 12) / perEuro;
    const n = retireAge - ageNow;
    const r = realRate(plan.portfolioReturnPct, infl);
    if (n <= 0) extraSavingMonthly = NaN;
    else {
      // Stortingen op het einde van elk jaar, zoals in de projectie hierboven.
      const fv = Math.abs(r) < 1e-9 ? n : (Math.pow(1 + r, n) - 1) / r;
      extraSavingMonthly = capitalNeeded / fv / 12;
    }
  }

  return {
    ageNow,
    retireAge,
    rows,
    capitalAtRetirement,
    payoutTax,
    income: { state: plan.statePension, capital: fromCapital, rent, loans: loanAtRetirement, total },
    gap,
    extraSavingMonthly,
    depletedAt,
    neverRepaid: loans.filter((l) => l.never).map((l) => l.name),
    loansEndAge,
  };
}

/** Maandbedrag en verschil voor elke pensioenleeftijd in het bereik. */
export function byRetireAge(plan: Plan, nowYear: number, portfolioValue = 0, from = 60, to = 70): { age: number; total: number; gap: number }[] {
  if (!plan.birthYear) return [];
  const ageNow = nowYear - plan.birthYear;
  const out: { age: number; total: number; gap: number }[] = [];
  for (let a = Math.max(from, ageNow); a <= to; a++) {
    const p = project({ ...plan, retireAge: a }, nowYear, portfolioValue);
    if (p) out.push({ age: a, total: p.income.total, gap: p.gap });
  }
  return out;
}
