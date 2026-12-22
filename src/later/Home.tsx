import { useState } from 'react';
import type { PlanCtx } from '../App';
import { NumInput } from '../components/ui';
import { fmtEUR0 } from '../format';
import WealthChart, { IncomeBar } from './Chart';
import { TaxRoom, WhatIf } from './Extras';
import Scenarios from './Scenarios';

export default function Home(ctx: PlanCtx) {
  const { plan, setPlan, projection: p, portfolioValue, go, sim, loadDemo, openSync } = ctx;
  const [year, setYear] = useState<number | undefined>();
  if (!p) {
    return (
      <section className="start">
        <h1>Hoeveel heb je per maand als je stopt met werken?</h1>
        <p className="lead">Vul in wat je hebt en wat je opbouwt. Later rekent door tot je 90e en toont of het genoeg is. Alles blijft in je browser.</p>
        <form
          className="start-field"
          onSubmit={(e) => {
            e.preventDefault();
            if (year && year > 1920 && year <= new Date().getFullYear()) setPlan((d) => ({ ...d, birthYear: Math.round(year) }));
          }}
        >
          <label htmlFor="birth">In welk jaar ben je geboren?</label>
          <div className="inline">
            <NumInput plain id="birth" value={year} placeholder="bv. 1992" autoFocus onChange={setYear} />
            <button type="submit" disabled={!year || year <= 1920 || year > new Date().getFullYear()}>
              Reken uit
            </button>
          </div>
        </form>
        <p className="muted">
          Liever eerst rondkijken?{' '}
          <button className="link" onClick={loadDemo}>
            Laad een voorbeeld
          </button>
          {' · '}
          <button className="link" onClick={openSync}>
            Gegevens terughalen met je synchronisatiecode
          </button>
        </p>
      </section>
    );
  }

  const short = p.gap < -0.5;
  const hasProperty = plan.properties.length > 0 || plan.loans.length > 0;
  const todo = [
    { show: plan.statePension <= 0, text: 'Je wettelijk pensioen ontbreekt. Vul je laatst gekende raming van mypension.be in, of een eigen schatting.', label: 'Invullen', to: 'pensioen' as const },
    { show: plan.pots.length === 0 && !(plan.includePortfolio && portfolioValue > 0), text: 'Er staat nog geen spaargeld, belegging of pensioenpotje in.', label: 'Bezit toevoegen', to: 'bezit' as const },
    { show: p.neverRepaid.length > 0, text: `De maandlast van ${p.neverRepaid.join(' en ')} dekt de rente niet: die lening raakt zo nooit afbetaald.`, label: 'Nakijken', to: 'bezit' as const },
  ].filter((t) => t.show);

  return (
    <div className="home">
      <section className="answer">
        <h1 className="kicker">Wat je per maand hebt vanaf je {p.retireAge}e, in euro’s van vandaag</h1>
        <div className="big">
          {fmtEUR0(Math.max(0, p.income.total))} <span>per maand</span>
        </div>
        <p className={`verdict ${short ? 'neg' : 'pos'}`}>
          {short ? `Dat is ${fmtEUR0(-p.gap)} minder dan de ${fmtEUR0(plan.wantMonthly)} die je wil.` : `Dat is ${fmtEUR0(p.gap)} meer dan de ${fmtEUR0(plan.wantMonthly)} die je wil.`}
        </p>
        {short && Number.isFinite(p.extraSavingMonthly) && (
          <p className="lead">
            Beleg vanaf nu <strong>{fmtEUR0(p.extraSavingMonthly)} per maand</strong> extra aan {plan.portfolioReturnPct.toLocaleString('nl-BE')}% en het gat is dicht.
          </p>
        )}
        {p.depletedAt !== undefined && <p className="lead">Geef je toch {fmtEUR0(plan.wantMonthly)} per maand uit, dan is je kapitaal op als je {p.depletedAt} bent.</p>}

        <div className="knobs">
          <label>
            <span>
              Pensioenleeftijd <b>{plan.retireAge}</b>
            </span>
            <input type="range" min={Math.max(55, Math.min(p.ageNow, 70))} max={70} step={1} value={plan.retireAge} onChange={(e) => setPlan((d) => ({ ...d, retireAge: Number(e.target.value) }))} />
          </label>
          <label>
            <span>Ik wil per maand</span>
            <NumInput value={plan.wantMonthly} unit="€" onChange={(v) => setPlan((d) => ({ ...d, wantMonthly: v ?? 0 }))} />
          </label>
        </div>
        <p className="muted small">
          <button className="link" onClick={() => go('pensioen')}>
            Pensioengegevens aanpassen
          </button>{' '}
          (wettelijk pensioen, inflatie, rendement na je pensioen)
        </p>
      </section>

      <section>
        <h2 className="section-title">Waar dat bedrag vandaan komt</h2>
        <IncomeBar p={p} want={plan.wantMonthly} />
      </section>

      <section>
        <h2 className="section-title">Je vermogen van nu tot je {p.rows[p.rows.length - 1].age}e</h2>
        <WealthChart p={p} showTotal={hasProperty} events={plan.events} sim={sim} />
        {sim && (
          <p className="chance">
            <strong>{Math.round(sim.success * 100)} op 100</strong> gesimuleerde beursverlopen: in zoveel gevallen gaat je geld mee tot je {p.rows[p.rows.length - 1].age}e als je {fmtEUR0(plan.wantMonthly)} per maand uitgeeft.
            <span className="muted small"> De blauwe lijn is het verwachte verloop; de band toont hoe ver goede en slechte beursjaren daarvan kunnen afwijken.</span>
          </p>
        )}
        <p className="muted small">
          Op je {p.retireAge}e staat er {fmtEUR0(p.capitalAtRetirement)} klaar
          {p.payoutTax > 0.5 ? `, na ${fmtEUR0(p.payoutTax)} afhoudingen bij uitkering` : ''}. Daarna gaat er elk jaar af wat je boven je pensioen en huur wil uitgeven.
        </p>
      </section>

      <WhatIf {...ctx} />

      <Scenarios {...ctx} />

      <TaxRoom {...ctx} />

      {todo.length > 0 && (
        <section className="todo">
          <h2 className="section-title">Nog aan te vullen</h2>
          <ul>
            {todo.map((t) => (
              <li key={t.text}>
                {t.text}{' '}
                <button className="link" onClick={() => go(t.to)}>
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
