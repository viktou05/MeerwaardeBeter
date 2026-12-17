// Vergelijking met Belgische gezinnen.
// Bron: ECB, HFCS Statistical Tables, wave 2021 (vierde golf, België door de NBB bevraagd), kolom BE.
// Tabel A3 (mediaan netto vermogen per leeftijd), C4 (mediaan financiële bezittingen per leeftijd),
// J3 en C3 (verdeling over alle gezinnen), D3 (samenstelling), C1 en C5 (wie wat bezit).
// Bedragen in duizend euro, prijzen van 2021.

export const PEER_SOURCE = 'Household Finance and Consumption Survey, golf 2021 (ECB en Nationale Bank)';
/** Ruwe correctie voor de prijsstijging tussen de enquête (2021) en nu. */
export const SINCE_2021 = 1.2;

export interface AgeGroup {
  from: number;
  to: number;
  label: string;
  /** Mediaan netto vermogen (k€). */
  net: number;
  /** Mediaan spaargeld en beleggingen (k€). */
  fin: number;
  /** % gezinnen dat rechtstreeks beursgenoteerde aandelen heeft. */
  shares: number;
}

export const AGE_GROUPS: AgeGroup[] = [
  { from: 0, to: 34, label: '16 tot 34 jaar', net: 69.1, fin: 12.7, shares: 5.2 },
  { from: 35, to: 44, label: '35 tot 44 jaar', net: 173.8, fin: 25.8, shares: 10.0 },
  { from: 45, to: 54, label: '45 tot 54 jaar', net: 233.6, fin: 27.1, shares: 13.6 },
  { from: 55, to: 64, label: '55 tot 64 jaar', net: 359.5, fin: 54.3, shares: 16.6 },
  { from: 65, to: 74, label: '65 tot 74 jaar', net: 307.7, fin: 34.9, shares: 9.1 },
  { from: 75, to: 200, label: '75 jaar of ouder', net: 337.4, fin: 33.2, shares: 10.0 },
];

/** p10 tot p90 over alle Belgische gezinnen (k€). */
const NET_ALL = [2.8, 27.9, 99.1, 168.8, 242.4, 318.9, 405.0, 546.5, 849.6];
const FIN_ALL = [0.7, 2.5, 7.9, 17.0, 28.5, 46.7, 73.5, 129.8, 262.2];

/** Hoe Belgische gezinnen hun spaargeld en beleggingen samen verdelen, in % van het totaal (tabel D3). */
export const BE_MIX: Record<'spaargeld' | 'etf' | 'aandelen' | 'pensioen' | 'andere', number> = {
  spaargeld: 45.9,
  etf: 29.7,
  aandelen: 7.2,
  pensioen: 11.6,
  andere: 5.6,
};

export const groupFor = (age: number) => AGE_GROUPS.find((g) => age >= g.from && age <= g.to) ?? AGE_GROUPS[0];

/** Typische leeftijd van de hoofdpersoon binnen elke groep. In de jongste groep zijn dat vooral dertigers. */
const GROUP_AGE = [29, 40, 50, 60, 69.5, 81];
/** Aanname: het midden op je 18e, in euro van nu. De enquête heeft geen cijfers onder 29 jaar. */
export const START_AGE = 18;
export const START_VALUE = 3000;

/** Het midden per exacte leeftijd (euro van nu): vloeiend tussen de leeftijdsgroepen, en onder 29 aangroeiend vanaf je 18e. */
export function medianAt(age: number, kind: 'net' | 'fin'): number {
  const pts: [number, number][] = [[START_AGE, START_VALUE], ...AGE_GROUPS.map((g, i): [number, number] => [GROUP_AGE[i], (kind === 'net' ? g.net : g.fin) * 1000 * SINCE_2021])];
  const a = Math.min(Math.max(age, pts[0][0]), pts[pts.length - 1][0]);
  let i = 0;
  while (i < pts.length - 2 && a > pts[i + 1][0]) i++;
  const [a0, v0] = pts[i];
  const [a1, v1] = pts[i + 1];
  const t = (a - a0) / (a1 - a0);
  return v0 * Math.pow(v1 / v0, t);
}

export interface PeerResult {
  /** Hoeveel van de 100 minder hebben, 0 tot 100. */
  pct: number;
  /** Bedragen in euro, prijzen van nu. */
  p25: number;
  p50: number;
  p75: number;
}

/**
 * Plaats een bedrag tegenover het midden op een exacte leeftijd. De spreiding rond dat midden nemen we over
 * van alle Belgische gezinnen. Dat is een benadering.
 */
export function placeAt(valueEUR: number, kind: 'net' | 'fin', age: number): PeerResult {
  const all = kind === 'net' ? NET_ALL : FIN_ALL;
  const scale = medianAt(age, kind) / all[4];
  const d = all.map((x) => x * scale);
  const at = (p: number) => {
    const i = p / 10 - 1;
    const lo = Math.floor(i);
    return d[lo] + (d[lo + 1] - d[lo]) * (i - lo);
  };
  let pct: number;
  if (valueEUR <= 0) pct = 0;
  else if (valueEUR <= d[0]) pct = (10 * valueEUR) / d[0];
  else if (valueEUR >= d[8]) pct = 90 + 10 * (1 - d[8] / valueEUR);
  else {
    let i = 0;
    while (valueEUR > d[i + 1]) i++;
    pct = 10 * (i + 1) + (10 * (valueEUR - d[i])) / (d[i + 1] - d[i]);
  }
  return { pct, p25: at(25), p50: d[4], p75: at(75) };
}

/** Kop over een plaats in de verdeling, afgerond op 5. */
export function peerHeadline(pct: number) {
  const n = Math.round(pct / 5) * 5;
  if (n <= 0) return 'Bijna iedereen heeft meer dan jij';
  if (n >= 100) return 'Bijna niemand heeft meer dan jij';
  return `${n} van de 100 hebben minder dan jij`;
}
