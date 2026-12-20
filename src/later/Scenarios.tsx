import { useMemo, useState } from 'react';
import type { PlanCtx } from '../App';
import Icon from '../components/Icon';
import { fmtEUR0 } from '../format';
import { project, simulate } from '../plan/engine';
import { coreOf, type Plan } from '../plan/types';
import { uid } from '../store';
import { HoldButton } from '../components/Motion';

/** Bewaarde varianten van je plan, naast elkaar. */
export default function Scenarios({ plan, setPlan, portfolioValue, today, projection, sim }: PlanCtx) {
  const [name, setName] = useState('');
  const year = Number(today.slice(0, 4));
  const saved = useMemo(
    () =>
      plan.scenarios.map((s) => {
        const full: Plan = { ...plan, ...s.plan };
        return { s, p: project(full, year, portfolioValue), sim: simulate(full, year, portfolioValue, 200) };
      }),
    [plan, year, portfolioValue],
  );
  if (!projection) return null;
  const rows = [{ id: 'nu', name: 'Wat er nu in staat', age: plan.retireAge, p: projection, sim, current: true as const }, ...saved.map((x) => ({ id: x.s.id, name: x.s.name, age: x.s.plan.retireAge, p: x.p, sim: x.sim, current: false as const }))];
  const save = () => {
    const n = name.trim() || `Scenario ${plan.scenarios.length + 1}`;
    setPlan((d) => ({ ...d, scenarios: [...d.scenarios, { id: uid(), name: n, plan: coreOf(d) }] }));
    setName('');
  };
  return (
    <section>
      <h2 className="section-title">Scenario’s vergelijken</h2>
      <p className="lead">Bewaar wat er nu in staat, pas daarna iets aan (later stoppen, meer sparen, het huis verkopen) en zie de twee naast elkaar.</p>
      <form
        className="inline scenario-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label htmlFor="scenario-name" className="muted small">
          Naam
        </label>
        <input id="scenario-name" type="text" value={name} placeholder="bv. Stoppen op 63" onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="secondary">
          Bewaar als scenario
        </button>
      </form>
      {plan.scenarios.length > 0 && (
        <div className="table-wrap">
          <table className="scenarios cards">
            <thead>
              <tr>
                <th>Scenario</th>
                <th className="r">Stoppen op</th>
                <th className="r">Per maand</th>
                <th className="r">Verschil met doel</th>
                <th className="r">Kapitaal bij pensioen</th>
                <th className="r">Slaagkans</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.current ? 'current' : ''}>
                  <td data-label="Naam">
                    <strong>{r.name}</strong>
                  </td>
                  <td className="r" data-label="Stoppen op">{r.age}</td>
                  <td className="r" data-label="Per maand">
                    <strong>{r.p ? fmtEUR0(Math.max(0, r.p.income.total)) : '—'}</strong>
                  </td>
                  <td className={`r ${r.p ? (r.p.gap >= -0.5 ? 'pos' : 'neg') : ''}`} data-label="Verschil met doel">{r.p ? `${r.p.gap >= -0.5 ? '+' : '−'} ${fmtEUR0(Math.abs(r.p.gap))}` : '—'}</td>
                  <td className="r" data-label="Kapitaal bij pensioen">{r.p ? fmtEUR0(r.p.capitalAtRetirement) : '—'}</td>
                  <td className="r" data-label="Slaagkans">{r.sim ? `${Math.round(r.sim.success * 100)} op 100` : '—'}</td>
                  <td className="r nowrap">
                    {!r.current && (
                      <>
                        <button
                          className="link"
                          onClick={() => {
                            const sc = plan.scenarios.find((x) => x.id === r.id);
                            if (sc && confirm(`“${sc.name}” laden? Wat er nu in staat wordt vervangen; bewaar het eerst als scenario als je het wil houden.`)) setPlan((d) => ({ ...d, ...structuredClone(sc.plan) }));
                          }}
                        >
                          Laden
                        </button>
                        <HoldButton className="icon hold-ring" aria-label={`${r.name} verwijderen`} onConfirm={() => setPlan((d) => ({ ...d, scenarios: d.scenarios.filter((x) => x.id !== r.id) }))}>
                          <Icon name="x" />
                        </HoldButton>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
