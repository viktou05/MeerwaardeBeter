import type { PlanCtx } from '../App';
import { NumInput } from '../components/ui';
import { fmtEUR0 } from '../format';
import { byRetireAge } from '../plan/engine';
import { FISCAL_2026 as F } from '../plan/types';

/** Het maandbedrag voor elke pensioenleeftijd; klik om die leeftijd te kiezen. */
export function WhatIf({ plan, setPlan, portfolioValue, today }: PlanCtx) {
  const rows = byRetireAge(plan, Number(today.slice(0, 4)), portfolioValue);
  if (rows.length < 2) return null;
  const earliest = rows.find((r) => r.gap >= -0.5);
  return (
    <section>
      <h2 className="section-title">Wat als je vroeger of later stopt</h2>
      <p className="lead">
        {earliest
          ? earliest.age === rows[0].age
            ? `Zelfs op je ${earliest.age}e haal je de ${fmtEUR0(plan.wantMonthly)} die je wil.`
            : `Vanaf je ${earliest.age}e haal je de ${fmtEUR0(plan.wantMonthly)} die je wil.`
          : `Met wat er nu in staat haal je de ${fmtEUR0(plan.wantMonthly)} op geen enkele leeftijd tot 70.`}
      </p>
      <div className="whatif" role="group" aria-label="Pensioenleeftijd kiezen">
        {rows.map((r) => (
          <button key={r.age} className={`${r.age === plan.retireAge ? 'on' : ''} ${r.gap >= -0.5 ? 'ok' : ''}`} aria-pressed={r.age === plan.retireAge} onClick={() => setPlan((d) => ({ ...d, retireAge: r.age }))}>
            <span className="wi-age">{r.age}</span>
            <span className="wi-total">{fmtEUR0(Math.max(0, r.total))}</span>
            <span className="wi-gap">{r.gap >= -0.5 ? `+ ${fmtEUR0(r.gap)}` : `− ${fmtEUR0(-r.gap)}`}</span>
          </button>
        ))}
      </div>
      <p className="muted small">
        Je wettelijk pensioen is hier op elke leeftijd even hoog gerekend. In werkelijkheid krijg je minder als je vroeger stopt. Vervroegd pensioen kan pas op 60 met 44 loopbaanjaren, op 61 met 43
        of op 63 met 42. Voor pensioenen die ingaan vanaf 2027 telt een loopbaanjaar strenger mee en gaat er bij vervroegd stoppen meestal een malus af; je eigen vroegste datum staat op mypension.be.
      </p>
    </section>
  );
}

function Room(props: { label: string; used: number; max: number; note: string; children?: React.ReactNode }) {
  const left = Math.max(0, props.max - props.used);
  const pct = props.max > 0 ? Math.min(100, (props.used / props.max) * 100) : 0;
  return (
    <div className="room">
      <div className="room-head">
        <strong>{props.label}</strong>
        <span>{left > 0.5 ? `nog ${fmtEUR0(left)} ruimte` : 'volledig benut'}</span>
      </div>
      <div className="meter" role="img" aria-label={`${fmtEUR0(props.used)} van ${fmtEUR0(props.max)} gebruikt`}>
        <div style={{ width: `${pct}%` }} />
      </div>
      <div className="room-foot">
        {props.children}
        <span className="muted small">{props.note}</span>
      </div>
    </div>
  );
}

/** Fiscale ruimte van het lopende jaar: wat je nog kan storten of vrij kan verkopen. */
export function TaxRoom({ plan, setPlan, exemption, go }: PlanCtx) {
  const f = plan.fiscal && plan.fiscal.year === exemption.year ? plan.fiscal : { year: exemption.year, pensioensparen: 0, highCeiling: false, langetermijn: 0 };
  const set = (patch: Partial<typeof f>) => setPlan((d) => ({ ...d, fiscal: { ...f, ...patch } }));
  const psMax = f.highCeiling ? F.psHigh : F.psLow;
  const psGain = Math.min(f.pensioensparen, psMax) * (f.highCeiling ? F.psHighRate : F.psLowRate);
  const ltsGain = Math.min(f.langetermijn, F.lts) * F.ltsRate;
  return (
    <section>
      <h2 className="section-title">Nog te benutten in {exemption.year}</h2>
      <div className="rooms">
        <Room label="Pensioensparen" used={f.pensioensparen} max={psMax} note={`Belastingvoordeel tot nu: ${fmtEUR0(psGain)}. Het plafond van € 1.350 (25%) loont pas als je meer dan € 1.260 stort; anders is € 1.050 (30%) beter.`}>
          <label className="inline">
            Al gestort <NumInput value={f.pensioensparen} unit="€" onChange={(v) => set({ pensioensparen: v ?? 0 })} />
          </label>
          <label className="inline check">
            <input type="checkbox" checked={f.highCeiling} onChange={(e) => set({ highCeiling: e.target.checked })} /> Ik koos het plafond van € 1.350
          </label>
        </Room>
        <Room label="Langetermijnsparen" used={f.langetermijn} max={F.lts} note={`Belastingvoordeel tot nu: ${fmtEUR0(ltsGain)}. € 2.450 is het maximum; je eigen plafond hangt af van je inkomen en deelt een korf met oudere woonkredieten.`}>
          <label className="inline">
            Al gestort <NumInput value={f.langetermijn} unit="€" onChange={(v) => set({ langetermijn: v ?? 0 })} />
          </label>
        </Room>
        <Room label="Vrijstelling meerwaardebelasting" used={Math.max(0, exemption.available - exemption.remaining)} max={exemption.available} note="Zoveel winst kan je dit jaar nog belastingvrij nemen. Tot € 1.000 onbenutte ruimte schuift door naar volgend jaar.">
          <button className="link" onClick={() => go('meerwaarde')}>
            Open de planner
          </button>
        </Room>
      </div>
    </section>
  );
}
