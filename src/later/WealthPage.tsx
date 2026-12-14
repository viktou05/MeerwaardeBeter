import type { PlanCtx } from '../App';
import { NumInput } from '../components/ui';
import Icon from '../components/Icon';
import { fmtEUR0 } from '../format';
import { uid } from '../store';
import { POT_KINDS, type Loan, type Plan, type Pot, type PotKind, type Property } from '../plan/types';

export default function WealthPage({ plan, setPlan, portfolioValue, go }: PlanCtx) {
  const edit = <K extends 'pots' | 'properties' | 'loans'>(key: K, id: string, patch: Partial<Plan[K][number]>) =>
    setPlan((d) => ({ ...d, [key]: (d[key] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const remove = (key: 'pots' | 'properties' | 'loans', id: string) => setPlan((d) => ({ ...d, [key]: (d[key] as { id: string }[]).filter((x) => x.id !== id) }));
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
                      <button className="icon" aria-label={`${p.name} verwijderen`} onClick={() => remove('pots', p.id)}>
                        <Icon name="x" />
                      </button>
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
                      <button className="icon" aria-label={`${p.name} verwijderen`} onClick={() => remove('properties', p.id)}>
                        <Icon name="x" />
                      </button>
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
                      <button className="icon" aria-label={`${l.name} verwijderen`} onClick={() => remove('loans', l.id)}>
                        <Icon name="x" />
                      </button>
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
    </div>
  );
}
