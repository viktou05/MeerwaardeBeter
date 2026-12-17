// Datamodel van het financieel plan. Alle bedragen in euro's van vandaag.

export type PotKind = 'sparen' | 'beleggen' | 'pensioensparen' | 'langetermijn' | 'groepsverzekering' | 'vapz' | 'andere';

export interface Pot {
  id: string;
  kind: PotKind;
  name: string;
  /** Huidige waarde of opgebouwde reserve. */
  value: number;
  /** Wat er per jaar bijkomt tot aan het pensioen (eigen storting of premie van de werkgever). */
  yearly: number;
  /** Verwacht rendement per jaar in %, vóór inflatie. */
  returnPct: number;
  /** Ruwe schatting van wat er bij uitkering afgaat (belasting en bijdragen), in %. */
  payoutTaxPct: number;
}

export interface Property {
  id: string;
  name: string;
  value: number;
  /** Verwachte waardestijging per jaar in %, vóór inflatie. */
  growthPct: number;
  /** Netto huurinkomsten per maand (0 voor de eigen woning). */
  rentMonthly: number;
}

export interface Loan {
  id: string;
  name: string;
  balance: number;
  ratePct: number;
  monthly: number;
}

/** Eenmalig bedrag op een bepaalde leeftijd: erfenis, verkoop, grote uitgave (negatief). */
export interface LifeEvent {
  id: string;
  label: string;
  age: number;
  amount: number;
}

/** Vastgelegde stand van je vermogen op een dag. */
export interface Snapshot {
  date: string;
  liquid: number;
  property: number;
  debt: number;
}

/** Wat je dit jaar al stortte in fiscale spaarformules. */
export interface Fiscal {
  year: number;
  pensioensparen: number;
  /** Gekozen plafond: 1.050 aan 30% of 1.350 aan 25%. */
  highCeiling: boolean;
  langetermijn: number;
}

/** Schommeling per jaar (standaardafwijking in %) per soort potje, voor de slaagkans. */
export const VOLATILITY: Record<PotKind, number> = { sparen: 1, beleggen: 15, pensioensparen: 10, langetermijn: 3, groepsverzekering: 3, vapz: 3, andere: 0 };
export const PORTFOLIO_VOL = 15;

export type Family = 'gezinslast' | 'alleenstaand' | 'samenwonend';

/** Gegevens voor de pagina Bescherming. Bedragen per maand, tenzij anders vermeld. */
export interface Protection {
  employee: boolean;
  grossMonthly: number;
  family: Family;
  partnerIncome: number;
  /** Wat het gezin per maand nodig heeft als jij niet kan werken. */
  needDisabled: number;
  /** Verzekerde rente gewaarborgd inkomen. */
  insuredDisability: number;
  /** Eigen cijfers voor de uitkering; leeg = berekend (werknemer) of 0. */
  ownBenefitYear1?: number;
  ownBenefitLater?: number;
  /** Wat het gezin per maand nodig heeft als jij wegvalt. */
  needSurvivors: number;
  /** Overlevingspensioen of overgangsuitkering. */
  survivorPension: number;
  /** Kapitaal overlijdensdekking (los van schuldsaldo). */
  deathCover: number;
  /** Deel van de leningen dat een schuldsaldoverzekering afbetaalt, in %. */
  loansCoveredPct: number;
  /** Hoeveel jaar het kapitaal moet meegaan. */
  years: number;
}

export const emptyProtection = (): Protection => ({
  employee: true, grossMonthly: 0, family: 'alleenstaand', partnerIncome: 0, needDisabled: 0, insuredDisability: 0,
  needSurvivors: 0, survivorPension: 0, deathCover: 0, loansCoveredPct: 100, years: 20,
});

export interface Scenario {
  id: string;
  name: string;
  plan: PlanCore;
}

/** Bedragen inkomstenjaar 2026. */
export const FISCAL_2026 = { psLow: 1050, psLowRate: 0.3, psHigh: 1350, psHighRate: 0.25, lts: 2450, ltsRate: 0.3 };

export interface Plan {
  version: 1;
  birthYear?: number;
  retireAge: number;
  endAge: number;
  /** Netto bedrag per maand dat je na je pensioen wil uitgeven. */
  wantMonthly: number;
  /** Netto wettelijk pensioen per maand (mypension.be). */
  statePension: number;
  inflationPct: number;
  /** Rendement op je kapitaal na je pensioen in %, vóór inflatie. */
  returnAfterPct: number;
  /** De portefeuille uit het deel Meerwaardebelasting meetellen. */
  includePortfolio: boolean;
  portfolioReturnPct: number;
  pots: Pot[];
  properties: Property[];
  loans: Loan[];
  events: LifeEvent[];
  snapshots: Snapshot[];
  fiscal?: Fiscal;
  /** Schommeling van je kapitaal na je pensioen, in % per jaar. */
  volAfterPct: number;
  protection?: Protection;
  scenarios: Scenario[];
  /** Afgevinkte documenten op de pagina Bestanden. */
  docsDone: Record<string, boolean>;
  /** Per effect (id): fonds of sector waarin het belegt, of 'unknown'. Ontbreekt = automatisch geraden. */
  exposure?: Record<string, string>;
}

export const POT_KINDS: Record<PotKind, { label: string; returnPct: number; payoutTaxPct: number; hint: string }> = {
  sparen: { label: 'Spaarrekening', returnPct: 1.5, payoutTaxPct: 0, hint: 'Spaar- en termijnrekeningen, kasbons.' },
  beleggen: { label: 'Beleggingen', returnPct: 6, payoutTaxPct: 0, hint: 'Aandelen, ETF’s, fondsen, crypto. Meerwaardebelasting is hier niet afgetrokken.' },
  pensioensparen: { label: 'Pensioensparen', returnPct: 4, payoutTaxPct: 8, hint: '3e pijler. Op je 60e gaat er 8% af.' },
  langetermijn: { label: 'Langetermijnsparen', returnPct: 2.5, payoutTaxPct: 10, hint: '3e pijler via een levensverzekering. Op je 60e gaat er 10% af.' },
  groepsverzekering: { label: 'Groepsverzekering / IPT', returnPct: 2.5, payoutTaxPct: 20, hint: '2e pijler via je werkgever of vennootschap. Bij uitkering gaat er ruwweg 15 à 22% af.' },
  vapz: { label: 'VAPZ', returnPct: 2.5, payoutTaxPct: 12, hint: '2e pijler voor zelfstandigen. De belasting loopt via een fictieve rente; 12% is een ruwe schatting.' },
  andere: { label: 'Andere', returnPct: 0, payoutTaxPct: 0, hint: 'Alles wat nergens anders past.' },
};

export const emptyPlan = (): Plan => ({
  version: 1,
  retireAge: 67,
  endAge: 90,
  wantMonthly: 2500,
  statePension: 0,
  inflationPct: 2,
  returnAfterPct: 3,
  includePortfolio: true,
  portfolioReturnPct: 6,
  pots: [],
  properties: [],
  loans: [],
  events: [],
  snapshots: [],
  volAfterPct: 6,
  scenarios: [],
  docsDone: {},
});

export function demoPlan(): Plan {
  return {
    ...emptyPlan(),
    birthYear: 1992,
    wantMonthly: 2900,
    statePension: 1650,
    pots: [
      { id: 'p1', kind: 'sparen', name: 'Spaarrekening', value: 12000, yearly: 600, returnPct: 1.5, payoutTaxPct: 0 },
      { id: 'p2', kind: 'beleggen', name: 'ETF-portefeuille', value: 9000, yearly: 1200, returnPct: 6, payoutTaxPct: 0 },
      { id: 'p3', kind: 'pensioensparen', name: 'Pensioenspaarfonds', value: 9500, yearly: 1050, returnPct: 4, payoutTaxPct: 8 },
      { id: 'p4', kind: 'groepsverzekering', name: 'Groepsverzekering werkgever', value: 14000, yearly: 1500, returnPct: 2.5, payoutTaxPct: 20 },
    ],
    properties: [{ id: 'h1', name: 'Eigen woning', value: 340000, growthPct: 3, rentMonthly: 0 }],
    loans: [{ id: 'l1', name: 'Woonkrediet', balance: 215000, ratePct: 2.9, monthly: 1180 }],
  };
}

/** Het deel van het plan dat een scenario bewaart. */
export type PlanCore = Pick<Plan, 'birthYear' | 'retireAge' | 'endAge' | 'wantMonthly' | 'statePension' | 'inflationPct' | 'returnAfterPct' | 'volAfterPct' | 'includePortfolio' | 'portfolioReturnPct' | 'pots' | 'properties' | 'loans' | 'events'>;

export const coreOf = (p: Plan): PlanCore => ({
  birthYear: p.birthYear, retireAge: p.retireAge, endAge: p.endAge, wantMonthly: p.wantMonthly, statePension: p.statePension, inflationPct: p.inflationPct,
  returnAfterPct: p.returnAfterPct, volAfterPct: p.volAfterPct, includePortfolio: p.includePortfolio, portfolioReturnPct: p.portfolioReturnPct,
  pots: p.pots, properties: p.properties, loans: p.loans, events: p.events,
});
