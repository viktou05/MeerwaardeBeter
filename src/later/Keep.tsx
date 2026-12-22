// Je gegevens veilig houden: meldingen bovenaan (conflict, teruggezet, back-up) en het venster Synchronisatie.
import { useState } from 'react';
import { cleanCode, formatCode, validCode, type SyncCtl } from '../sync';
import { fmtDate } from '../format';

const BACKUP = 'later.backup.v1';
const DAY = 86400000;

interface BackupState {
  at?: string;
  snoozeUntil?: string;
  /** Eerste dag waarop hier gegevens stonden. */
  since?: string;
}
export function readBackup(): BackupState {
  try {
    return JSON.parse(localStorage.getItem(BACKUP) || '{}') || {};
  } catch {
    return {};
  }
}
export function writeBackup(patch: BackupState) {
  try {
    localStorage.setItem(BACKUP, JSON.stringify({ ...readBackup(), ...patch }));
  } catch {
    /* geen opslag */
  }
}

/** Een herinnering is nodig als er gegevens staan, er geen werkende synchronisatie is en de laatste back-up ouder is dan 30 dagen. */
export function backupDue(today: string, hasData: boolean, syncOk: boolean, b: BackupState): boolean {
  if (!hasData || syncOk) return false;
  if (b.snoozeUntil && b.snoozeUntil > today) return false;
  const ref = b.at ?? b.since;
  if (!ref) return false;
  const days = (new Date(today).getTime() - new Date(ref.slice(0, 10)).getTime()) / DAY;
  return b.at ? days >= 30 : days >= 3;
}

const when = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${fmtDate(iso.slice(0, 10))} om ${d.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' })}`;
};

export function syncLine(s: SyncCtl): string {
  switch (s.status) {
    case 'off':
      return 'Synchronisatie staat uit';
    case 'busy':
      return 'Bezig met synchroniseren…';
    case 'conflict':
      return 'Twee versies: kies bovenaan welke je houdt';
    case 'unavailable':
      return 'Synchronisatie wacht op de cloudopslag';
    case 'error':
      return 'Synchronisatie lukte niet';
    default:
      return s.at ? `Gesynchroniseerd op ${when(s.at)}` : 'Synchronisatie staat aan';
  }
}

export function KeepBanners(props: { sync: SyncCtl; today: string; hasData: boolean; download: () => void; openSync: () => void }) {
  const { sync, today, hasData, download, openSync } = props;
  const [, force] = useState(0);
  const b = readBackup();
  const due = backupDue(today, hasData, sync.status === 'ok', b);
  if (!sync.conflict && !sync.restored && !due) return null;
  return (
    <div className="keep">
      {sync.conflict && (
        <div className="card warn" role="alert">
          <strong>Er zijn twee verschillende versies van je gegevens.</strong>
          <p>
            Op dit toestel heb je iets aangepast, en ondertussen kwam er in de cloud een andere versie bij{sync.conflict.at ? ` (bewaard op ${when(sync.conflict.at)})` : ''}. Welke wil je houden? De
            andere blijft op dit toestel staan als reservekopie, die je kan downloaden bij Synchronisatie.
          </p>
          <div className="card-actions">
            <button onClick={() => void sync.resolve('local')}>De versie van dit toestel</button>
            <button className="secondary" onClick={() => void sync.resolve('cloud')}>
              De versie uit de cloud
            </button>
          </div>
        </div>
      )}
      {sync.restored && (
        <div className="card ok" role="status">
          <strong>Je gegevens staan er weer.</strong>
          <p>Op dit toestel stonden geen gegevens. Later heeft je versleutelde kopie uit de cloud opgehaald{sync.at ? ` (bewaard op ${when(sync.at)})` : ''}.</p>
          <div className="card-actions">
            <button className="secondary" onClick={sync.dismissRestored}>
              Oké
            </button>
          </div>
        </div>
      )}
      {due && !sync.conflict && (
        <div className="card warn" role="status">
          <strong>{b.at ? `Je laatste back-up is van ${fmtDate(b.at.slice(0, 10))}.` : 'Je gegevens staan alleen in deze browser.'}</strong>
          <p>Wist de browser zijn opslag, dan is alles weg. Download een back-up, of zet de synchronisatie aan: dan bewaart Later zelf een versleutelde kopie.</p>
          <div className="card-actions">
            <button
              onClick={() => {
                download();
                force((n) => n + 1);
              }}
            >
              Back-up downloaden
            </button>
            <button className="secondary" onClick={openSync}>
              Synchronisatie instellen
            </button>
            <button
              className="link"
              onClick={() => {
                writeBackup({ snoozeUntil: new Date(new Date(today).getTime() + 7 * DAY).toISOString().slice(0, 10) });
                force((n) => n + 1);
              }}
            >
              Herinner me over een week
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const isStandalone = () => {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
};

export function SyncDialog(props: { sync: SyncCtl; onClose: () => void }) {
  const { sync, onClose } = props;
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg('');
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Dat lukte niet.');
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sync.code ?? '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setMsg('Kopiëren lukte niet: selecteer de code en kopieer ze zelf.');
    }
  };
  const on = sync.status !== 'off';

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal narrow" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Synchronisatie en back-up">
        <div className="card-head">
          <h2>Synchronisatie</h2>
          <button className="secondary" onClick={onClose}>
            Sluiten
          </button>
        </div>

        {!on && (
          <>
            <p>
              Later bewaart alles in deze browser. Met synchronisatie komt er een versleutelde kopie in de cloud bij: je gsm en je computer tonen dan hetzelfde, en is de opslag van je browser ooit
              leeg, dan zet Later alles terug.
            </p>
            <p className="muted small">
              Alles wordt op je toestel versleuteld met een code die alleen jij hebt. De server bewaart alleen onleesbare tekst en kent je code niet. De cloudopslag pauzeert niet als je de app een
              tijd niet opent.
            </p>
            <div className="card-actions">
              <button disabled={busy} onClick={() => void act(sync.enable)}>
                Synchronisatie aanzetten
              </button>
            </div>
            <h3>Ik heb al een code</h3>
            <p className="muted small">Van een ander toestel, of van vóór je browser zijn opslag wiste.</p>
            <form
              className="inline wrap"
              onSubmit={(e) => {
                e.preventDefault();
                void act(() => sync.join(code));
              }}
            >
              <input
                className="code-input"
                value={code}
                onChange={(e) => setCode(formatCode(e.target.value).slice(0, 23))}
                placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
                aria-label="Synchronisatiecode"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
              />
              <button type="submit" className="secondary" disabled={busy || !validCode(code)}>
                Koppelen
              </button>
            </form>
            {code && !validCode(code) && cleanCode(code).length >= 20 && <p className="warn-text small">Die code klopt niet: het zijn 20 letters en cijfers.</p>}
          </>
        )}

        {on && (
          <>
            <p className={sync.status === 'error' || sync.status === 'unavailable' ? 'warn-text' : ''}>
              <strong>{syncLine(sync)}</strong>
              {sync.error ? ` ${sync.error}` : ''}
            </p>

            {sync.status === 'unavailable' && (
              <div className="card warn">
                <strong>De cloudopslag is nog niet gekoppeld.</strong>
                <p>Dat moet één keer gebeuren in Vercel, bij het project van Later. Het is gratis en vraagt geen extra account:</p>
                <ol className="steps plain">
                  <li>Open vercel.com en kies het project van Later.</li>
                  <li>
                    Ga naar <strong>Storage</strong> en kies <strong>Create Database</strong>, dan <strong>Blob</strong>.
                  </li>
                  <li>
                    Kies bij toegang <strong>Private</strong> en bevestig. Vercel koppelt de opslag vanzelf aan het project.
                  </li>
                  <li>
                    Ga naar <strong>Deployments</strong> en kies bij de laatste versie <strong>Redeploy</strong>.
                  </li>
                </ol>
                <p className="muted small">Tot dan blijft alles gewoon in deze browser werken. Je code hieronder blijft geldig.</p>
              </div>
            )}

            <h3>Je synchronisatiecode</h3>
            <div className="inline wrap">
              <code className="code-show">{sync.code}</code>
              <button className="secondary" onClick={() => void copy()}>
                {copied ? 'Gekopieerd' : 'Kopieer'}
              </button>
            </div>
            <p className="muted small">
              <strong>Bewaar deze code</strong> in je wachtwoordbeheerder of in een notitie. Je hebt ze nodig om een ander toestel te koppelen, en om je gegevens terug te halen als deze browser zijn
              opslag wist. Wie de code heeft, kan je gegevens lezen. Zonder de code kan niemand de kopie nog openen.
            </p>

            <div className="card-actions">
              <button disabled={busy || sync.status === 'busy'} onClick={() => void act(sync.syncNow)}>
                Nu synchroniseren
              </button>
              {sync.hasSafety && (
                <button className="secondary" onClick={sync.downloadSafety}>
                  Reservekopie downloaden
                </button>
              )}
              <button
                className="link"
                onClick={() => {
                  if (confirm('Synchronisatie uitzetten op dit toestel? Je gegevens blijven hier en in de cloud staan. Noteer eerst je code als je ze later nog wil gebruiken.')) sync.disable();
                }}
              >
                Uitzetten op dit toestel
              </button>
            </div>
            {sync.hasSafety && <p className="muted small">De reservekopie is de versie die je bij een conflict niet koos. Je kan ze laden met “Back-up laden” onderaan.</p>}
          </>
        )}

        {msg && (
          <p className="warn-text" role="alert">
            {msg}
          </p>
        )}

        {!isStandalone() && (
          <p className="muted small note">
            Tip voor iPhone en iPad: zet Later op je beginscherm (deelknop, dan “Zet op beginscherm”). Safari kan de opslag wissen van websites die je een week niet opende; voor apps op je beginscherm
            geldt dat niet.
          </p>
        )}
      </div>
    </div>
  );
}
