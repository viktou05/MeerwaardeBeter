// Projectie van vermogen en pensioeninkomen. Alles in euro's van vandaag:
// elk rendement wordt eerst verminderd met de inflatie.
import { PORTFOLIO_VOL, VOLATILITY, type Plan } from './types';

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

/**
 * @param shock per jaar een standaardnormale trekking; leeg = het verwachte rendement elk jaar.
 */
export function project(plan: Plan, nowYear: number, portfolioValue = 0, shock?: number[]): Projection | null {
  if (!plan.birthYear) return null;
  const ageNow = Math.max(0, nowYear - plan.birthYear);
  const endAge = Math.max(plan.endAge, ageNow + 1);
  const retireAge = Math.min(Math.max(plan.retireAge, ageNow), endAge - 1);
  const span = endAge - ageNow;
  const infl = plan.inflationPct;

  const pots = plan.pots.map((p) => ({ v: p.value, yearly: p.yearly, r: realRate(p.returnPct, infl), tax: p.payoutTaxPct / 100, vol: VOLATILITY[p.kind] / 100 }));
  if (plan.includePortfolio && portfolioValue > 0) pots.push({ v: portfolioValue, yearly: 0, r: realRate(plan.portfolioReturnPct, infl), tax: 0, vol: PORTFOLIO_VOL / 100 });
  const eventPot = { v: 0, yearly: 0, r: realRate(plan.portfolioReturnPct, infl), tax: 0, vol: PORTFOLIO_VOL / 100 };
  const volAfter = (plan.volAfterPct ?? 0) / 100;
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
      const z = shock?.[t] ?? 0;
      const next = capital * (1 + Math.max(-0.95, rAfter + volAfter * z)) - need;
      if (next <= 0 && need > 0 && depletedAt === undefined && age < endAge) depletedAt = age + 1;
      capital = Math.max(0, next);
    } else {
      const z = shock?.[t] ?? 0;
      for (const p of pots) p.v = p.v * (1 + Math.max(-0.95, p.r + p.vol * z)) + p.yearly;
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

/** Kleine, herhaalbare toevalsgenerator, zodat dezelfde invoer dezelfde slaagkans geeft. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Box-Muller
  return () => Math.sqrt(-2 * Math.log(Math.max(u(), 1e-12))) * Math.cos(2 * Math.PI * u());
}

export interface Simulation {
  runs: number;
  /** Aandeel van de beursverlopen waarin het kapitaal meegaat tot de eindleeftijd (0..1). */
  success: number;
  /** Per leeftijd het slechte (10%), middelste en goede (90%) verloop van het kapitaal. */
  band: { age: number; p10: number; p50: number; p90: number }[];
}

/** De toevallige jaren hangen enkel af van het aantal jaren, dus ze blijven bewaard: verschuif je een knop, dan hoeven ze niet opnieuw. */
const shockCache = new Map<string, Float64Array>();
function shocksFor(n: number, runs: number, seed: number): Float64Array {
  const k = `${n}|${runs}|${seed}`;
  let z = shockCache.get(k);
  if (!z) {
    const next = rng(seed);
    z = new Float64Array(n * runs);
    for (let i = 0; i < z.length; i++) z[i] = next();
    if (shockCache.size > 20) shockCache.clear();
    shockCache.set(k, z);
  }
  return z;
}

/**
 * Speelt het plan af met toevallige jaarrendementen rond het verwachte rendement.
 * Zelfde rekenregels als project(), maar wat in elk verloop gelijk is (leningen, uitgaven, eenmalige bedragen) wordt
 * maar één keer berekend. engine.test.ts bewaakt dat beide exact hetzelfde uitkomen.
 */
export function simulate(plan: Plan, nowYear: number, portfolioValue = 0, runs = 400, seed = 20261214): Simulation | null {
  const base = project(plan, nowYear, portfolioValue);
  if (!base) return null;
  const n = base.rows.length;
  const { ageNow, retireAge } = base;
  const endAge = ageNow + n - 1;
  const infl = plan.inflationPct;
  const z = shocksFor(n, runs, seed);

  const pots = plan.pots.map((p) => ({ v: p.value, yearly: p.yearly, r: realRate(p.returnPct, infl), tax: p.payoutTaxPct / 100, vol: VOLATILITY[p.kind] / 100 }));
  if (plan.includePortfolio && portfolioValue > 0) pots.push({ v: portfolioValue, yearly: 0, r: realRate(plan.portfolioReturnPct, infl), tax: 0, vol: PORTFOLIO_VOL / 100 });
  pots.push({ v: 0, yearly: 0, r: realRate(plan.portfolioReturnPct, infl), tax: 0, vol: PORTFOLIO_VOL / 100 }); // eenmalige bedragen
  const k = pots.length;
  const rAfter = realRate(plan.returnAfterPct, infl);
  const volAfter = (plan.volAfterPct ?? 0) / 100;
  const rent = plan.properties.reduce((s, p) => s + p.rentMonthly, 0);
  const loans = plan.loans.map((l) => loanSchedule(l.balance, l.ratePct, l.monthly, n - 1, infl).perYear);
  const need = new Float64Array(n);
  const oneOff = new Float64Array(n);
  for (let t = 0; t < n; t++) {
    need[t] = Math.max(0, (plan.wantMonthly - plan.statePension - rent) * 12) + loans.reduce((s, l) => s + l[t].paid, 0);
    oneOff[t] = (plan.events ?? []).filter((e) => Math.round(e.age) === ageNow + t && (t > 0 || e.age >= ageNow)).reduce((s, e) => s + e.amount, 0);
  }

  const paths = Array.from({ length: n }, () => new Float64Array(runs));
  const v = new Float64Array(k);
  let ok = 0;
  for (let i = 0; i < runs; i++) {
    for (let j = 0; j < k; j++) v[j] = pots[j].v;
    let capital = 0;
    let depleted = false;
    for (let t = 0; t < n; t++) {
      const age = ageNow + t;
      const shock = z[i * n + t];
      if (oneOff[t] !== 0) {
        if (age > retireAge) capital = Math.max(0, capital + oneOff[t]);
        else v[k - 1] += oneOff[t];
      }
      if (age < retireAge) {
        let liquid = 0;
        for (let j = 0; j < k; j++) {
          liquid += v[j];
          v[j] = v[j] * (1 + Math.max(-0.95, pots[j].r + pots[j].vol * shock)) + pots[j].yearly;
        }
        paths[t][i] = liquid;
        continue;
      }
      if (age === retireAge) for (let j = 0; j < k; j++) capital += v[j] * (1 - pots[j].tax);
      paths[t][i] = capital;
      const next = capital * (1 + Math.max(-0.95, rAfter + volAfter * shock)) - need[t];
      if (next <= 0 && need[t] > 0 && age < endAge) depleted = true;
      capital = Math.max(0, next);
    }
    if (!depleted) ok++;
  }
  const q = (a: Float64Array, f: number) => a[Math.min(a.length - 1, Math.floor(f * a.length))];
  const band = paths.map((a, t) => {
    a.sort();
    return { age: base.rows[t].age, p10: q(a, 0.1), p50: q(a, 0.5), p90: q(a, 0.9) };
  });
  return { runs, success: ok / runs, band };
}
