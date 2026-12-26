// Je vermogen van vandaag, verdeeld per soort: uit Bezit & schulden en uit de portefeuille bij Meerwaardebelasting.
import type { Holding } from '../engine/tax';
import type { AppData, AssetType } from '../engine/types';
import type { Plan, PotKind } from './types';

export type WClass = 'spaargeld' | 'etf' | 'aandelen' | 'crypto' | 'pensioen' | 'vastgoed' | 'andere';

/** Vaste volgorde, van stenen naar het meest beweeglijke. Elke soort houdt altijd dezelfde kleur. */
export const W_CLASSES: { key: WClass; label: string }[] = [
  { key: 'vastgoed', label: 'Vastgoed' },
  { key: 'spaargeld', label: 'Spaargeld' },
  { key: 'pensioen', label: 'Pensioensparen en verzekeringen' },
  { key: 'etf', label: 'ETF’s en fondsen' },
  { key: 'aandelen', label: 'Aandelen' },
  { key: 'crypto', label: 'Crypto' },
  { key: 'andere', label: 'Andere' },
];

export const classOfAsset = (t: AssetType): WClass => (t === 'ETF' || t === 'Fonds' ? 'etf' : t === 'Aandeel' ? 'aandelen' : t === 'Crypto' ? 'crypto' : 'andere');

export const classOfPot = (k: PotKind): WClass =>
  k === 'sparen' ? 'spaargeld' : k === 'beleggen' ? 'etf' : k === 'pensioensparen' || k === 'langetermijn' || k === 'groepsverzekering' || k === 'vapz' ? 'pensioen' : 'andere';

export interface WItem {
  key: string;
  name: string;
  /** Rekening of platform, als we dat weten. */
  where?: string;
  cls: WClass;
  value: number;
  /** Positie uit de portefeuille: de soort is aan te passen. */
  assetId?: string;
  assetType?: AssetType;
  /** Geen koers ingevuld: aankoopwaarde gebruikt. */
  noPrice?: boolean;
  /** Positie uit de portefeuille met een koers: wat je betaalde voor wat je nu nog hebt. */
  cost?: number;
  /** Waarde nu min wat je betaalde. */
  gain?: number;
  /**
   * De echte aankoopprijs is niet bekend (gekocht vóór 2026 en niet ingevuld bij de startposities):
   * dan telt de waarde op 31/12/2025 als inleg, en is de winst die sinds 2026.
   */
  costApprox?: boolean;
}

/** Winst op de beleggingen in de portefeuille die een koers hebben: waarde nu tegenover wat je ervoor betaalde. */
export interface Invest {
  cost: number;
  value: number;
  gain: number;
  /** Winst in % van de inleg. */
  pct: number;
  count: number;
  /** Aantal posities waarvan de echte aankoopprijs ontbreekt (winst geteld vanaf 31/12/2025). */
  approx: number;
}

export function investOf(items: WItem[]): Invest | undefined {
  const its = items.filter((i) => i.cost !== undefined && i.gain !== undefined);
  if (!its.length) return undefined;
  const cost = its.reduce((s, i) => s + i.cost!, 0);
  const value = its.reduce((s, i) => s + i.value, 0);
  return { cost, value, gain: value - cost, pct: cost > 0 ? ((value - cost) / cost) * 100 : 0, count: its.length, approx: its.filter((i) => i.costApprox).length };
}

export interface Wealth {
  items: WItem[];
  byClass: { key: WClass; label: string; value: number; items: WItem[] }[];
  /** Spaargeld, beleggingen en pensioenpotjes, zonder vastgoed. */
  financial: number;
  property: number;
  debt: number;
  net: number;
  /** Oudste koersdatum van de portefeuille. */
  priceDate?: string;
  unpriced: number;
  /** Winst op de beleggingen tegenover de inleg; ontbreekt als er geen posities met een koers zijn. */
  invest?: Invest;
}

export function wealthOf(plan: Plan, data: AppData, holdings: Holding[]): Wealth {
  const items: WItem[] = [];
  for (const p of plan.pots) if (p.value) items.push({ key: `pot-${p.id}`, name: p.name, cls: classOfPot(p.kind), value: p.value });
  let priceDate: string | undefined;
  let unpriced = 0;
  if (plan.includePortfolio) {
    for (const h of holdings) {
      if (h.quantity <= 1e-12) continue;
      const asset = data.assets.find((a) => a.id === h.assetId);
      const account = data.accounts.find((a) => a.id === h.accountId);
      const noPrice = h.marketValue === undefined;
      if (noPrice) unpriced++;
      else if (asset?.priceDate && (!priceDate || asset.priceDate < priceDate)) priceDate = asset.priceDate;
      // Wat je betaalde voor wat er nog staat: de echte aankoopprijs als die bekend is, anders de waarde op 31/12/2025.
      const cost = h.lots.reduce((s, l) => s + l.quantity * (l.pre2026 ? (l.historicalPerUnit ?? l.basisPerUnit) : l.basisPerUnit), 0);
      const costApprox = h.lots.some((l) => l.quantity > 1e-12 && l.pre2026 && l.historicalPerUnit === undefined);
      items.push({
        key: `h-${h.key}`,
        name: asset?.name ?? 'Onbekend effect',
        where: account?.name,
        cls: asset ? classOfAsset(asset.type) : 'andere',
        value: h.marketValue ?? h.fiscalBasis,
        assetId: asset?.id,
        assetType: asset?.type,
        noPrice,
        ...(noPrice ? {} : { cost, gain: h.marketValue! - cost, costApprox }),
      });
    }
  }
  for (const p of plan.properties) if (p.value) items.push({ key: `prop-${p.id}`, name: p.name, cls: 'vastgoed', value: p.value });

  const byClass = W_CLASSES.map((c) => {
    const its = items.filter((i) => i.cls === c.key).sort((a, b) => b.value - a.value);
    return { ...c, items: its, value: its.reduce((s, i) => s + i.value, 0) };
  }).filter((c) => c.items.length > 0);
  const property = items.filter((i) => i.cls === 'vastgoed').reduce((s, i) => s + i.value, 0);
  const financial = items.reduce((s, i) => s + i.value, 0) - property;
  const debt = plan.loans.reduce((s, l) => s + l.balance, 0);
  return { items, byClass, financial, property, debt, net: financial + property - debt, priceDate, unpriced, invest: investOf(items) };
}
