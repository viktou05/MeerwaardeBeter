import { useState } from 'react';
import type { PlanCtx } from '../App';
import { NumInput } from '../components/ui';
import type { AssetType } from '../engine/types';
import { fmtDate, fmtEUR0 } from '../format';
import { BE_MIX, groupFor, PEER_SOURCE, peerHeadline, placeIn, SINCE_2021, type PeerResult } from '../plan/peers';
import { demoPlan } from '../plan/types';
import { W_CLASSES, type Wealth, type WClass } from '../plan/wealth';

const ASSET_TYPES: AssetType[] = ['ETF', 'Fonds', 'Aandeel', 'Obligatie', 'Crypto', 'Andere'];
const label = (k: WClass) => W_CLASSES.find((c) => c.key === k)!.label;
const pct = (v: number, total: number) => (total > 0 ? (v / total) * 100 : 0);
const fmtPct = (p: number) => `${p < 1 && p > 0 ? '<1' : Math.round(p).toLocaleString('nl-BE')}%`;

/** Liggende balk van 100%: per soort een stuk, in de vaste volgorde. */
function MixBar({ parts, name }: { parts: { key: WClass; v: number }[]; name: string }) {
  const shown = parts.filter((p) => p.v > 0);
  const total = shown.reduce((s, p) => s + p.v, 0);
  return (
    <div className="mix-bar" role="img" aria-label={`${name}: ${shown.map((p) => `${label(p.key)} ${fmtPct(pct(p.v, total))}`).join(', ')}`}>
      {shown.map((p) => (
        <div key={p.key} className={`w-${p.key}`} style={{ flexGrow: p.v }} title={`${label(p.key)}: ${fmtPct(pct(p.v, total))}`} />
      ))}
    </div>
  );
}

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

export default function VermogenPage(ctx: PlanCtx & { wealth: Wealth; setAssetType: (assetId: string, t: AssetType) => void }) {
  const { plan, setPlan, go, today, wealth: w, setAssetType } = ctx;
  const [year, setYear] = useState<number | undefined>();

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
          <button className="link" onClick={() => setPlan(() => demoPlan())}>
            Laad een voorbeeld
          </button>
        </p>
      </section>
    );
  }

  const assets = w.financial + w.property;
  const financialParts = W_CLASSES.filter((c) => c.key !== 'vastgoed').map((c) => ({ key: c.key, v: w.byClass.find((b) => b.key === c.key)?.value ?? 0 }));
  const mine = (k: WClass) => pct(financialParts.find((p) => p.key === k)?.v ?? 0, w.financial);

  const prev = [...plan.snapshots].reverse().find((s) => s.date < today);
  const prevNet = prev ? prev.liquid + prev.property - prev.debt : undefined;
  const savedToday = plan.snapshots.some((s) => s.date === today);
  const stale = w.priceDate && (new Date(today).getTime() - new Date(w.priceDate).getTime()) / 864e5 > 7;

  const age = plan.birthYear ? Number(today.slice(0, 4)) - plan.birthYear : undefined;
  const g = age !== undefined ? groupFor(age) : undefined;
  const finPeer = g ? placeIn(w.financial, 'fin', g) : undefined;
  const netPeer = g ? placeIn(w.net, 'net', g) : undefined;
  const sorted = W_CLASSES.flatMap((c) => w.byClass.find((b) => b.key === c.key)?.items ?? []);

  return (
    <div className="home vermogen">
      <section className="answer">
        <h1 className="kicker">Je vermogen vandaag</h1>
        <div className="big">{fmtEUR0(w.net)}</div>
        {(w.property > 0 || w.debt > 0) && (
          <p className="lead">
            Spaargeld en beleggingen {fmtEUR0(w.financial)}
            {w.property > 0 && <> · vastgoed {fmtEUR0(w.property)}</>}
            {w.debt > 0 && <> · leningen − {fmtEUR0(w.debt)}</>}
          </p>
        )}
        <p className="lead">
          {prev && prevNet !== undefined ? (
            <>
              <span className={w.net - prevNet >= 0 ? 'pos' : 'neg'}>
                <strong>
                  {w.net - prevNet >= 0 ? '+' : '−'} {fmtEUR0(Math.abs(w.net - prevNet))}
                </strong>
              </span>{' '}
              sinds je stand van {fmtDate(prev.date)}.{' '}
            </>
          ) : null}
          {savedToday ? (
            <span className="muted">Stand van vandaag vastgelegd.</span>
          ) : (
            <button
              className="link"
              onClick={() =>
                setPlan((d) => ({
                  ...d,
                  snapshots: [...d.snapshots.filter((x) => x.date !== today), { date: today, liquid: w.financial, property: w.property, debt: w.debt }].sort((a, b) => a.date.localeCompare(b.date)),
                }))
              }
            >
              Stand van vandaag vastleggen
            </button>
          )}
        </p>
        {(stale || w.unpriced > 0) && (
          <p className="muted small">
            {stale && <>Koersen van {fmtDate(w.priceDate)}. </>}
            {w.unpriced > 0 && <>{w.unpriced === 1 ? 'Eén positie heeft' : `${w.unpriced} posities hebben`} geen koers: daar staat de aankoopwaarde. </>}
            <button className="link" onClick={() => go('meerwaarde')}>
              Koersen bijwerken
            </button>
          </p>
        )}
      </section>

      <section>
        <h2 className="section-title">Hoe het verdeeld is</h2>
        <MixBar name="Verdeling van je bezit" parts={W_CLASSES.map((c) => ({ key: c.key, v: w.byClass.find((b) => b.key === c.key)?.value ?? 0 }))} />
        <div className="legend values">
          {w.byClass.map((c) => (
            <span key={c.key}>
              <i className={`key w-${c.key}`} /> {c.label} <b>{fmtEUR0(c.value)}</b> <span className="muted">{fmtPct(pct(c.value, assets))}</span>
            </span>
          ))}
        </div>

        <div className="table-wrap mix-table">
          <table className="mix-list">
            <thead>
              <tr>
                <th>Wat</th>
                <th className="hide-sm">Waar</th>
                <th>Soort</th>
                <th className="r">Waarde</th>
                <th className="r hide-sm">Deel</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((it) => (
                <tr key={it.key}>
                  <td>
                    <strong>{it.name}</strong>
                    {it.noPrice && <span className="muted small"> (geen koers)</span>}
                    {it.where && <span className="where-sub">{it.where}</span>}
                  </td>
                  <td className="hide-sm">{it.where ?? <span className="muted">—</span>}</td>
                  <td>
                    <span className="soort">
                      <i className={`key w-${it.cls}`} />
                      {it.assetId ? (
                        <select
                          aria-label={`Soort van ${it.name}`}
                          value={it.assetType}
                          onChange={(e) => setAssetType(it.assetId!, e.target.value as AssetType)}
                        >
                          {ASSET_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t === 'ETF' ? 'ETF' : t}
                            </option>
                          ))}
                        </select>
                      ) : (
                        label(it.cls)
                      )}
                    </span>
                  </td>
                  <td className="r">
                    {fmtEUR0(it.value)}
                  </td>
                  <td className="r muted hide-sm">
                    {fmtPct(pct(it.value, assets))}
                  </td>
                </tr>
              ))}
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
          . Staat een belegging bij de verkeerde soort, kies dan hierboven de juiste.
        </p>
      </section>

      <section>
        <h2 className="section-title">Tegenover leeftijdsgenoten</h2>
        {!g || age === undefined || !finPeer || !netPeer ? (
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
            <p className="lead">
              Vergeleken met Belgische gezinnen waarvan de hoofdpersoon {g.label} is. Een schatting.
            </p>
            <div className="peers">
              <div className="peer">
                <h3>Spaargeld en beleggingen</h3>
                <p className="peer-head">{peerHeadline(finPeer.pct)}</p>
                <PeerStrip r={finPeer} you={w.financial} />
              </div>
              <div className="peer">
                <h3>Netto vermogen, met vastgoed en min leningen</h3>
                <p className="peer-head">{peerHeadline(netPeer.pct)}</p>
                <PeerStrip r={netPeer} you={w.net} />
              </div>
            </div>
            <p className="sr-only">
              Spaargeld en beleggingen: jij {fmtEUR0(w.financial)}, het midden van de groep {fmtEUR0(finPeer.p50)}. Netto vermogen: jij {fmtEUR0(w.net)}, het midden {fmtEUR0(netPeer.p50)}.
            </p>
            {age < 30 && (
              <p className="muted small">
                Je bent {age}. Twintigers die nog thuis wonen, tellen in de enquête niet als apart gezin, en de groep tot 34 jaar bestaat vooral uit dertigers, vaak met een eigen
                woning. Tegenover andere {age}-jarigen sta je dus waarschijnlijk hoger dan hier.
              </p>
            )}
          </>
        )}
      </section>

      {w.financial > 0 && (
        <section>
          <h2 className="section-title">Jouw mix tegenover die van Belgische gezinnen</h2>
          <div className="mix-compare">
            <span>Jij</span>
            <MixBar name="Jouw spaargeld en beleggingen" parts={financialParts} />
            <span>Belgische gezinnen samen</span>
            <MixBar name="Spaargeld en beleggingen van alle Belgische gezinnen samen" parts={financialParts.map((p) => ({ key: p.key, v: BE_MIX[p.key as keyof typeof BE_MIX] ?? 0 }))} />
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
            {g && mine('aandelen') > 0 && <> Losse aandelen heeft maar {Math.round(g.shares)} van de 100 gezinnen in jouw leeftijdsgroep.</>}
          </p>
          <p className="muted small">Per soort: eerst jouw deel, dan dat van alle Belgische gezinnen samen. Vastgoed telt hier niet mee. Crypto houdt de enquête niet apart bij: dat zit bij Andere.</p>
        </section>
      )}

      <p className="muted small source">
        Bron: {PEER_SOURCE}, tabellen voor België. Per leeftijd geeft de enquête enkel het midden; de spreiding daarrond is overgenomen van alle Belgische gezinnen. De bedragen van 2021 zijn met{' '}
        {Math.round((SINCE_2021 - 1) * 100)}% verhoogd voor de prijsstijging sinds toen. Het gaat om gezinnen, niet om personen.
      </p>
    </div>
  );
}
