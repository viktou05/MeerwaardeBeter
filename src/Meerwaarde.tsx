import { useRef, useState } from 'react';
import { useGlide } from './components/Motion';
import type { runEngine, holdingsFrom } from './engine/tax';
import type { AppData } from './engine/types';
import type { PriceCtl } from './prices';
import Overview from './components/Overview';
import StartPositions from './components/StartPositions';
import Transactions from './components/Transactions';
import Prices from './components/Prices';
import Planner from './components/Planner';
import YearReport from './components/YearReport';
import SettingsPanel from './components/SettingsPanel';

export type Tab = 'overzicht' | 'start' | 'transacties' | 'koersen' | 'planner' | 'jaar' | 'instellingen';

const TABS: { id: Tab; label: string }[] = [
  { id: 'overzicht', label: 'Overzicht' },
  { id: 'start', label: '1 · Posities 31/12/2025' },
  { id: 'transacties', label: '2 · Aan- & verkopen' },
  { id: 'koersen', label: '3 · Koersen' },
  { id: 'planner', label: 'Planner' },
  { id: 'jaar', label: 'Aangifte' },
  { id: 'instellingen', label: 'Rekeningen & instellingen' },
];

export interface Ctx {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  engine: ReturnType<typeof runEngine>;
  holdings: ReturnType<typeof holdingsFrom>;
  today: string;
  go: (t: Tab) => void;
  /** Koersen automatisch bijwerken. */
  prices?: PriceCtl;
  /** Back-up en voorbeeld van de hele app (plan én portefeuille). */
  tools?: { download: () => void; upload: (f: File) => void; loadDemo: () => void };
}

/** Het deel Meerwaardebelasting: de vroegere aparte site, nu een onderdeel van Later. */
export default function Meerwaarde(props: Omit<Ctx, 'go'>) {
  const [tab, setTab] = useState<Tab>(() => {
    // Een knop elders in de app kan een tabblad vragen (bv. "Vul in wat je betaalde" bij Vermogen).
    try {
      const want = sessionStorage.getItem('later.mwTab') as Tab | null;
      sessionStorage.removeItem('later.mwTab');
      if (want && props.data.accounts.length > 0 && ['overzicht', 'start', 'transacties', 'koersen', 'planner', 'jaar', 'instellingen'].includes(want)) return want;
    } catch {
      /* geen opslag: gewone start */
    }
    return props.data.accounts.length === 0 ? 'instellingen' : 'overzicht';
  });
  const ctx: Ctx = { ...props, go: setTab };
  const tabsRef = useRef<HTMLElement>(null);
  useGlide(tabsRef, 'button.active', [tab]);
  return (
    <div>
      <div className="page-head">
        <h1>Meerwaardebelasting</h1>
        <p>10% op gerealiseerde meerwaarden sinds 1/1/2026, met € 10.000 vrijstelling per jaar. Hier volg je op wat je verschuldigd bent.</p>
      </div>
      <nav className="tabs" role="tablist" ref={tabsRef}>
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      {tab === 'overzicht' && <Overview {...ctx} />}
      {tab === 'start' && <StartPositions {...ctx} />}
      {tab === 'transacties' && <Transactions {...ctx} />}
      {tab === 'koersen' && <Prices {...ctx} />}
      {tab === 'planner' && <Planner {...ctx} />}
      {tab === 'jaar' && <YearReport {...ctx} />}
      {tab === 'instellingen' && <SettingsPanel {...ctx} />}
      <p className="muted small note">
        Regels: FIFO per rekening, kosten niet aftrekbaar, en van je vrijstelling schuift enkel het ongebruikte deel van de eerste € 1.000 door. Schatting, geen fiscaal advies.
      </p>
    </div>
  );
}
