// In welke sectoren en thema's je ETF's en aandelen zitten. Bij een fonds kijken we door naar de sectorverdeling
// die de beheerder publiceert; een los aandeel zit volledig in één sector. Gewichten in %, bij benadering.
import type { Asset } from '../engine/types';
import type { WItem } from './wealth';

export type Sector = 'it' | 'comm' | 'cd' | 'cs' | 'hc' | 'fin' | 'ind' | 'energy' | 'mat' | 'util' | 're' | 'other';

export const SECTOR_LABEL: Record<Sector, string> = {
  it: 'Technologie',
  comm: 'Communicatie en media',
  cd: 'Consumentengoederen (o.a. auto’s, winkels)',
  cs: 'Basisconsumptie (voeding, verzorging)',
  hc: 'Gezondheidszorg',
  fin: 'Financiën',
  ind: 'Industrie',
  energy: 'Energie',
  mat: 'Grondstoffen',
  util: 'Nutsbedrijven',
  re: 'Vastgoed',
  other: 'Overige sectoren',
};

export interface FundProfile {
  id: string;
  label: string;
  /** Kort thema: waar het fonds om draait. */
  theme: string;
  weights: Partial<Record<Sector, number>>;
  source: string;
}

export const FUNDS: FundProfile[] = [
  {
    id: 'world',
    label: 'Wereldwijd breed (MSCI World, ACWI, All-World)',
    theme: 'Wereldwijd breed',
    weights: { it: 27.26, fin: 16.57, ind: 11.46, hc: 10.02, cd: 9.18, comm: 7.26, cs: 5.45, energy: 4.06, mat: 4.0, util: 2.55, re: 2.19 },
    source: 'State Street, SPDR MSCI ACWI IMI, 16/12/2026',
  },
  {
    id: 'nasdaq100',
    label: 'Tech VS (Nasdaq 100)',
    theme: 'Tech VS (Nasdaq 100)',
    weights: { it: 53.1, comm: 15.0, cd: 11.9, cs: 7.5, hc: 5.4, ind: 3.9, util: 1.2, mat: 1.2, energy: 0.5, fin: 0.2 },
    source: 'iShares, Nasdaq 100 UCITS ETF, 7/12/2026',
  },
  {
    id: 'ai-data',
    label: 'AI en data',
    theme: 'AI en data',
    weights: { it: 78.5, fin: 3.0, other: 18.5 },
    source: 'justETF, Xtrackers AI & Big Data, 29/10/2026',
  },
  {
    id: 'world-small',
    label: 'Kleine bedrijven wereldwijd',
    theme: 'Kleine bedrijven wereldwijd',
    weights: { ind: 21.0, fin: 14.2, it: 12.9, cd: 10.5, re: 7.7, other: 33.7 },
    source: 'MSCI, World Small Cap Index, 30/4/2026',
  },
];

/** Bekende effecten: ISIN of ticker naar fonds of sector. */
const BY_ISIN: Record<string, string> = {
  IE00B3YLTY66: 'world', IE00B4L5Y983: 'world', IE00BK5BQT80: 'world', IE00B3RBWM25: 'world', IE00BFY0GT14: 'world', IE00B6R52259: 'world', IE00BJ0KDQ92: 'world',
  IE00B53SZB19: 'nasdaq100', IE00BMFKG444: 'nasdaq100',
  IE00BGV5VN51: 'ai-data',
  IE00BF4RFH31: 'world-small',
  US88160R1014: 'sector:cd', US30231G1022: 'sector:energy', US46222L1089: 'sector:it',
  US0378331005: 'sector:it', US5949181045: 'sector:it', US67066G1040: 'sector:it', US0231351067: 'sector:cd', US02079K3059: 'sector:comm', US30303M1027: 'sector:comm',
};
const BY_TICKER: Record<string, string> = {
  TSLA: 'sector:cd', XOM: 'sector:energy', IONQ: 'sector:it', AAPL: 'sector:it', MSFT: 'sector:it', NVDA: 'sector:it', AMD: 'sector:it', ASML: 'sector:it', AMZN: 'sector:cd',
  GOOGL: 'sector:comm', GOOG: 'sector:comm', META: 'sector:comm', NFLX: 'sector:comm', JPM: 'sector:fin', V: 'sector:fin', MA: 'sector:fin', LLY: 'sector:hc', NVO: 'sector:hc',
  JNJ: 'sector:hc', KO: 'sector:cs', PG: 'sector:cs', SHEL: 'sector:energy', CVX: 'sector:energy', ABI: 'sector:cs', UCB: 'sector:hc', KBC: 'sector:fin',
};

/** Een gok uit ISIN, ticker of naam. Onbekend blijft onbekend. */
export function guessProfile(a: Asset): string | undefined {
  if (a.isin && BY_ISIN[a.isin.toUpperCase()]) return BY_ISIN[a.isin.toUpperCase()];
  const ticker = (a.ticker ?? a.name.match(/\(([A-Z.]{1,6})\)\s*$/)?.[1])?.toUpperCase();
  if (ticker && BY_TICKER[ticker]) return BY_TICKER[ticker];
  const n = a.name.toLowerCase();
  if (a.type === 'ETF' || a.type === 'Fonds') {
    if (/nasdaq.?100/.test(n)) return 'nasdaq100';
    if (/small.?cap/.test(n)) return 'world-small';
    if (/artificial intelligence|\bai\b|big data/.test(n)) return 'ai-data';
    if (/acwi|all.?world|msci world|ftse world|world/.test(n)) return 'world';
  }
  return undefined;
}

export const profileLabel = (id: string | undefined) => {
  if (!id) return 'Onbekend';
  if (id.startsWith('sector:')) return SECTOR_LABEL[id.slice(7) as Sector] ?? 'Onbekend';
  return FUNDS.find((f) => f.id === id)?.label ?? 'Onbekend';
};

export interface Exposure {
  total: number;
  /** Per sector, grootste eerst. Onbekend apart. */
  sectors: { key: Sector | 'unknown'; label: string; value: number }[];
  /** Per thema (fonds) of per los aandeel. */
  themes: { label: string; value: number }[];
  sources: string[];
}

/** Doorkijk over de gegeven posities. profileOf geeft per effect het fonds of de sector. */
export function exposureOf(items: WItem[], profileOf: (assetId: string) => string | undefined): Exposure {
  const sec = new Map<Sector | 'unknown', number>();
  const th = new Map<string, number>();
  const sources = new Set<string>();
  let total = 0;
  for (const it of items) {
    if (!it.assetId || it.value <= 0) continue;
    total += it.value;
    const id = profileOf(it.assetId);
    const add = <K,>(m: Map<K, number>, k: K, v: number) => m.set(k, (m.get(k) ?? 0) + v);
    const fund = FUNDS.find((f) => f.id === id);
    if (fund) {
      const sum = Object.values(fund.weights).reduce((s, w) => s + (w ?? 0), 0);
      for (const [k, w] of Object.entries(fund.weights)) add(sec, k as Sector, (it.value * (w ?? 0)) / sum);
      add(th, fund.theme, it.value);
      sources.add(fund.source);
    } else if (id?.startsWith('sector:')) {
      add(sec, id.slice(7) as Sector, it.value);
      add(th, it.name, it.value);
    } else {
      add(sec, 'unknown', it.value);
      add(th, `${it.name} (onbekend)`, it.value);
    }
  }
  const sectors = [...sec.entries()]
    .map(([key, value]) => ({ key, label: key === 'unknown' ? 'Onbekend' : SECTOR_LABEL[key], value }))
    .sort((a, b) => (a.key === 'unknown' ? 1 : b.key === 'unknown' ? -1 : a.key === 'other' ? 1 : b.key === 'other' ? -1 : b.value - a.value));
  const themes = [...th.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  return { total, sectors, themes, sources: [...sources] };
}
