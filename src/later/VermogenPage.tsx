import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { priceStatusText, type PriceCtl } from '../prices';
import type { PlanCtx } from '../App';
import { DismissButton, NumInput, useDismiss } from '../components/ui';
import type { Asset, AssetType } from '../engine/types';
import { fmtDate, fmtEUR0 } from '../format';
import { BE_MIX, groupFor, PEER_SOURCE, peerHeadline, placeAt, SINCE_2021, START_AGE, START_VALUE, type PeerResult } from '../plan/peers';
import { exposureOf, FUNDS, guessProfile, SECTOR_LABEL, type Exposure, type Sector } from '../plan/sectors';
import { investOf, W_CLASSES, type Wealth, type WClass, type WItem } from '../plan/wealth';
import { RollingNumber } from '../components/Motion';
import Icon from '../components/Icon';
import WealthChart from './Chart';
import HistoryChart, { historyPoints } from './History';

const ASSET_TYPES: AssetType[] = ['ETF', 'Fonds', 'Aandeel', 'Obligatie', 'Crypto', 'Andere'];
const label = (k: WClass) => W_CLASSES.find((c) => c.key === k)!.label;
const pct = (v: number, total: number) => (total > 0 ? (v / total) * 100 : 0);
const fmtPct = (p: number) => `${p < 1 && p > 0 ? '<1' : Math.round(p).toLocaleString('nl-BE')}%`;

/* ---------- Winst of verlies ---------- */

const signed = (n: number) => `${n >= 0 ? '+' : '−'} ${fmtEUR0(Math.abs(n))}`;
const signedPct = (gain: number, cost: number) =>
  cost > 0 ? `${gain >= 0 ? '+' : '−'}${Math.abs((gain / cost) * 100).toLocaleString('nl-BE', { maximumFractionDigits: 1 })}%` : '';
const tone = (n: number) => (n > 0.5 ? 'pos' : n < -0.5 ? 'neg' : '');
/** Volledige uitleg bij één positie, voor wie erover gaat met de muis. */
const gainTitle = (it: WItem) =>
  it.gain === undefined
    ? undefined
    : `${it.costApprox ? 'Waarde op 31/12/2025' : 'Betaald'} ${fmtEUR0(it.cost)} · nu ${fmtEUR0(it.value)} · ${it.gain >= 0 ? 'winst' : 'verlies'} ${signed(it.gain)} (${signedPct(it.gain, it.cost!)})${it.costApprox ? ' sinds 31/12/2025' : ''}`;

/** Winst of verlies van één soort (ETF’s, aandelen, crypto), en per positie erin. */
function GainList({ items }: { items: WItem[] }) {
  const its = items.filter((i) => i.gain !== undefined).sort((a, b) => Math.abs(b.gain!) - Math.abs(a.gain!));
  const t = investOf(its);
  if (!t) return null;
  return (
    <>
      <p className="detail-sub">Winst of verlies</p>
      <p className="gain-total">
        <strong className={tone(t.gain)}>
          {signed(t.gain)} <span>({signedPct(t.gain, t.cost)})</span>
        </strong>
        <span className="muted">{fmtEUR0(t.cost)} ingelegd</span>
      </p>
      <ul className="gains">
        {its.map((i) => (
          <li key={i.key} title={gainTitle(i)}>
            <span className="gains-name">
              {i.name}
              {i.costApprox && <sup>*</sup>}
              {i.where && <small> · {i.where}</small>}
            </span>
            <b className={tone(i.gain!)}>{signed(i.gain!)}</b>
            <span className={`gains-pct ${tone(i.gain!)}`}>{signedPct(i.gain!, i.cost!)}</span>
          </li>
        ))}
      </ul>
      {t.approx > 0 && <p className="muted small">* Aankoopprijs niet ingevuld: winst sinds 31/12/2025.</p>}
    </>
  );
}

/* ---------- Taartdiagram ---------- */

function slicePath(c: number, r0: number, r1: number, a0: number, a1: number) {
  const pt = (r: number, a: number) => `${(c + r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}`;
  if (a1 - a0 >= Math.PI * 2 - 1e-6) {
    // Eén soort: een volle ring in twee helften.
    return `M ${pt(r1, 0)} A ${r1} ${r1} 0 1 1 ${pt(r1, Math.PI)} A ${r1} ${r1} 0 1 1 ${pt(r1, 0)} M ${pt(r0, 0)} A ${r0} ${r0} 0 1 0 ${pt(r0, Math.PI)} A ${r0} ${r0} 0 1 0 ${pt(r0, 0)} Z`;
  }
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${pt(r1, a0)} A ${r1} ${r1} 0 ${large} 1 ${pt(r1, a1)} L ${pt(r0, a1)} A ${r0} ${r0} 0 ${large} 0 ${pt(r0, a0)} Z`;
}

interface Slice {
  key: WClass;
  v: number;
}

/** Taart met een gat in het midden. Elk stuk is te kiezen met muis, tik of toetsenbord. */
function Donut(props: { parts: Slice[]; size: number; name: string; active?: WClass | null; onActive?: (k: WClass | null) => void; center?: ReactNode }) {
  const shown = props.parts.filter((p) => p.v > 0);
  const total = shown.reduce((s, p) => s + p.v, 0);
  const c = props.size / 2;
  const r1 = c - 8;
  const r0 = r1 * 0.62;
  let a = 0;
  const interactive = !!props.onActive;
  return (
    <div className="donut" style={{ width: props.size, height: props.size }} onMouseLeave={() => props.onActive?.(null)}>
      <svg width={props.size} height={props.size} viewBox={`0 0 ${props.size} ${props.size}`} role={interactive ? 'group' : 'img'} aria-label={props.name}>
        {shown.map((p) => {
          const a0 = a;
          a += (p.v / total) * Math.PI * 2;
          const on = props.active === p.key;
          const text = `${label(p.key)}: ${fmtEUR0(p.v)}, ${fmtPct(pct(p.v, total))}`;
          return (
            <path
              key={p.key}
              className={`w-${p.key} ${on ? 'on' : ''} ${props.active && !on ? 'dim' : ''}`}
              d={slicePath(c, on ? r0 - 2 : r0, on ? r1 + 6 : r1, a0, a)}
              tabIndex={interactive ? 0 : undefined}
              role={interactive ? 'button' : undefined}
              aria-label={text}
              aria-pressed={interactive ? on : undefined}
              onMouseEnter={() => props.onActive?.(p.key)}
              onFocus={() => props.onActive?.(p.key)}
              onClick={() => props.onActive?.(on ? null : p.key)}
            >
              <title>{text}</title>
            </path>
          );
        })}
      </svg>
      {props.center && <div className="donut-center">{props.center}</div>}
    </div>
  );
}

/** Liggende staafjes per sector of thema, in % van het geheel. */
function Bars({ rows, total }: { rows: { label: string; value: number; muted?: boolean }[]; total: number }) {
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.label} className={r.muted ? 'muted' : ''}>
          <span className="bars-label">{r.label}</span>
          <span className="bars-track">
            <span style={{ width: `${Math.max(1, pct(r.value, total))}%` }} />
          </span>
          <b>{fmtPct(pct(r.value, total))}</b>
        </li>
      ))}
    </ul>
  );
}

function ExposureView({ x, title, funds = true, lead }: { x: Exposure; title: string; funds?: boolean; lead?: ReactNode }) {
  const unknown = x.sectors.find((s) => s.key === 'unknown');
  return (
    <>
      <h3>{title}</h3>
      {lead}
      <p className="detail-sub">{funds ? 'Per sector, doorgekeken in je fondsen' : 'Per sector'}</p>
      <Bars rows={x.sectors.map((s) => ({ label: s.label, value: s.value, muted: s.key === 'unknown' || s.key === 'other' }))} total={x.total} />
      <p className="detail-sub">Waarin</p>
      <Bars rows={x.themes.map((t) => ({ label: t.label, value: t.value }))} total={x.total} />
      {unknown && <p className="muted small">Bij “onbekend” kies je in de lijst hieronder waarin het belegt.</p>}
    </>
  );
}

/* ---------- Leeftijdsgenoten ---------- */

/** Waar je staat tussen leeftijdsgenoten: een lat van 0 tot 100 met het midden en de kwartielen. */
function PeerStrip({ r, you }: { r: PeerResult; you: number }) {
  const pos = Math.min(98, Math.max(2, r.pct));
  return (
    <div className="strip" aria-hidden="true">
      <div className={`strip-you ${pos > 75 ? 'to-left' : pos < 25 ? 'to-right' : ''}`} style={{ left: `${pos}%` }}>
        Jij · {fmtEUR0(you)}
      </div>
      <div className="strip-track">
        <i style={{ left: '25%' }} />
        <i className="mid" style={{ left: '50%' }} />
        <i style={{ left: '75%' }} />
        <b style={{ left: `${pos}%` }} />
      </div>
      <div className="strip-labels">
        <span style={{ left: '25%' }}>{fmtEUR0(r.p25)}</span>
        <span className="mid" style={{ left: '50%' }}>
          {fmtEUR0(r.p50)}
          <small>midden</small>
        </span>
        <span style={{ left: '75%' }}>{fmtEUR0(r.p75)}</span>
      </div>
    </div>
  );
}

/** Het midden rond jouw leeftijd als lijn, de middelste helft als band, jij als punt. */
function AgeCurve({ kind, age, you }: { kind: 'net' | 'fin'; age: number; you: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 320;
  const H = 110;
  const pad = { t: 10, b: 6 };
  const lo = Math.max(18, Math.min(age, 85) - 5);
  const hi = lo + 15;
  const rows: ({ a: number } & PeerResult)[] = [];
  for (let a = lo; a <= hi; a++) rows.push({ a, ...placeAt(0, kind, a) });
  const ymax = Math.max(...rows.map((r) => r.p75), you) * 1.1;
  const x = (a: number) => ((a - lo) / (hi - lo)) * W;
  const y = (v: number) => pad.t + (1 - Math.max(0, v) / ymax) * (H - pad.t - pad.b);
  const line = rows.map((r, i) => `${i ? 'L' : 'M'}${x(r.a).toFixed(1)} ${y(r.p50).toFixed(1)}`).join(' ');
  const band = `${rows.map((r, i) => `${i ? 'L' : 'M'}${x(r.a).toFixed(1)} ${y(r.p75).toFixed(1)}`).join(' ')} ${[...rows].reverse().map((r) => `L${x(r.a).toFixed(1)} ${y(r.p25).toFixed(1)}`).join(' ')} Z`;
  const h = hover !== null ? rows.find((r) => r.a === hover) : undefined;
  const ax = Math.min(hi, Math.max(lo, age));
  return (
    <div className="curve">
      <div className="curve-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          onPointerMove={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            setHover(Math.min(hi, Math.max(lo, Math.round(lo + ((e.clientX - b.left) / b.width) * (hi - lo)))));
          }}
          onPointerLeave={() => setHover(null)}
        >
          <path d={band} className="curve-band" />
          <path d={line} className="curve-line" vectorEffect="non-scaling-stroke" />
          {h && <line x1={x(h.a)} x2={x(h.a)} y1={0} y2={H} className="curve-hair" vectorEffect="non-scaling-stroke" />}
        </svg>
        <span className="curve-you" style={{ left: `${(x(ax) / W) * 100}%`, top: `${(y(you) / H) * 100}%` }} />
      </div>
      <div className="curve-axis">
        <span>{lo} jaar</span>
        <span>{hi} jaar</span>
      </div>
      <div className="curve-read">
        {h ? (
          <>
            Op {h.a} jaar: midden <b>{fmtEUR0(h.p50)}</b>, middelste helft {fmtEUR0(h.p25)} tot {fmtEUR0(h.p75)}
          </>
        ) : (
          <>Lijn: het midden per leeftijd. Band: de middelste helft. Punt: jij. Ga erover voor bedragen.</>
        )}
      </div>
    </div>
  );
}

/* ---------- Keuze per belegging ---------- */

function ProfileSelect({ asset, value, onChange }: { asset: Asset; value: string; onChange: (v: string) => void }) {
  return (
    <select aria-label={`Waarin ${asset.name} belegt`} value={value} onChange={(e) => onChange(e.target.value)} className={value ? '' : 'unknown'}>
      <option value="">Onbekend</option>
      <optgroup label="Fonds of ETF">
        {FUNDS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.label}
          </option>
        ))}
      </optgroup>
      <optgroup label="Los aandeel: sector">
        {(Object.keys(SECTOR_LABEL) as Sector[])
          .filter((s) => s !== 'other')
          .map((s) => (
            <option key={s} value={`sector:${s}`}>
              {SECTOR_LABEL[s]}
            </option>
          ))}
      </optgroup>
    </select>
  );
}

/* ---------- Pagina ---------- */

/** Melding onder het grote getal als er posities zonder koers zijn. Wegklikken kan; ze komt terug als de lijst verandert. */
function PriceNotice({ names, go }: { names: string[]; go: PlanCtx['go'] }) {
  const [gone, dismiss] = useDismiss('geen-koers', names.join('|'));
  if (names.length === 0 || gone) return null;
  return (
    <div className="card warn notice" role="status">
      <DismissButton onClick={dismiss} />
      <strong>{names.length === 1 ? 'Voor één positie is er geen koers' : `Voor ${names.length} posities is er geen koers`}</strong>
      <p>
        {names.join(', ')}. Later rekent daar met de laatst gekende waarde of je aankoopwaarde. Vul een ticker of ISIN aan, of zet de huidige waarde er zelf in: dat laatste is de weg voor een hele
        portefeuille die je als één positie bijhoudt.
      </p>
      <button className="secondary" onClick={() => go('meerwaarde')}>
        Naar Koersen
      </button>
    </div>
  );
}

export default function VermogenPage(ctx: PlanCtx & { wealth: Wealth; assets: Asset[]; setAssetType: (assetId: string, t: AssetType) => void; prices?: PriceCtl }) {
  const { plan, setPlan, go, today, wealth: w, setAssetType, prices } = ctx;
  const [year, setYear] = useState<number | undefined>();
  const [active, setActive] = useState<WClass | null>(null);
  // Het detailvak houdt de hoogte van het overzicht, zodat de tabel eronder niet verspringt bij hover.
  const detailRef = useRef<HTMLDivElement>(null);
  const [detailH, setDetailH] = useState<number>();
  useLayoutEffect(() => {
    if (!active && detailRef.current) setDetailH(detailRef.current.offsetHeight);
  }, [active, w]);

  if (w.items.length === 0 && w.debt === 0) {
    return (
      <section className="start">
        <h1>Wat heb je vandaag, en hoe zit het verdeeld?</h1>
        <p className="lead">Spaargeld, ETF’s, aandelen, crypto, pensioensparen en vastgoed op één plek, vergeleken met Belgen van jouw leeftijd. Alles blijft in je browser.</p>
        <div className="start-actions">
          <button onClick={() => go('bezit')}>Spaargeld en bezit invullen</button>
          <button className="secondary" onClick={() => go('meerwaarde')}>
            Beleggingen van je broker inladen
          </button>
        </div>
        <p className="muted">
          Weet je niet waar je de cijfers vindt?{' '}
          <button className="link" onClick={() => go('bestanden')}>
            Zo haal je ze op
          </button>{' '}
          ·{' '}
          <button className="link" onClick={ctx.loadDemo}>
            Laad een voorbeeld
          </button>
        </p>
        <p className="muted">
          Stond hier al iets en is het weg?{' '}
          <button className="link" onClick={ctx.openSync}>
            Inloggen of account maken
          </button>
        </p>
      </section>
    );
  }

  const assetOf = (id?: string) => ctx.assets.find((a) => a.id === id);
  const chosen = (id: string) => {
    const o = plan.exposure?.[id];
    if (o === 'unknown') return '';
    return o ?? (assetOf(id) ? guessProfile(assetOf(id)!) : undefined) ?? '';
  };
  const profileOf = (id: string) => chosen(id) || undefined;
  const setProfile = (id: string, v: string) => setPlan((d) => ({ ...d, exposure: { ...(d.exposure ?? {}), [id]: v || 'unknown' } }));
  const hasProfile = (it: WItem) => it.assetId && (it.cls === 'etf' || it.cls === 'aandelen');

  const assets = w.financial + w.property;
  const allParts = W_CLASSES.map((c) => ({ key: c.key, v: w.byClass.find((b) => b.key === c.key)?.value ?? 0 }));
  const financialParts = allParts.filter((p) => p.key !== 'vastgoed');
  const mine = (k: WClass) => pct(financialParts.find((p) => p.key === k)?.v ?? 0, w.financial);
  const classItems = (k: WClass) => w.byClass.find((b) => b.key === k)?.items ?? [];

  // Later noteert vanzelf elke dag dat je de app opent je stand (zie App.tsx). Daaruit komt de groei sinds je begon.
  const history = historyPoints(plan.snapshots, today, w.net, w.financial);
  const start = history.length > 1 ? history[0] : undefined;
  const hasProperty = plan.properties.length > 0 || plan.loans.length > 0;
  // Posities waarvoor geen koers bekend is: wat de koersbronnen niet vonden, en wat geen ticker of ISIN heeft.
  const noPriceNames = [
    ...new Set([
      ...(prices?.status.state !== 'busy' ? (prices?.status.missing ?? []).map((m) => m.name) : []),
      ...W_CLASSES.flatMap((c) => classItems(c.key)).filter((it) => it.noPrice).map((it) => it.name),
    ]),
  ].sort((x, y) => x.localeCompare(y));
  // Winst op de beleggingen tegenover wat je ervoor betaalde (enkel posities met een koers).
  const inv = w.invest;
  const toStart = () => {
    try {
      sessionStorage.setItem('later.mwTab', 'start');
    } catch {
      /* dan opent het overzicht */
    }
    go('meerwaarde');
  };
  const p = ctx.projection;
  const short = p ? p.gap < -0.5 : false;

  const age = plan.birthYear ? Number(today.slice(0, 4)) - plan.birthYear : undefined;
  const g = age !== undefined ? groupFor(age) : undefined;
  const finPeer = age !== undefined ? placeAt(w.financial, 'fin', age) : undefined;
  const netPeer = age !== undefined ? placeAt(w.net, 'net', age) : undefined;
  const sorted = W_CLASSES.flatMap((c) => classItems(c.key));

  const activeValue = active ? (allParts.find((p) => p.key === active)?.v ?? 0) : 0;
  let detail: ReactNode;
  if (active === 'etf' || active === 'aandelen') {
    detail = <ExposureView x={exposureOf(classItems(active), profileOf)} title={label(active)} funds={active === 'etf'} lead={<GainList items={classItems(active)} />} />;
  } else if (active) {
    detail = (
      <>
        <h3>{label(active)}</h3>
        <GainList items={classItems(active)} />
        <p className="detail-sub">Wat erin zit</p>
        <Bars rows={classItems(active).map((i) => ({ label: i.where ? `${i.name} · ${i.where}` : i.name, value: i.value }))} total={activeValue} />
      </>
    );
  } else {
    detail = <p className="muted">Ga over een stuk van de taart, of tik erop, voor wat erin zit.</p>;
  }

  return (
    <div className="home vermogen">
      <section className="answer">
        <h1 className="kicker">Je vermogen vandaag</h1>
        <div className="big">
          <RollingNumber id="vermogen" text={fmtEUR0(w.net)} />
        </div>
        {(w.property > 0 || w.debt > 0) && (
          <p className="lead">
            Spaargeld en beleggingen {fmtEUR0(w.financial)}
            {w.property > 0 && <> · vastgoed {fmtEUR0(w.property)}</>}
            {w.debt > 0 && <> · leningen − {fmtEUR0(w.debt)}</>}
          </p>
        )}
        {start && (
          <p className="lead">
            <span className={w.net - start.net >= 0 ? 'pos' : 'neg'}>
              <strong>
                {w.net - start.net >= 0 ? '+' : '−'} {fmtEUR0(Math.abs(w.net - start.net))}
              </strong>
            </span>{' '}
            sinds je met Later begon op {fmtDate(start.date)}.
          </p>
        )}
        {inv && (
          <p className="lead invest">
            <span className={tone(inv.gain)}>
              <strong>{signed(inv.gain)}</strong> ({signedPct(inv.gain, inv.cost)})
            </span>{' '}
            {inv.gain >= 0 ? 'winst' : 'verlies'} op je beleggingen{inv.approx === inv.count ? ' sinds 31/12/2025' : ''}: {fmtEUR0(inv.cost)} {inv.approx === inv.count ? 'waard op die dag' : 'ingelegd'}, nu{' '}
            {fmtEUR0(inv.value)}.
            {inv.approx > 0 && (
              <>
                {' '}
                {inv.approx === inv.count
                  ? 'Om je winst sinds je aankoop te zien:'
                  : `Van ${inv.approx} van de ${inv.count} posities ontbreekt je aankoopprijs; daar telt de winst vanaf 31/12/2025.`}{' '}
                <button className="link" onClick={toStart}>
                  Vul in wat je betaalde
                </button>
              </>
            )}
          </p>
        )}
        <PriceNotice names={noPriceNames} go={go} />
      </section>

      <section>
        <h2 className="section-title">Hoe het gegroeid is</h2>
        {history.length > 1 ? (
          <HistoryChart points={history} today={today} />
        ) : (
          <p className="muted">
            Hier komt de lijn van je vermogen. Later noteert vanaf vandaag elke dag dat je de app opent je stand, zodat je over enkele weken ziet hoe het groeit. Je hoeft er niets voor te doen.
          </p>
        )}
      </section>

      <section>
        <h2 className="section-title">Waar het naartoe gaat</h2>
        {p ? (
          <>
            <WealthChart p={p} showTotal={hasProperty} events={plan.events} sim={ctx.sim} />
            <p className="lead">
              Op je {p.retireAge}e staat er {fmtEUR0(p.capitalAtRetirement)} klaar. Daarmee heb je {fmtEUR0(Math.max(0, p.income.total))} per maand,{' '}
              <span className={short ? 'neg' : 'pos'}>
                <strong>{short ? `${fmtEUR0(-p.gap)} minder` : `${fmtEUR0(p.gap)} meer`}</strong>
              </span>{' '}
              dan de {fmtEUR0(plan.wantMonthly)} die je wil.
            </p>
          </>
        ) : (
          <p className="muted">Vul je geboortejaar en pensioenleeftijd in, dan tekent Later hier hoe je vermogen verder groeit tot na je pensioen.</p>
        )}
        <div className="next-links">
          <button onClick={() => go('tijdlijn')}>
            <span>
              <strong>Pensioen</strong>
              <span className="muted">{p ? `${fmtEUR0(Math.max(0, p.income.total))} per maand vanaf je ${p.retireAge}e` : 'Nog in te vullen'}</span>
            </span>
            <Icon name="chevron" />
          </button>
          <button onClick={() => go('meerwaarde')}>
            <span>
              <strong>Meerwaardebelasting</strong>
              <span className="muted">
                {fmtEUR0(ctx.exemption.remaining)} vrijstelling over in {ctx.exemption.year}
              </span>
            </span>
            <Icon name="chevron" />
          </button>
          <button onClick={() => go('bezit')}>
            <span>
              <strong>Bezit &amp; schulden</strong>
              <span className="muted">Spaargeld, pensioenpotjes, vastgoed en leningen aanpassen</span>
            </span>
            <Icon name="chevron" />
          </button>
        </div>
      </section>

      <section>
        <h2 className="section-title">Hoe het verdeeld is</h2>
        <div className={`donut-wrap ${active ? '' : 'solo'}`}>
          <div>
            <Donut
              parts={allParts}
              size={240}
              name="Verdeling van je bezit; kies een stuk voor details"
              active={active}
              onActive={setActive}
              center={
                active ? (
                  <>
                    <b>{fmtPct(pct(activeValue, assets))}</b>
                    <span>{fmtEUR0(activeValue)}</span>
                  </>
                ) : (
                  <>
                    <b>{fmtEUR0(assets)}</b>
                    <span>bezit</span>
                  </>
                )
              }
            />
            <div className="legend values donut-legend">
              {w.byClass.map((c) => (
                <button key={c.key} className={`legend-item ${active === c.key ? 'on' : ''}`} onClick={() => setActive(active === c.key ? null : c.key)} onMouseEnter={() => setActive(c.key)}>
                  <i className={`key w-${c.key}`} /> {c.label} <b>{fmtEUR0(c.value)}</b> <span className="muted">{fmtPct(pct(c.value, assets))}</span>
                </button>
              ))}
            </div>
          </div>
          {active && (
            <div className="detail" aria-live="polite" ref={detailRef} style={detailH ? { minHeight: detailH } : undefined}>
              {detail}
            </div>
          )}
        </div>

      </section>

      <details className="more front-more">
        <summary>Alle posities, en hoe je het doet tegenover leeftijdsgenoten</summary>
      <section>
        <h2 className="section-title">Alles wat je bezit</h2>
        <div className="table-wrap mix-table">
          <table className="mix-list">
            <thead>
              <tr>
                <th>Wat</th>
                <th className="hide-sm">Waar</th>
                <th>Soort</th>
                <th className="hide-sm">Waarin</th>
                <th className="r">Waarde</th>
                <th className="r hide-sm">Deel</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((it) => {
                const asset = assetOf(it.assetId);
                const sel = hasProfile(it) && asset ? <ProfileSelect asset={asset} value={chosen(asset.id)} onChange={(v) => setProfile(asset.id, v)} /> : null;
                return (
                  <tr key={it.key} title={gainTitle(it)}>
                    <td>
                      <strong>{it.name}</strong>
                      {it.noPrice && <span className="muted small"> (geen koers)</span>}
                      {it.where && <span className="where-sub">{it.where}</span>}
                      {sel && <span className="show-sm">{sel}</span>}
                    </td>
                    <td className="hide-sm">{it.where ?? <span className="muted">—</span>}</td>
                    <td>
                      <span className="soort">
                        <i className={`key w-${it.cls}`} />
                        {it.assetId ? (
                          <select aria-label={`Soort van ${it.name}`} value={it.assetType} onChange={(e) => setAssetType(it.assetId!, e.target.value as AssetType)}>
                            {ASSET_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        ) : (
                          label(it.cls)
                        )}
                      </span>
                    </td>
                    <td className="hide-sm">{sel ?? <span className="muted">—</span>}</td>
                    <td className="r">
                      {fmtEUR0(it.value)}
                      {it.gain !== undefined && (
                        <span className={`gain-sub ${tone(it.gain)}`}>
                          {signed(it.gain)}
                          {it.costApprox && '*'}
                        </span>
                      )}
                    </td>
                    <td className="r muted hide-sm">{fmtPct(pct(it.value, assets))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          Spaargeld en pensioenpotjes komen uit{' '}
          <button className="link" onClick={() => go('bezit')}>
            Bezit &amp; schulden
          </button>
          , je beleggingen uit{' '}
          <button className="link" onClick={() => go('meerwaarde')}>
            Meerwaardebelasting
          </button>
          . Bij “Waarin” kies je per ETF of aandeel waar het in belegt; bekende fondsen en aandelen staan al juist.
          {inv && inv.approx > 0 && ' * Aankoopprijs niet ingevuld: winst sinds 31/12/2025.'}
        </p>
      </section>

      <section>
        <h2 className="section-title">Tegenover leeftijdsgenoten</h2>
        {age === undefined || !g || !finPeer || !netPeer ? (
          <form
            className="start-field"
            onSubmit={(e) => {
              e.preventDefault();
              if (year && year > 1920 && year <= Number(today.slice(0, 4))) setPlan((d) => ({ ...d, birthYear: Math.round(year) }));
            }}
          >
            <label htmlFor="birth-v">In welk jaar ben je geboren?</label>
            <div className="inline">
              <NumInput plain id="birth-v" value={year} placeholder="bv. 2001" onChange={setYear} />
              <button type="submit" disabled={!year || year <= 1920 || year > Number(today.slice(0, 4))}>
                Vergelijk
              </button>
            </div>
          </form>
        ) : (
          <>
            <p className="lead">Geschat voor Belgen van precies {age} jaar.</p>
            <div className="peers">
              <div className="peer">
                <h3>Spaargeld en beleggingen</h3>
                <p className="peer-head">{peerHeadline(finPeer.pct)}</p>
                <PeerStrip r={finPeer} you={w.financial} />
                <AgeCurve kind="fin" age={age} you={w.financial} />
              </div>
              <div className="peer">
                <h3>Netto vermogen, met vastgoed en min leningen</h3>
                <p className="peer-head">{peerHeadline(netPeer.pct)}</p>
                <PeerStrip r={netPeer} you={w.net} />
                <AgeCurve kind="net" age={age} you={w.net} />
              </div>
            </div>
            <p className="sr-only">
              Op {age} jaar ligt het midden voor spaargeld en beleggingen rond {fmtEUR0(finPeer.p50)} en voor netto vermogen rond {fmtEUR0(netPeer.p50)}. Jij hebt {fmtEUR0(w.financial)} en {fmtEUR0(w.net)}.
            </p>
            {age < 29 && (
              <p className="muted small">
                De enquête geeft één cijfer voor iedereen van 16 tot 34 jaar; dat leggen we rond 29 jaar. Daaronder laten we het midden aangroeien van ongeveer {fmtEUR0(START_VALUE)} op je{' '}
                {START_AGE}e. Dat laatste is een aanname, geen meting.
              </p>
            )}
          </>
        )}
      </section>

      {w.financial > 0 && (
        <section>
          <h2 className="section-title">Jouw mix tegenover die van Belgische gezinnen</h2>
          <div className="donut-pair">
            <figure>
              <Donut parts={financialParts} size={160} name="Jouw spaargeld en beleggingen" />
              <figcaption>Jij</figcaption>
            </figure>
            <figure>
              <Donut parts={financialParts.map((p) => ({ key: p.key, v: BE_MIX[p.key as keyof typeof BE_MIX] ?? 0 }))} size={160} name="Spaargeld en beleggingen van alle Belgische gezinnen samen" />
              <figcaption>Belgische gezinnen samen</figcaption>
            </figure>
          </div>
          <div className="legend values">
            {W_CLASSES.filter((c) => c.key !== 'vastgoed' && (mine(c.key) > 0 || (BE_MIX[c.key as keyof typeof BE_MIX] ?? 0) > 0)).map((c) => (
              <span key={c.key}>
                <i className={`key w-${c.key}`} /> {c.label}{' '}
                <b>
                  {fmtPct(mine(c.key))} · {fmtPct(BE_MIX[c.key as keyof typeof BE_MIX] ?? 0)}
                </b>
              </span>
            ))}
          </div>
          <p className="lead">
            Bij jou staat {fmtPct(mine('spaargeld'))} op spaar- en zichtrekeningen, bij Belgische gezinnen samen {fmtPct(BE_MIX.spaargeld)}. In ETF’s en fondsen: {fmtPct(mine('etf'))} tegenover{' '}
            {fmtPct(BE_MIX.etf)}.
            {g && mine('aandelen') > 0 && <> Losse aandelen heeft maar {Math.round(g.shares)} van de 100 gezinnen in de jongste groep.</>}
          </p>
          <p className="muted small">Per soort: eerst jouw deel, dan dat van alle Belgische gezinnen samen. Vastgoed telt hier niet mee. Crypto houdt de enquête niet apart bij: dat zit bij Andere.</p>
        </section>
      )}

      <p className="muted small source">
        Leeftijdsgenoten: {PEER_SOURCE}, tabellen voor België. De enquête geeft het midden per leeftijdsgroep; per exacte leeftijd trekken we dat vloeiend door, en de spreiding daarrond nemen we over van
        alle Belgische gezinnen. Bedragen van 2021, met {Math.round((SINCE_2021 - 1) * 100)}% verhoogd voor de prijsstijging sinds toen. Het gaat om gezinnen, niet om personen. Sectoren: bij benadering,
        volgens de gepubliceerde verdeling van het fonds of de index ({FUNDS.map((f) => f.source).join('; ')}).
      </p>
      </details>
    </div>
  );
}

