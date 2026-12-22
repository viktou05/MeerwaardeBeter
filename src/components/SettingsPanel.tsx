import { useState } from 'react';
import type { Ctx } from '../Meerwaarde';
import { Card, Help, NumInput, TableWrap } from './ui';
import { uid, demoData, normalize } from '../store';
import { emptyData } from '../engine/types';
import { BROKERS } from '../import/brokers';
import { HoldButton } from './Motion';


export default function SettingsPanel({ data, update, go, tools }: Ctx) {
  const s = data.settings;
  const [newName, setNewName] = useState('');
  const [msg, setMsg] = useState<string>();
  const used = (id: string) => data.startPositions.some((p) => p.accountId === id) || data.transactions.some((t) => t.accountId === id || t.toAccountId === id);
  const exemptionYears = Object.keys(s.exemptionByYear).sort();

  const addAccount = (name: string, withholds?: boolean) => {
    if (!name.trim()) return;
    const preset = BROKERS.find((b) => b.name.toLowerCase() === name.trim().toLowerCase());
    update((d) => {
      d.accounts.push({ id: uid(), name: name.trim(), broker: preset?.name, withholds: withholds ?? preset?.withholds ?? false });
      return d;
    });
    setNewName('');
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `meerwaarde-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importJson = async (f: File) => {
    try {
      const raw = JSON.parse(await f.text());
      // Een back-up van de hele app bevat de portefeuille onder "meerwaarde".
      const part = raw && raw.later && raw.meerwaarde ? raw.meerwaarde : raw;
      if (!part || !Array.isArray(part.accounts)) throw new Error('geen back-up');
      const d = normalize(part);
      update(() => d);
      setMsg('Back-up geladen.');
    } catch {
      setMsg('Dit is geen geldig back-upbestand.');
    }
  };

  return (
    <div className="stack">
      <Card title="Rekeningen">
        <p>Maak één rekening aan per broker of bank. Duid aan of die in België 10% meerwaardebelasting inhoudt.</p>
        {data.accounts.length > 0 && (
          <TableWrap>
            <table className="edit">
              <thead>
                <tr>
                  <th>Naam</th>
                  <th>Houdt 10% in?</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.accounts.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <input className="plain" value={a.name} onChange={(e) => update((d) => { d.accounts.find((x) => x.id === a.id)!.name = e.target.value; return d; })} aria-label="Naam rekening" />
                    </td>
                    <td>
                      <label className="inline">
                        <input type="checkbox" checked={a.withholds} onChange={(e) => update((d) => { d.accounts.find((x) => x.id === a.id)!.withholds = e.target.checked; return d; })} />
                        {a.withholds ? 'ja (Belgische bank, geen opt-out)' : 'nee (zelf aangeven)'}
                      </label>
                    </td>
                    <td>
                      <HoldButton className="icon hold-ring" disabled={used(a.id)} title={used(a.id) ? 'Wordt gebruikt' : 'Houd vast om te verwijderen'} aria-label={`Rekening ${a.name} verwijderen`} onConfirm={() => update((d) => ({ ...d, accounts: d.accounts.filter((x) => x.id !== a.id) }))}>
                        ✕
                      </HoldButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
        <div className="chips">
          {BROKERS.filter((b) => !data.accounts.some((a) => a.name === b.name)).map((b) => (
            <button key={b.name} className="chip" onClick={() => addAccount(b.name, b.withholds)}>
              + {b.name}
            </button>
          ))}
        </div>
        <div className="inline">
          <input placeholder="Andere naam…" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addAccount(newName)} />
          <button disabled={!newName.trim()} onClick={() => addAccount(newName)}>
            Toevoegen
          </button>
        </div>
        {data.accounts.length > 0 && data.startPositions.length === 0 && (
          <p>
            <button onClick={() => go('start')}>Volgende: posities op 31/12/2025 →</button>
          </p>
        )}
        <Help title="Inhouden of niet?">
          Belgische banken en brokers houden sinds 2026 automatisch 10% in op je meerwaarde per verkoop, zonder rekening te houden met je
          vrijstelling of met verliezen. Buitenlandse brokers en cryptoplatformen houden niets in: daar geef je zelf aan. Vraag bij twijfel je
          bank of je een opt-out hebt.
        </Help>
      </Card>

      <Card title="Belastingregels">
        <div className="form-grid">
          <label>
            Tarief (%)
            <NumInput value={s.taxRate} onChange={(v) => update((d) => { d.settings.taxRate = v ?? 10; return d; })} />
          </label>
          <label>
            Max. overdraagbaar per jaar (€)
            <NumInput value={s.carryPerYear} onChange={(v) => update((d) => { d.settings.carryPerYear = v ?? 0; return d; })} />
          </label>
          <label>
            Historische prijs bruikbaar tot
            <input type="date" value={s.historicalCostDeadline} onChange={(e) => update((d) => { d.settings.historicalCostDeadline = e.target.value; return d; })} />
          </label>
        </div>
        <h3>Vrijstelling per jaar (geïndexeerd)</h3>
        <div className="form-grid">
          {exemptionYears.map((y) => (
            <label key={y}>
              {y}
              <NumInput value={s.exemptionByYear[y]} onChange={(v) => update((d) => { if (v === undefined && y !== '2026') delete d.settings.exemptionByYear[y]; else d.settings.exemptionByYear[y] = v ?? 10000; return d; })} />
            </label>
          ))}
          <div>
            <button
              className="secondary"
              onClick={() =>
                update((d) => {
                  const next = String(Number(exemptionYears[exemptionYears.length - 1]) + 1);
                  d.settings.exemptionByYear[next] = d.settings.exemptionByYear[exemptionYears[exemptionYears.length - 1]];
                  return d;
                })
              }
            >
              + jaar
            </button>
          </div>
        </div>
        <p className="muted small">Jaren zonder bedrag nemen het laatst gekende bedrag over. Vul het geïndexeerde bedrag in zodra het gepubliceerd is.</p>
        <h3>FIFO</h3>
        <label className="inline">
          <input type="radio" checked={s.fifoScope === 'rekening'} onChange={() => update((d) => { d.settings.fifoScope = 'rekening'; d.settings.fifoChosen = true; d.settings.fifoNotice = false; return d; })} />
          Per rekening afzonderlijk (de regel van de fiscus)
        </label>
        <label className="inline">
          <input type="radio" checked={s.fifoScope === 'belastingplichtige'} onChange={() => update((d) => { d.settings.fifoScope = 'belastingplichtige'; d.settings.fifoChosen = true; d.settings.fifoNotice = false; return d; })} />
          Over al mijn rekeningen samen (per effect)
        </label>
        <p className="muted small">
          De fiscus past FIFO toe per effectenrekening, niet over je hele portefeuille (circulaire 2026/C/74 van 22 juli 2026). Het maakt alleen
          verschil als hetzelfde effect op twee rekeningen staat.
        </p>
        <h3>Planner</h3>
        <div className="form-grid">
          <label>
            Makelaarsloon per order (€)
            <NumInput value={s.defaultOrderFee} onChange={(v) => update((d) => { d.settings.defaultOrderFee = v ?? 0; return d; })} />
          </label>
          <label>
            Spread (%)
            <NumInput value={s.defaultSpreadPct} onChange={(v) => update((d) => { d.settings.defaultSpreadPct = v ?? 0; return d; })} />
          </label>
        </div>
      </Card>

      <Card title="Gegevens">
        <p>
          Alles wordt enkel in deze browser bewaard. Naar buiten gaat alleen wat nodig is om koersen op te halen: de ISIN of ticker van je effecten (via Tradegate, justETF of Bitvavo; geen aantallen of bedragen), en bij import in vreemde munt munt en datum voor de ECB-wisselkoers. Maak regelmatig een back-up, zeker voor je een andere computer
          of browser gebruikt.
        </p>
        <div className="inline wrap">
          <button onClick={() => (tools ? tools.download() : exportJson())}>Back-up downloaden</button>
          <label className="button secondary">
            Back-up laden
            <input type="file" accept=".json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) { if (tools) tools.upload(f); else void importJson(f); } e.target.value = ''; }} />
          </label>
          <button className="secondary" onClick={() => { if (confirm('Voorbeeld laden? Je plan en je portefeuille worden vervangen.')) { if (tools) tools.loadDemo(); else update(() => demoData()); go('overzicht'); } }}>
            Voorbeeld laden
          </button>
          <HoldButton className="danger" ms={1500} aria-label="Alles wissen (kan niet ongedaan gemaakt worden)" onConfirm={() => update(() => emptyData())}>
            Houd vast: alles wissen
          </HoldButton>
        </div>
        {msg && <p className="muted">{msg}</p>}
      </Card>
    </div>
  );
}
