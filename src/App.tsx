import { useEffect, useMemo, useRef, useState } from 'react';
import { usePersistentData, normalize, demoData } from './store';
import { runEngine, holdingsFrom, todayISO } from './engine/tax';
import { usePlan, normalizePlan } from './plan/store';
import { project, simulate, type Simulation } from './plan/engine';
import { demoPlan, emptyPlan, type Plan } from './plan/types';
import { useSync, isEmpty } from './sync';
import { KeepBanners, syncLine, readBackup, writeBackup } from './later/Keep';
import { AccountDialog } from './later/AccountDialog';
import { thinSnapshots } from './later/History';
import { accountFilesMissing, readAccount, writeAccount, type Account } from './account';
import Meerwaarde from './Meerwaarde';
import Icon from './components/Icon';
import Home from './later/Home';
import PensionPage from './later/PensionPage';
import WealthPage from './later/WealthPage';
import GuidesPage from './later/GuidesPage';
import ProtectionPage from './later/ProtectionPage';
import Tour from './later/Tour';
import VermogenPage from './later/VermogenPage';
import { wealthOf } from './plan/wealth';
import { emptyData, type AssetType } from './engine/types';
import { usePriceRefresh } from './prices';
import { useToday } from './today';
import FirstSteps from './later/FirstSteps';
import { useGlide } from './components/Motion';

export type Section = 'vermogen' | 'tijdlijn' | 'pensioen' | 'bezit' | 'bescherming' | 'meerwaarde' | 'bestanden';

/** Pensioen opent de tijdlijn; de pagina met pensioengegevens hangt daaronder. */
const SECTIONS: { id: Section; label: string; short: string; icon: string; also?: Section[] }[] = [
  { id: 'vermogen', label: 'Vermogen', short: 'Vermogen', icon: 'vermogen' },
  { id: 'tijdlijn', label: 'Pensioen', short: 'Pensioen', icon: 'pensioen', also: ['pensioen'] },
  { id: 'bezit', label: 'Bezit & schulden', short: 'Bezit', icon: 'bezit' },
  { id: 'bescherming', label: 'Bescherming', short: 'Risico', icon: 'bescherming' },
  { id: 'meerwaarde', label: 'Meerwaardebelasting', short: 'Belasting', icon: 'meerwaarde' },
  { id: 'bestanden', label: 'Bestanden ophalen', short: 'Bestanden', icon: 'bestanden' },
];

const fromHash = (): Section => {
  const h = location.hash.replace('#', '') as Section;
  return SECTIONS.some((s) => s.id === h || s.also?.includes(h)) ? h : 'vermogen';
};

export interface PlanCtx {
  plan: Plan;
  setPlan: (fn: (p: Plan) => Plan) => void;
  projection: ReturnType<typeof project>;
  /** Slaagkans en band uit de gesimuleerde beursverlopen. */
  sim: Simulation | null;
  portfolioValue: number;
  /** Meerwaardevrijstelling van het lopende jaar. */
  exemption: { year: number; remaining: number; available: number };
  today: string;
  go: (s: Section) => void;
  /** Het voorbeeld laden: plan én portefeuille samen. */
  loadDemo: () => void;
  /** Het venster Synchronisatie openen (ook om gegevens terug te halen met een code). */
  openSync: () => void;
}

export default function App() {
  const [data, setData, savedAt] = usePersistentData();
  const [plan, setPlanRaw, planSaved] = usePlan();
  const [section, setSection] = useState<Section>(fromHash);
  const [msg, setMsg] = useState('');
  const [tour, setTour] = useState<boolean | 'ask'>(() => {
    try {
      return localStorage.getItem('later.tour.v1') ? false : 'ask';
    } catch {
      return false;
    }
  });
  const endTour = () => {
    setTour(false);
    try {
      localStorage.setItem('later.tour.v1', '1');
    } catch {
      /* opslag geblokkeerd: de vraag komt dan gewoon terug */
    }
  };
  const fileRef = useRef<HTMLInputElement>(null);
  const [syncOpen, setSyncOpen] = useState(false);
  const [account, setAccountState] = useState<Account | null>(readAccount);
  const setAccount = (a: Account | null) => {
    writeAccount(a);
    setAccountState(a);
  };
  const sync = useSync(plan, data, (p, d) => {
    setPlanRaw(p);
    setData(d);
  });
  const hasData = !isEmpty(plan, data);
  const wipeLocal = () => {
    setPlanRaw(emptyPlan());
    setData(emptyData());
  };

  // Vraag de browser om de opslag niet zomaar te wissen, en onthoud sinds wanneer hier gegevens staan.
  useEffect(() => {
    if (!hasData) return;
    if (!readBackup().since) writeBackup({ since: todayISO() });
    try {
      void navigator.storage?.persist?.();
    } catch {
      /* niet ondersteund */
    }
  }, [hasData]);

  useEffect(() => {
    const onHash = () => setSection(fromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = (s: Section) => {
    location.hash = s;
    setSection(s);
    window.scrollTo({ top: 0 });
  };

  const today = useToday();
  const engine = useMemo(() => runEngine(data), [data]);
  const holdings = useMemo(() => holdingsFrom(data, engine.lots, today), [data, engine, today]);
  const prices = usePriceRefresh(data, setData, holdings, today);
  const navRef = useRef<HTMLElement>(null);
  useGlide(navRef, 'button.active', [section]);
  const portfolioValue = holdings.reduce((s, h) => s + (h.marketValue ?? 0), 0);
  const projection = useMemo(() => project(plan, Number(today.slice(0, 4)), portfolioValue), [plan, today, portfolioValue]);
  const sim = useMemo(() => simulate(plan, Number(today.slice(0, 4)), portfolioValue), [plan, today, portfolioValue]);
  const yNow = Number(today.slice(0, 4));
  const ey = engine.years.find((x) => x.year === yNow) ?? engine.years[engine.years.length - 1];
  const exemption = { year: yNow, remaining: ey?.exemptionRemaining ?? 0, available: ey?.exemptionAvailable ?? 0 };
  const wealth = useMemo(() => wealthOf(plan, data, holdings), [plan, data, holdings]);
  // Elke dag dat de app opengaat en er iets in staat, noteert Later één keer je stand: zo groeit de grafiek op de
  // voorpagina vanzelf. Met een account wacht dat tot de synchronisatie klaar is, zodat twee toestellen op dezelfde
  // dag niet elk een eigen stand toevoegen (wat een conflict zou geven).
  // Na een verhuis van de opslag kunnen de accountbestanden ontbreken: één keer per bezoek nakijken, zodra de synchronisatie werkt.
  const [accountBroken, setAccountBroken] = useState(false);
  const brokenChecked = useRef(false);
  useEffect(() => {
    if (brokenChecked.current || sync.status !== 'ok' || !sync.code || !account) return;
    brokenChecked.current = true;
    accountFilesMissing(sync.code).then(setAccountBroken, () => undefined);
  }, [sync.status, sync.code, account]);
  const syncSettled = sync.status === 'off' || sync.status === 'ok';
  useEffect(() => {
    if (!syncSettled || !hasData) return;
    if (wealth.financial === 0 && wealth.property === 0 && wealth.debt === 0) return;
    if (plan.snapshots.some((x) => x.date === today)) return;
    setPlanRaw((p) =>
      p.snapshots.some((x) => x.date === today) ? p : { ...p, snapshots: thinSnapshots([...p.snapshots, { date: today, liquid: wealth.financial, property: wealth.property, debt: wealth.debt }], today) },
    );
  }, [syncSettled, hasData, today, wealth.financial, wealth.property, wealth.debt, plan.snapshots, setPlanRaw]);
  const setAssetType = (assetId: string, type: AssetType) => setData((d) => ({ ...d, assets: d.assets.map((a) => (a.id === assetId ? { ...a, type } : a)) }));
  const loadDemo = () => {
    setPlanRaw(demoPlan());
    setData(demoData());
  };
  const ctx: PlanCtx = { plan, sim, exemption, today, setPlan: (fn) => setPlanRaw((p) => fn(structuredClone(p))), projection, portfolioValue, go, loadDemo, openSync: () => setSyncOpen(true) };

  const download = () => {
    const blob = new Blob([JSON.stringify({ later: 1, plan, meerwaarde: data }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `later-backup-${today}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    writeBackup({ at: today, snoozeUntil: undefined });
  };
  const upload = async (f: File) => {
    try {
      const d = JSON.parse(await f.text());
      if (d && d.later && d.plan) {
        setPlanRaw(normalizePlan(d.plan));
        if (d.meerwaarde) setData(normalize(d.meerwaarde));
        setMsg('Back-up geladen.');
      } else if (d && Array.isArray(d.accounts)) {
        // Back-up van de vroegere aparte Meerwaarde-site.
        setData(normalize(d));
        setMsg('Gegevens van de oude Meerwaarde-site geladen.');
      } else setMsg('Dit bestand is geen back-up van Later of Meerwaarde.');
    } catch {
      setMsg('Dit bestand kon niet gelezen worden.');
    }
  };

  return (
    <div className="app">
      <button className="skip" onClick={() => document.getElementById('inhoud')?.focus()}>
        Naar de inhoud
      </button>
      <header className="topbar">
        <button className="wordmark" onClick={() => go('vermogen')} aria-label="Later, naar je vermogen">
          later<span>.</span>
        </button>
        <button className="account-btn" onClick={() => setSyncOpen(true)} aria-label={sync.code && account ? `Account van ${account.email}` : sync.code ? 'Account maken' : 'Inloggen of account maken'} title={sync.code && account ? account.email : undefined}>
          <Icon name="user" size={18} />
          <span>{sync.code && account ? 'Account' : sync.code ? 'Account maken' : 'Inloggen'}</span>
        </button>
        <nav className="mainnav" aria-label="Onderdelen" ref={navRef}>
          {SECTIONS.map((s) => {
            const on = section === s.id || !!s.also?.includes(section);
            return (
            <button key={s.id} className={on ? 'active' : ''} aria-current={on ? 'page' : undefined} onClick={() => go(s.id)}>
              <Icon name={s.icon} size={20} />
              <span className="full">{s.label}</span>
              <span className="short">{s.short}</span>
            </button>
            );
          })}
        </nav>
      </header>
      <main id="inhoud" tabIndex={-1}>
        <KeepBanners sync={sync} today={today} hasData={hasData} download={download} openSync={() => setSyncOpen(true)} />
        {accountBroken && !syncOpen && (
          <div className="card warn notice" role="status">
            <p>
              <strong>Bevestig je wachtwoord.</strong> De opslag van de app is verhuisd. Je gegevens zijn veilig, maar inloggen op een ander toestel lukt pas weer nadat je hier één keer je wachtwoord intikt.
            </p>
            <button onClick={() => setSyncOpen(true)}>Wachtwoord bevestigen</button>
          </div>
        )}
        {section === 'vermogen' && hasData && <FirstSteps plan={plan} positions={holdings.length} account={!!sync.code} go={go} openSync={() => setSyncOpen(true)} today={today} />}
        {section === 'vermogen' && <VermogenPage {...ctx} wealth={wealth} assets={data.assets} setAssetType={setAssetType} prices={prices} />}
        {section === 'tijdlijn' && <Home {...ctx} />}
        {section === 'pensioen' && <PensionPage {...ctx} />}
        {section === 'bezit' && <WealthPage {...ctx} />}
        {section === 'bescherming' && <ProtectionPage {...ctx} />}
        {section === 'meerwaarde' && <Meerwaarde data={data} update={(fn) => setData((d) => fn(structuredClone(d)))} engine={engine} holdings={holdings} today={today} prices={prices} tools={{ download, upload: (f) => void upload(f), loadDemo }} />}
        {section === 'bestanden' && <GuidesPage {...ctx} />}
      </main>
      <footer className="foot">
        <div>
          {savedAt && planSaved ? (sync.code ? 'Je gegevens staan op dit toestel en versleuteld in de cloud. ' : 'Alles blijft in deze browser bewaard. ') + 'Voor de koersen gaan enkel ISIN’s en tickers naar de server, geen aantallen of bedragen.' : 'Opslag in de browser is geblokkeerd: je gegevens gaan verloren als je dit venster sluit.'}{' '}
          Dit is een schatting voor eigen gebruik, geen financieel of fiscaal advies.
        </div>
        <div className="foot-actions">
          <button className="link" onClick={() => setSyncOpen(true)}>
            {syncLine(sync, sync.code ? account : null)}
          </button>
          <button className="link" onClick={() => setTour(true)}>
            Rondleiding
          </button>
          <button className="link" onClick={download}>
            Back-up downloaden
          </button>
          <button className="link" onClick={() => fileRef.current?.click()}>
            Back-up laden
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
          <a className="link" href="/privacy.html">Privacy</a>
          <a className="link" href="/voorwaarden.html">Voorwaarden</a>
          {msg && <span role="status">{msg}</span>}
        </div>
      </footer>
      {syncOpen && <AccountDialog sync={sync} account={account} setAccount={setAccount} wipeLocal={wipeLocal} onClose={() => setSyncOpen(false)} broken={accountBroken} onRepaired={() => setAccountBroken(false)} />}
      {tour && <Tour ask={tour === 'ask'} section={section} go={go} onStart={() => setTour(true)} onClose={endTour} />}
    </div>
  );
}
