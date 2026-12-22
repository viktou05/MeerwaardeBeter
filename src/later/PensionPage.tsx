import type { ReactNode } from 'react';
import type { PlanCtx } from '../App';
import { NumInput } from '../components/ui';
import { emptyPlan, type Plan } from '../plan/types';
import { HoldButton } from '../components/Motion';

function Field(props: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{props.label}</span>
      {props.children}
      {props.hint && <span className="field-hint">{props.hint}</span>}
    </label>
  );
}

export default function PensionPage(ctx: PlanCtx) {
  const { plan, setPlan, go } = ctx;
  const set = <K extends keyof Plan>(k: K, v: Plan[K]) => setPlan((d) => ({ ...d, [k]: v }));
  const num = (k: 'retireAge' | 'endAge' | 'wantMonthly' | 'statePension' | 'inflationPct' | 'returnAfterPct' | 'volAfterPct', fallback: number, unit?: string) => (
    <NumInput value={plan[k]} unit={unit} onChange={(v) => set(k, v ?? fallback)} />
  );
  return (
    <div>
      <div className="page-head">
        <button className="link back" onClick={() => go('tijdlijn')}>
          ← Terug naar je pensioenoverzicht
        </button>
        <h1>Pensioengegevens</h1>
        <p>Wanneer je stopt, wat je dan van de overheid krijgt en wat je wil uitgeven. Bedragen netto, per maand.</p>
      </div>

      <section className="panel">
        <h2>Over jou</h2>
        <div className="fields">
          <Field label="Geboortejaar">
            <NumInput plain value={plan.birthYear} placeholder="bv. 1992" onChange={(v) => set('birthYear', v && v > 1920 ? Math.round(v) : undefined)} />
          </Field>
          <Field label="Pensioenleeftijd" hint="Wettelijk 66 vanaf 2025 en 67 vanaf 2030. Je vroegst mogelijke datum staat op mypension.be.">
            {num('retireAge', 67, 'jaar')}
          </Field>
          <Field label="Rekenen tot leeftijd" hint="Tot wanneer je geld moet meegaan. 90 is een voorzichtige keuze.">
            {num('endAge', 90, 'jaar')}
          </Field>
        </div>
      </section>

      <section className="panel">
        <h2>Na je pensioen</h2>
        <div className="fields">
          <Field
            label="Wettelijk pensioen, netto per maand"
            hint={
              <>
                Je raming staat normaal op mypension.be, maar door de pensioenhervorming toont de Pensioendienst het bedrag pas opnieuw in de tweede helft van 2027. Vul tot dan je laatst gekende raming of een eigen schatting in.{' '}
                <button className="link" onClick={() => go('bestanden')}>
                  Toon de stappen
                </button>
              </>
            }
          >
            {num('statePension', 0, '€')}
          </Field>
          <Field label="Wat je per maand wil uitgeven" hint="In euro’s van vandaag. Vuistregel: 70 à 80% van je huidige netto-inkomen, minder als je woning afbetaald is.">
            {num('wantMonthly', 0, '€')}
          </Field>
        </div>
      </section>

      <section className="panel">
        <h2>Aannames</h2>
        <div className="fields">
          <Field label="Inflatie, % per jaar" hint="Alle bedragen op deze site zijn omgerekend naar de koopkracht van vandaag.">
            {num('inflationPct', 2, '%')}
          </Field>
          <Field label="Rendement na je pensioen, % per jaar" hint="Voor het kapitaal dat je dan stilaan opgebruikt. Meestal voorzichtiger belegd dan nu.">
            {num('returnAfterPct', 3, '%')}
          </Field>
          <Field label="Schommeling na je pensioen, % per jaar" hint="Voor de slaagkans. 6% past bij een voorzichtige mix; vóór je pensioen rekent de site met 15% voor beleggingen, 10% voor pensioensparen en 1 à 3% voor de rest.">
            {num('volAfterPct', 6, '%')}
          </Field>
        </div>
        <p className="muted small">
          Je aanvullend pensioen (groepsverzekering, VAPZ, pensioensparen) vul je in bij{' '}
          <button className="link" onClick={() => go('bezit')}>
            Bezit &amp; schulden
          </button>
          . Daar wordt het een kapitaal op je pensioendatum.
        </p>
      </section>

      <section className="panel quiet">
        <h2>Gegevens</h2>
        <div className="card-actions">
          <button className="secondary" onClick={() => confirm('Je plan en je portefeuille vervangen door het voorbeeld?') && ctx.loadDemo()}>
            Voorbeeld laden
          </button>
          <HoldButton className="danger" ms={1500} aria-label="Je hele plan wissen (Meerwaardebelasting blijft)" onConfirm={() => setPlan(() => emptyPlan())}>
            Houd vast: plan wissen
          </HoldButton>
        </div>
      </section>
    </div>
  );
}
