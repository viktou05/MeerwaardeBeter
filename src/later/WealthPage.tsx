import type { PlanCtx } from '../App';
import { NumInput } from '../components/ui';
import Icon from '../components/Icon';
import { fmtDate, fmtEUR0 } from '../format';
import { uid } from '../store';
import { POT_KINDS, type Loan, type Plan, type Pot, type PotKind, type Property } from '../plan/types';
import { HoldButton } from '../components/Motion';

export default function WealthPage({ plan, setPlan, portfolioValue, go, today, projection }: PlanCtx) {
  const edit = <K extends 'pots' | 'properties' | 'loans' | 'events'>(key: K, id: string, patch: Partial<Plan[K][number]>) =>
    setPlan((d) => ({ ...d, [key]: (d[key] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const remove = (key: 'pots' | 'properties' | 'loans' | 'events', id: string) => setPlan((d) => ({ ...d, [key]: (d[key] as { id: string }[]).filter((x) => x.id !== id) }));
  const addPot = (kind: PotKind) =>
    setPlan((d) => ({ ...d, pots: [...d.pots, { id: uid(), kind, name: POT_KINDS[kind].label, value: 0, yearly: 0, returnPct: POT_KINDS[kind].returnPct, payoutTaxPct: POT_KINDS[kind].payoutTaxPct }] }));

  const potTotal = plan.pots.reduce((s, p) => s + p.value, 0) + (plan.includePortfolio ? portfolioValue : 0);
  const propTotal = plan.properties.reduce((s, p) => s + p.value, 0);
  const loanTotal = plan.loans.reduce((s, l) => s + l.balance, 0);

  return (
    <div>
      <div className="page-head">
        <h1>Bezit &amp; schulden</h1>
        <p>
          Wat je vandaag hebt en wat er elk jaar bijkomt. Vandaag samen <strong>{fmtEUR0(potTotal + propTotal - loanTotal)}</strong>.
        </p>
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>Spaargeld, beleggingen en pensioenpotjes</h2>
          <span className="sum">{fmtEUR0(potTotal)}</span>
        </div>
        {plan.pots.length > 0 && (
          <div className="table-wrap">
            <table className="edit cards">
              <thead>
                <tr>
                  <th>Naam</th>
                  <th>Soort</th>
                  <th className="r">Waarde nu</th>
                  <th className="r">Erbij per jaar</th>
                  <th className="r">Rendement %</th>
                  <th className="r">Af bij uitkering %</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {plan.pots.map((p: Pot) => (
                  <tr key={p.id}>
                    <td data-label="Naam">
                      <input className="plain" value={p.name} aria-label="Naam" onChange={(e) => edit('pots', p.id, { name: e.target.value })} />
                    </td>
                    <td data-label="Soort">
                      <select
                        value={p.kind}
                        aria-label="Soort"
                        onChange={(e) => {
                          const kind = e.target.value as PotKind;
                          edit('pots', p.id, { kind, returnPct: POT_KINDS[kind].returnPct, payoutTaxPct: POT_KINDS[kind].payoutTaxPct });
                        }}
                      >
                        {(Object.keys(POT_KINDS) as PotKind[]).map((k) => (
                          <option key={k} value={k}>
                            {POT_KINDS[k].label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="r" data-label="Waarde nu">
                      <NumInput value={p.value} ariaLabel="Waarde nu" unit="€" onChange={(v) => edit('pots', p.id, { value: v ?? 0 })} />
                    </td>
                    <td className="r" data-label="Erbij per jaar">
                      <NumInput value={p.yearly} ariaLabel="Erbij per jaar" unit="€" onChange={(v) => edit('pots', p.id, { yearly: v ?? 0 })} />
                    </td>
                    <td className="r" data-label="Rendement">
                      <NumInput className="narrow" value={p.returnPct} ariaLabel="Rendement" unit="%" onChange={(v) => edit('pots', p.id, { returnPct: v ?? 0 })} />
                    </td>
                    <td className="r" data-label="Af bij uitkering">
                      <NumInput className="narrow" value={p.payoutTaxPct} ariaLabel="Af bij uitkering" unit="%" onChange={(v) => edit('pots', p.id, { payoutTaxPct: v ?? 0 })} />
                    </td>
                    <td className="r actions">
                      <HoldButton className="icon hold-ring" aria-label={`${p.name} verwijderen`} onConfirm={() => remove('pots', p.id)}>
                        <Icon name="x" />
                      </HoldButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="add-row">
          <span className="muted small">Toevoegen:</span>
          {(Object.keys(POT_KINDS) as PotKind[]).map((k) => (
            <button key={k} className="chip" title={POT_KINDS[k].hint} onClick={() => addPot(k)}>
              <Icon name="plus" size={14} /> {POT_KINDS[k].label}
            </button>
          ))}
        </div>
        <label className="inline check">
          <input type="checkbox" checked={plan.includePortfolio} onChange={(e) => setPlan((d) => ({ ...d, includePortfolio: e.target.checked }))} />
          <span>
            Tel de portefeuille uit{' '}
            <button className="link" onClick={() => go('meerwaarde')}>
              Meerwaardebelasting
            </button>{' '}
            mee ({fmtEUR0(portfolioValue)} aan huidige koersen), aan
          </span>
          <NumInput className="narrow" value={plan.portfolioReturnPct} ariaLabel="Rendement portefeuille" unit="%" onChange={(v) => setPlan((d) => ({ ...d, portfolioReturnPct: v ?? 0 }))} />
          <span>per jaar</span>
        </label>
        <p className="muted small">
          Zet een belegging dus óf hier, óf in Meerwaardebelasting, niet op beide plaatsen. “Af bij uitkering” is een ruwe schatting van belasting en bijdragen op het moment dat het potje vrijkomt; pas ze aan als je je eigen cijfers kent.
        </p>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Vastgoed</h2>
          <span className="sum">{fmtEUR0(propTotal)}</span>
        </div>
        {plan.properties.length > 0 && (
          <div className="table-wrap">
            <table className="edit cards">
              <thead>
                <tr>
                  <th>Naam</th>
                  <th className="r">Waarde nu</th>
                  <th className="r">Stijging % per jaar</th>
                  <th className="r">Netto huur per maand</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {plan.properties.map((p: Property) => (
                  <tr key={p.id}>
                    <td data-label="Naam">
                      <input className="plain" value={p.name} aria-label="Naam" onChange={(e) => edit('properties', p.id, { name: e.target.value })} />
                    </td>
                    <td className="r" data-label="Waarde nu">
                      <NumInput value={p.value} ariaLabel="Waarde nu" unit="€" onChange={(v) => edit('properties', p.id, { value: v ?? 0 })} />
                    </td>
                    <td className="r" data-label="Stijging">
                      <NumInput className="narrow" value={p.growthPct} ariaLabel="Stijging" unit="%" onChange={(v) => edit('properties', p.id, { growthPct: v ?? 0 })} />
                    </td>
                    <td className="r" data-label="Huur per maand">
                      <NumInput value={p.rentMonthly} ariaLabel="Huur per maand" unit="€" onChange={(v) => edit('properties', p.id, { rentMonthly: v ?? 0 })} />
                    </td>
                    <td className="r actions">
                      <HoldButton className="icon hold-ring" aria-label={`${p.name} verwijderen`} onConfirm={() => remove('properties', p.id)}>
                        <Icon name="x" />
                      </HoldButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="add-row">
          <button className="chip" onClick={() => setPlan((d) => ({ ...d, properties: [...d.properties, { id: uid(), name: d.properties.length ? 'Tweede pand' : 'Eigen woning', value: 0, growthPct: 3, rentMonthly: 0 }] }))}>
            <Icon name="plus" size={14} /> Pand
          </button>
        </div>
        <p className="muted small">Je eigen woning telt mee in je vermogen, maar niet in je maandbedrag: je woont erin. Huur telt wel mee als inkomen.</p>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Leningen</h2>
          <span className="sum">{loanTotal > 0 ? `− ${fmtEUR0(loanTotal)}` : fmtEUR0(0)}</span>
        </div>
        {plan.loans.length > 0 && (
          <div className="table-wrap">
            <table className="edit cards">
              <thead>
                <tr>
                  <th>Naam</th>
                  <th className="r">Openstaand saldo</th>
                  <th className="r">Rentevoet %</th>
                  <th className="r">Maandlast</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {plan.loans.map((l: Loan) => (
                  <tr key={l.id}>
                    <td data-label="Naam">
                      <input className="plain" value={l.name} aria-label="Naam" onChange={(e) => edit('loans', l.id, { name: e.target.value })} />
                    </td>
                    <td className="r" data-label="Openstaand saldo">
                      <NumInput value={l.balance} ariaLabel="Openstaand saldo" unit="€" onChange={(v) => edit('loans', l.id, { balance: v ?? 0 })} />
                    </td>
                    <td className="r" data-label="Rentevoet">
                      <NumInput className="narrow" value={l.ratePct} ariaLabel="Rentevoet" unit="%" onChange={(v) => edit('loans', l.id, { ratePct: v ?? 0 })} />
                    </td>
                    <td className="r" data-label="Maandlast">
                      <NumInput value={l.monthly} ariaLabel="Maandlast" unit="€" onChange={(v) => edit('loans', l.id, { monthly: v ?? 0 })} />
                    </td>
                    <td className="r actions">
                      <HoldButton className="icon hold-ring" aria-label={`${l.name} verwijderen`} onConfirm={() => remove('loans', l.id)}>
                        <Icon name="x" />
                      </HoldButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="add-row">
          <button className="chip" onClick={() => setPlan((d) => ({ ...d, loans: [...d.loans, { id: uid(), name: 'Woonkrediet', balance: 0, ratePct: 3, monthly: 0 }] }))}>
            <Icon name="plus" size={14} /> Lening
          </button>
        </div>
        <p className="muted small">
          Saldo, rentevoet en maandlast staan in de aflossingstabel van je bank.{' '}
          <button className="link" onClick={() => go('bestanden')}>
            Waar vind ik die?
          </button>
        </p>
      </section>
      <section className="panel">
        <div className="panel-head">
          <h2>Eenmalige bedragen</h2>
        </div>
        <p className="muted small">Een erfenis, de verkoop van een pand, een schenking aan je kinderen, een verbouwing. Een uitgave vul je in met een minteken.</p>
        {plan.events.length > 0 && (
          <div className="table-wrap">
            <table className="edit cards">
              <thead>
                <tr>
                  <th>Naam</th>
                  <th className="r">Op leeftijd</th>
                  <th className="r">Bedrag</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {plan.events.map((e) => (
                  <tr key={e.id}>
                    <td data-label="Naam">
                      <input className="plain" value={e.label} aria-label="Naam" onChange={(ev) => edit('events', e.id, { label: ev.target.value })} />
                    </td>
                    <td className="r" data-label="Op leeftijd">
                      <NumInput className="narrow" value={e.age} ariaLabel="Op leeftijd" unit="jaar" onChange={(v) => edit('events', e.id, { age: Math.round(v ?? 0) })} />
                    </td>
                    <td className="r" data-label="Bedrag">
                      <NumInput value={e.amount} ariaLabel="Bedrag" unit="€" onChange={(v) => edit('events', e.id, { amount: v ?? 0 })} />
                    </td>
                    <td className="r actions">
                      <HoldButton className="icon hold-ring" aria-label={`${e.label} verwijderen`} onConfirm={() => remove('events', e.id)}>
                        <Icon name="x" />
                      </HoldButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="add-row">
          <button className="chip" onClick={() => setPlan((d) => ({ ...d, events: [...d.events, { id: uid(), label: 'Erfenis', age: Math.max((projection?.ageNow ?? 40) + 10, 50), amount: 0 }] }))}>
            <Icon name="plus" size={14} /> Eenmalig bedrag
          </button>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Je stand door de tijd</h2>
          <button
            className="secondary"
            onClick={() =>
              setPlan((d) => ({
                ...d,
                snapshots: [...d.snapshots.filter((x) => x.date !== today), { date: today, liquid: potTotal, property: propTotal, debt: loanTotal }].sort((a, b) => a.date.localeCompare(b.date)),
              }))
            }
          >
            Stand van vandaag vastleggen
          </button>
        </div>
        {plan.snapshots.length === 0 ? (
          <p className="muted small">Leg af en toe je stand vast, bijvoorbeeld elk kwartaal. Zo zie je of je vermogen echt groeit zoals de tijdlijn voorspelt.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Datum</th>
                  <th className="r">Spaargeld en beleggingen</th>
                  <th className="r">Vastgoed</th>
                  <th className="r">Leningen</th>
                  <th className="r">Totaal</th>
                  <th className="r">Sinds vorige</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {plan.snapshots.map((x, i) => {
                  const tot = x.liquid + x.property - x.debt;
                  const prev = i > 0 ? plan.snapshots[i - 1] : undefined;
                  const diff = prev ? tot - (prev.liquid + prev.property - prev.debt) : undefined;
                  return (
                    <tr key={x.date}>
                      <td className="nowrap">{fmtDate(x.date)}</td>
                      <td className="r">{fmtEUR0(x.liquid)}</td>
                      <td className="r">{fmtEUR0(x.property)}</td>
                      <td className="r">{fmtEUR0(x.debt)}</td>
                      <td className="r">
                        <strong>{fmtEUR0(tot)}</strong>
                      </td>
                      <td className={`r ${diff === undefined ? '' : diff >= 0 ? 'pos' : 'neg'}`}>{diff === undefined ? '—' : `${diff >= 0 ? '+' : '−'} ${fmtEUR0(Math.abs(diff))}`}</td>
                      <td className="r">
                        <HoldButton className="icon hold-ring" aria-label={`Stand van ${fmtDate(x.date)} verwijderen`} onConfirm={() => setPlan((d) => ({ ...d, snapshots: d.snapshots.filter((y) => y.date !== x.date) }))}>
                          <Icon name="x" />
                        </HoldButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
