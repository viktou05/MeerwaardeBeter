import type { Ctx } from '../Meerwaarde';
import { Card, DismissButton, Stat, TableWrap, useDismiss } from './ui';
import { fmtEUR, fmtEUR0, fmtNum, fmtDate, signClass } from '../format';
import { runEngine } from '../engine/tax';

export default function Overview({ data, engine, holdings, today, go, update }: Ctx) {
  const year = Number(today.slice(0, 4));
  const y = engine.years.find((x) => x.year === year) ?? engine.years[engine.years.length - 1];
  const totalValue = holdings.reduce((s, h) => s + (h.marketValue ?? 0), 0);
  const latent = holdings.reduce((s, h) => s + (h.latentResult ?? 0), 0);
  const missingPrices = holdings.filter((h) => h.marketValue === undefined);
  const stalePrices = data.assets.filter(
    (a) => holdings.some((h) => h.assetId === a.id) && a.priceDate && daysBetween(a.priceDate, today) > 31,
  );
  const errors = engine.warnings.filter((w) => w.level === 'fout');
  // De aandachtspunten kan je wegklikken; ze komen terug zodra er iets aan verandert.
  const [noteGone, dismissNote] = useDismiss('aandachtspunten', [errors.map((w) => w.message).join('|'), missingPrices.map((h) => h.assetId).join('|'), stalePrices.map((a) => a.id).join('|')].join('#'));
  const assetName = (id: string) => data.assets.find((a) => a.id === id)?.name ?? '?';
  const accName = (id: string) => data.accounts.find((a) => a.id === id)?.name ?? '?';

  const steps = [
    { done: data.accounts.length > 0, label: 'Rekeningen aanmaken', tab: 'instellingen' as const },
    { done: data.startPositions.length > 0, label: 'Posities op 31/12/2025 ingeven', tab: 'start' as const },
    { done: data.transactions.length > 0, label: 'Aan- en verkopen sinds 2026 toevoegen (of importeren)', tab: 'transacties' as const },
    { done: holdings.length > 0 && missingPrices.length === 0, label: 'Huidige koersen invullen', tab: 'koersen' as const },
  ];
  const allDone = steps.every((s) => s.done);
  // Eenmalige melding na de overgang naar FIFO per rekening: wat verandert er aan je cijfers?
  const fifoDiff = data.settings.fifoNotice
    ? runEngine({ ...data, settings: { ...data.settings, fifoScope: 'belastingplichtige' } })
        .years.map((o) => ({ year: o.year, old: o.gains - o.losses, now: (engine.years.find((n) => n.year === o.year)?.gains ?? 0) - (engine.years.find((n) => n.year === o.year)?.losses ?? 0) }))
        .filter((d) => Math.abs(d.old - d.now) > 0.005)
    : [];

  return (
    <div className="stack">
      {!allDone && (
        <Card title="Zo zet je alles klaar">
          <ol className="steps">
            {steps.map((s) => (
              <li key={s.label} className={s.done ? 'done' : ''}>
                <button className="link" onClick={() => go(s.tab)}>
                  {s.done ? '✓ ' : ''}
                  {s.label}
                </button>
              </li>
            ))}
          </ol>
          <p className="muted small">Tip: in Instellingen kan je demogegevens laden om eerst rond te kijken.</p>
        </Card>
      )}

      {data.settings.fifoNotice && (
        <Card title="FIFO rekent nu per rekening" className="warn">
          <p>
            De fiscus past “eerst gekocht, eerst verkocht” toe per effectenrekening, niet over al je rekeningen samen (circulaire 2026/C/74). Later stond op “alle rekeningen samen” en is omgezet.{' '}
            {fifoDiff.length === 0
              ? 'Voor jouw gegevens verandert er niets aan de cijfers.'
              : fifoDiff.map((d) => `Je gerealiseerde meerwaarde ${d.year} gaat van ${fmtEUR(d.old)} naar ${fmtEUR(d.now)}.`).join(' ')}
          </p>
          <div className="card-actions">
            <button onClick={() => update((d) => { d.settings.fifoNotice = false; d.settings.fifoChosen = true; return d; })}>Oké</button>
            <button className="secondary" onClick={() => update((d) => { d.settings.fifoScope = 'belastingplichtige'; d.settings.fifoNotice = false; d.settings.fifoChosen = true; return d; })}>
              Terugzetten naar alle rekeningen samen
            </button>
          </div>
        </Card>
      )}

      <div className="stats">
        <Stat label={`Gerealiseerde meerwaarde ${y.year}`} value={fmtEUR(y.gains - y.losses)} sub={`winst ${fmtEUR0(y.gains)} · verlies ${fmtEUR0(y.losses)}`} />
        <Stat label="Vrijstelling nog over" value={fmtEUR(y.exemptionRemaining)} sub={`van ${fmtEUR0(y.exemptionAvailable)}${y.carryAvailable ? ` (incl. ${fmtEUR0(y.carryAvailable)} overgedragen)` : ''}`} tone="accent" />
        <Stat label={`Geschatte belasting ${y.year}`} value={fmtEUR(y.tax)} sub={y.withheld ? `al ingehouden: ${fmtEUR(y.withheld)}` : 'nog niets ingehouden'} tone={y.tax > 0 ? 'neg' : ''} />
        <Stat
          label={y.balance < 0 ? 'Terug te vragen via aangifte' : 'Nog te betalen via aangifte'}
          value={fmtEUR(Math.abs(y.balance))}
          tone={y.balance < 0 ? 'pos' : y.balance > 0 ? 'neg' : ''}
          sub={y.balance < 0 ? 'bank hield meer in dan verschuldigd' : undefined}
        />
      </div>

      {(errors.length > 0 || missingPrices.length > 0 || stalePrices.length > 0) && !noteGone && (
        <Card title="Aandachtspunten" className="warn" actions={<DismissButton onClick={dismissNote} />}>
          <ul className="list">
            {errors.slice(0, 6).map((w, i) => (
              <li key={i}>{w.message}</li>
            ))}
            {errors.length > 6 && <li>… en nog {errors.length - 6} meldingen (zie Aangifte).</li>}
            {missingPrices.length > 0 && (
              <li>
                Geen huidige koers voor {missingPrices.map((h) => assetName(h.assetId)).join(', ')}.{' '}
                <button className="link" onClick={() => go('koersen')}>Koersen invullen</button>
              </li>
            )}
            {stalePrices.length > 0 && <li>Koersen ouder dan een maand: {stalePrices.map((a) => a.name).join(', ')}.</li>}
          </ul>
        </Card>
      )}

      <Card
        title="Wat je nu bezit"
        actions={
          <span className="muted small">
            Waarde {fmtEUR0(totalValue)} · latent <span className={signClass(latent)}>{fmtEUR0(latent)}</span>
          </span>
        }
      >
        {holdings.length === 0 ? (
          <p className="muted">Nog geen posities. Begin bij “Posities 31/12/2025”.</p>
        ) : (
          <TableWrap>
            <table>
              <thead>
                <tr>
                  <th>Effect</th>
                  <th>Rekening</th>
                  <th className="r">Aantal</th>
                  <th className="r">Fiscale basis</th>
                  <th className="r">Waarde nu</th>
                  <th className="r">Latente meerwaarde</th>
                  <th className="r">Belasting bij verkoop*</th>
                </tr>
              </thead>
              <tbody>
                {holdings.map((h) => {
                  const a = data.assets.find((x) => x.id === h.assetId);
                  return (
                    <tr key={h.key}>
                      <td>
                        {a?.name}
                        {h.hasHistoricalShield && <span className="tag" title="Historische aankoopprijs hoger dan 31/12/2025: verkoop vóór 31/12/2030 kan voordeliger zijn">2030</span>}
                        <div className="muted small">{[a?.ticker, a?.isin].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td>{accName(h.accountId)}</td>
                      <td className="r">{fmtNum(h.quantity)}</td>
                      <td className="r">{fmtEUR(h.fiscalBasis)}</td>
                      <td className="r">
                        {fmtEUR(h.marketValue)}
                        {a?.priceDate && <div className="muted small">{fmtDate(a.priceDate)}</div>}
                      </td>
                      <td className={`r ${signClass(h.latentResult)}`}>{fmtEUR(h.latentResult)}</td>
                      <td className="r">{h.latentResult !== undefined ? fmtEUR(Math.max(0, h.latentResult) * (data.settings.taxRate / 100)) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
        <p className="muted small">* Zonder vrijstelling, per positie. Wat je echt betaalt hangt af van je resterende vrijstelling: zie de Planner.</p>
      </Card>
    </div>
  );
}

function daysBetween(a: string, b: string) {
  return (new Date(b).getTime() - new Date(a).getTime()) / 86400000;
}
