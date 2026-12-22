import type { ReactNode } from 'react';
import type { PlanCtx } from '../App';
import { NumInput } from '../components/ui';
import { fmtEUR0 } from '../format';
import { protection, RIZIV } from '../plan/protection';
import { emptyProtection, type Family, type Protection } from '../plan/types';
import { StackBar } from './Chart';

function Field(props: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{props.label}</span>
      {props.children}
      {props.hint && <span className="field-hint">{props.hint}</span>}
    </label>
  );
}

const FAMILY: Record<Family, string> = { gezinslast: 'Met gezinslast', alleenstaand: 'Alleenstaand', samenwonend: 'Samenwonend, partner heeft inkomen' };

function Verdict({ gap, what }: { gap: number; what: string }) {
  return <p className={`verdict ${gap < -0.5 ? 'neg' : 'pos'}`}>{gap < -0.5 ? `${fmtEUR0(-gap)} per maand te weinig ${what}.` : `${fmtEUR0(gap)} per maand over ${what}.`}</p>;
}

export default function ProtectionPage({ plan, setPlan, portfolioValue }: PlanCtx) {
  const pr = plan.protection ?? emptyProtection();
  const set = (patch: Partial<Protection>) => setPlan((d) => ({ ...d, protection: { ...(d.protection ?? emptyProtection()), ...patch } }));
  const liquid = plan.pots.reduce((s, p) => s + p.value, 0) + (plan.includePortfolio ? portfolioValue : 0);
  const r = protection(plan, pr, liquid);
  const euro = (k: keyof Protection, optional = false) => <NumInput value={pr[k] as number | undefined} unit="€" placeholder={optional ? 'berekend' : undefined} onChange={(v) => set({ [k]: optional ? v : (v ?? 0) })} />;
  const started = pr.needDisabled > 0 || pr.needSurvivors > 0 || pr.grossMonthly > 0;

  return (
    <div>
      <div className="page-head">
        <h1>Bescherming</h1>
        <p>Wat komt er per maand binnen als je lang ziek wordt, of als je er niet meer bent? En is dat genoeg voor wie achterblijft?</p>
      </div>

      <section className="panel">
        <h2>Jouw situatie</h2>
        <div className="fields">
          <Field label="Statuut">
            <select value={pr.employee ? 'w' : 'a'} onChange={(e) => set({ employee: e.target.value === 'w' })}>
              <option value="w">Werknemer</option>
              <option value="a">Zelfstandige of ambtenaar</option>
            </select>
          </Field>
          <Field label="Brutoloon per maand" hint="Staat op je loonbrief. Voor werknemers berekent de site hiermee de ziekte-uitkering.">
            {euro('grossMonthly')}
          </Field>
          <Field label="Gezinssituatie" hint="Bepaalt het percentage van je uitkering na één jaar ziekte.">
            <select value={pr.family} onChange={(e) => set({ family: e.target.value as Family })}>
              {(Object.keys(FAMILY) as Family[]).map((f) => (
                <option key={f} value={f}>
                  {FAMILY[f]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Netto-inkomen van je partner per maand" hint="0 als je alleen bent.">
            {euro('partnerIncome')}
          </Field>
        </div>
      </section>

      <section className="panel">
        <h2>Als je lang ziek wordt</h2>
        <div className="fields">
          <Field label="Wat je gezin dan per maand nodig heeft" hint="Meestal je huidige uitgaven: de lening en de vaste kosten lopen door.">
            {euro('needDisabled')}
          </Field>
          <Field label="Verzekering gewaarborgd inkomen, per maand" hint="De rente uit je polis, via je werkgever of zelf afgesloten. 0 als je er geen hebt.">
            {euro('insuredDisability')}
          </Field>
          <Field label="Uitkering eerste jaar (eigen cijfer)" hint={pr.employee ? 'Laat leeg om te rekenen met 60% van je begrensd brutoloon.' : 'Vul het bedrag in dat je ziekenfonds of statuut voorziet.'}>
            {euro('ownBenefitYear1', true)}
          </Field>
          <Field label="Uitkering na één jaar (eigen cijfer)" hint={pr.employee ? 'Laat leeg om te rekenen met 65, 55 of 40% volgens je gezinssituatie.' : 'Vul het bedrag in dat je ziekenfonds of statuut voorziet.'}>
            {euro('ownBenefitLater', true)}
          </Field>
        </div>
        {started && (
          <div className="outcomes">
            {[
              { title: 'Het eerste jaar', d: r.year1 },
              { title: 'Na één jaar', d: r.later },
            ].map(({ title, d }) => (
              <div key={title} className="outcome">
                <h3>{title}</h3>
                <div className="outcome-total">
                  {fmtEUR0(d.total)} <span>per maand</span>
                </div>
                <Verdict gap={d.gap} what="tegenover wat je gezin nodig heeft" />
                <StackBar
                  want={d.need}
                  wantLabel="Nodig"
                  parts={[
                    { key: 'state', label: 'Ziekte-uitkering', v: d.benefit },
                    { key: 'capital', label: 'Verzekering', v: d.insured },
                    { key: 'partner', label: 'Partner', v: d.partner },
                  ]}
                />
              </div>
            ))}
          </div>
        )}
        <p className="muted small">
          De uitkering is een brutobedrag; er gaat nog bedrijfsvoorheffing af. Werknemers krijgen de eerste maand hun loon van de werkgever. Gerekend met de RIZIV-maxima vanaf 1 september 2026: € {RIZIV.year1MaxDay.toLocaleString('nl-BE')} per dag in het eerste jaar, daarna € {RIZIV.laterMaxDay.gezinslast.toLocaleString('nl-BE')}, € {RIZIV.laterMaxDay.alleenstaand.toLocaleString('nl-BE')} of € {RIZIV.laterMaxDay.samenwonend.toLocaleString('nl-BE')} volgens je gezinssituatie. De percentages (60% in het eerste jaar, daarna 65, 55 of 40%) en de maxima komen van het RIZIV; nagekeken in december 2026.
        </p>
      </section>

      <section className="panel">
        <h2>Als je er niet meer bent</h2>
        <div className="fields">
          <Field label="Wat je gezin dan per maand nodig heeft" hint="Vaak 70 à 80% van de huidige uitgaven.">
            {euro('needSurvivors')}
          </Field>
          <Field label="Overlevingspensioen of overgangsuitkering, per maand" hint="Overlevingspensioen: 80% van jouw pensioen aan gezinstarief, als jullie minstens een jaar getrouwd zijn en je partner oud genoeg is (51 jaar in 2026; die leeftijd stijgt elk jaar). Jonger: een tijdelijke overgangsuitkering. Samenwonenden krijgen niets.">
            {euro('survivorPension')}
          </Field>
          <Field label="Overlijdensdekking, kapitaal" hint="Uit je groepsverzekering of een eigen polis. Staat in je dossier op mypension.be.">
            {euro('deathCover')}
          </Field>
          <Field label="Leningen gedekt door schuldsaldoverzekering" hint="100% als de verzekering de hele lening afbetaalt.">
            <NumInput value={pr.loansCoveredPct} unit="%" onChange={(v) => set({ loansCoveredPct: v ?? 0 })} />
          </Field>
          <Field label="Hoeveel jaar het geld moet meegaan" hint="Bijvoorbeeld tot je jongste kind op eigen benen staat.">
            <NumInput value={pr.years} unit="jaar" onChange={(v) => set({ years: v ?? 1 })} />
          </Field>
        </div>
        {started && (
          <div className="outcomes">
            <div className="outcome">
              <h3>Voor wie achterblijft</h3>
              <div className="outcome-total">
                {fmtEUR0(r.death.total)} <span>per maand, {Math.max(1, pr.years)} jaar lang</span>
              </div>
              <Verdict gap={r.death.gap} what="tegenover wat je gezin nodig heeft" />
              <StackBar
                want={r.death.need}
                wantLabel="Nodig"
                parts={[
                  { key: 'state', label: 'Overlevingspensioen', v: r.death.pension },
                  { key: 'capital', label: 'Uit kapitaal', v: r.death.fromCapital },
                  { key: 'partner', label: 'Partner', v: r.death.partner },
                ]}
              />
              {r.death.extraCover > 0.5 && (
                <p className="lead">
                  Een extra overlijdensdekking van <strong>{fmtEUR0(r.death.extraCover)}</strong> dicht het gat.
                </p>
              )}
            </div>
          </div>
        )}
        <p className="muted small">
          Vrij kapitaal: {fmtEUR0(liquid)} spaargeld en beleggingen + {fmtEUR0(pr.deathCover)} dekking − {fmtEUR0(r.death.uncoveredLoans)} onverzekerde leningen = {fmtEUR0(r.death.capital)}. Pensioenpotjes zijn hier aan hun huidige waarde geteld, zonder afhouding; erfbelasting is niet meegerekend. De regels voor het overlevingspensioen veranderen met de pensioenhervorming: kijk je eigen bedrag na bij de Pensioendienst.
        </p>
      </section>
    </div>
  );
}
