// Je gegevens veilig houden: meldingen bovenaan (conflict, teruggezet, back-up). Het venster Account staat in AccountDialog.tsx.
import { useState } from 'react';
import type { SyncCtl } from '../sync';
import type { Account } from '../account';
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

/** De regel onderaan: wie er ingelogd is en hoe het met de synchronisatie staat. */
export function syncLine(s: SyncCtl, account: Account | null): string {
  const who = account ? `Ingelogd als ${account.email} · ` : '';
  switch (s.status) {
    case 'off':
      return 'Inloggen of account maken';
    case 'busy':
      return `${who}bezig met synchroniseren…`;
    case 'conflict':
      return 'Twee versies: kies bovenaan welke je houdt';
    case 'unavailable':
      return `${who}de cloudopslag is niet bereikbaar`;
    case 'error':
      return `${who}synchroniseren lukte niet`;
    default:
      return `${who}${s.at ? `gesynchroniseerd op ${when(s.at)}` : 'synchronisatie staat aan'}`.replace(/^./, (c) => c.toUpperCase());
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
            {sync.conflict.remote.restoredFrom
              ? `De opslag van de app is verhuisd, en een ander toestel heeft zijn versie teruggezet. Dat toestel had minder recent gesynchroniseerd dan dit (laatst op ${when(sync.conflict.remote.restoredFrom)}), dus de versie van dit toestel is wellicht de recentste.`
              : `Op dit toestel heb je iets aangepast, en ondertussen kwam er in de cloud een andere versie bij${sync.conflict.at ? ` (bewaard op ${when(sync.conflict.at)})` : ''}.`}{' '}
            Welke wil je houden? De andere blijft op dit toestel staan als reservekopie, die je kan downloaden bij je account.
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
          <p>Wist de browser zijn opslag, dan is alles weg. Maak een gratis account: dan bewaart Later zelf een versleutelde kopie en zie je alles ook op je andere toestellen. Of download een back-up.</p>
          <div className="card-actions">
            <button onClick={openSync}>Account maken of inloggen</button>
            <button
              className="secondary"
              onClick={() => {
                download();
                force((n) => n + 1);
              }}
            >
              Back-up downloaden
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
