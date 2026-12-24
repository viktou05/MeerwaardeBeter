// Het venster Account: inloggen, account maken, wachtwoord vergeten, en alles wat je kan doen als je ingelogd bent.
import { useState, type ReactNode } from 'react';
import { cleanCode, formatCode, validCode, NotConfigured, type SyncCtl } from '../sync';
import { AccountError, MIN_PASSWORD, changePassword, checkPassword, deleteAccount, logIn, passwordProblem, resetWithCode, restoreAccount, signUp, validEmail, type Account } from '../account';
import { syncLine } from './Keep';

type View = 'login' | 'signup' | 'forgot' | 'code';

const isStandalone = () => {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
};

function TextField(props: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{props.label}</span>
      {props.children}
      {props.hint && <span className="field-hint">{props.hint}</span>}
    </label>
  );
}

function CodeBox({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setFailed(true);
    }
  };
  return (
    <>
      <div className="inline wrap">
        <code className="code-show">{code}</code>
        <button type="button" className="secondary" onClick={() => void copy()}>
          {copied ? 'Gekopieerd' : 'Kopieer'}
        </button>
      </div>
      {failed && <p className="warn-text small">Kopiëren lukte niet: selecteer de code en kopieer ze zelf.</p>}
    </>
  );
}

export interface AccountDialogProps {
  sync: SyncCtl;
  account: Account | null;
  setAccount: (a: Account | null) => void;
  /** Wist alle gegevens op dit toestel (na uitloggen op een gedeeld toestel). */
  wipeLocal: () => void;
  onClose: () => void;
  start?: View;
  /** De accountbestanden ontbreken in de cloud: eerst het wachtwoord bevestigen om ze terug te zetten. */
  broken?: boolean;
  onRepaired?: () => void;
}

export function AccountDialog(props: AccountDialogProps) {
  const { sync, account, setAccount, wipeLocal, onClose } = props;
  const [view, setView] = useState<View>(props.start ?? 'login');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [cur, setCur] = useState('');
  const [code, setCode] = useState('');
  const [needEmail, setNeedEmail] = useState(false);
  const [msg, setMsg] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  /** Net aangemaakt of hersteld: de herstelcode tonen tot ze bewaard is. */
  const [fresh, setFresh] = useState<'new' | 'reset' | null>(null);
  const [kept, setKept] = useState(false);
  const [panel, setPanel] = useState<null | 'code' | 'password' | 'logout' | 'delete'>(null);
  const [wipeToo, setWipeToo] = useState(false);

  const linked = !!sync.code;
  const signedIn = linked && !!account;
  const legacy = linked && !account;

  const clear = () => {
    setPw('');
    setPw2('');
    setCur('');
    setMsg('');
  };
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg('');
    setNote('');
    try {
      await fn();
    } catch (e) {
      if (e instanceof AccountError) {
        if (e.kind === 'need-email') setNeedEmail(true);
        setMsg(e.message);
      } else if (e instanceof NotConfigured) setMsg('Inloggen is nog niet beschikbaar: de cloudopslag van deze app is nog niet gekoppeld.');
      else if (navigator.onLine === false) setMsg('Je bent offline. Probeer opnieuw als je weer internet hebt.');
      else setMsg(e instanceof Error && e.message ? `Dat lukte niet (${e.message}). Probeer het opnieuw.` : 'Dat lukte niet. Probeer het opnieuw.');
    } finally {
      setBusy(false);
    }
  };
  const mismatch = pw2.length > 0 && pw !== pw2;
  const pwHint = `Minstens ${MIN_PASSWORD} tekens. Een zin van een paar woorden werkt goed.`;

  const doRestore = () =>
    act(async () => {
      const s = await restoreAccount(account!, cur, sync.code!);
      setAccount({ email: s.email, pwId: s.pwId });
      clear();
      props.onRepaired?.();
      setNote('In orde: je kunt weer inloggen op andere toestellen, met hetzelfde wachtwoord en dezelfde herstelcode.');
    });
  const doLogin = () =>
    act(async () => {
      const s = await logIn(email, pw);
      await sync.join(s.code);
      setAccount({ email: s.email, pwId: s.pwId });
      clear();
    });
  const doSignup = () =>
    act(async () => {
      if (pw !== pw2) throw new AccountError('input', 'De twee wachtwoorden zijn niet gelijk.');
      const s = await signUp(email, pw, sync.code);
      if (!sync.code || cleanCode(sync.code) !== cleanCode(s.code)) await sync.join(s.code);
      setAccount({ email: s.email, pwId: s.pwId });
      clear();
      if (s.existed) setNote('Je had al een account met dit e-mailadres en wachtwoord. Je bent ingelogd.');
      else setFresh('new');
    });
  const doReset = () =>
    act(async () => {
      if (pw !== pw2) throw new AccountError('input', 'De twee wachtwoorden zijn niet gelijk.');
      const s = await resetWithCode(code, pw, needEmail ? email : undefined);
      await sync.join(s.code);
      setAccount({ email: s.email, pwId: s.pwId });
      clear();
      setCode('');
      setNeedEmail(false);
      setNote('Je nieuwe wachtwoord is ingesteld. Het oude werkt niet meer.');
    });
  const doChange = () =>
    act(async () => {
      if (!account || !sync.code) return;
      if (pw !== pw2) throw new AccountError('input', 'De twee wachtwoorden zijn niet gelijk.');
      const s = await changePassword(account, sync.code, cur, pw);
      setAccount({ email: s.email, pwId: s.pwId });
      clear();
      setPanel(null);
      setNote('Je wachtwoord is gewijzigd. Op andere toestellen blijf je ingelogd.');
    });
  const doLogout = (wipe: boolean) => {
    sync.disable();
    setAccount(null);
    if (wipe) wipeLocal();
    setPanel(null);
    clear();
    setView('login');
    setNote(wipe ? 'Je bent uitgelogd en de gegevens zijn van dit toestel gewist. In de cloud blijven ze staan.' : 'Je bent uitgelogd. De gegevens blijven op dit toestel staan.');
  };
  const doDelete = () =>
    act(async () => {
      if (!sync.code) return;
      if (account && !(await checkPassword(account, cur, sync.code))) throw new AccountError('wrong-password', 'Je wachtwoord klopt niet.');
      await deleteAccount(account, sync.code);
      sync.disable();
      setAccount(null);
      setPanel(null);
      clear();
      setView('login');
      if (wipeToo) wipeLocal();
      setNote(wipeToo ? 'Je account, de kopie in de cloud en de gegevens op dit toestel zijn verwijderd.' : 'Je account en de kopie in de cloud zijn verwijderd. De gegevens op dit toestel staan er nog.');
    });

  const emailInput = (
    <TextField label="E-mailadres">
      <input type="email" name="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required />
    </TextField>
  );
  const newPasswordInputs = (first = 'Nieuw wachtwoord') => (
    <>
      <TextField label={first} hint={pw && passwordProblem(pw, email) ? passwordProblem(pw, email) : pwHint}>
        <input type="password" name="new-password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={MIN_PASSWORD} required />
      </TextField>
      <TextField label="Herhaal het wachtwoord" hint={mismatch ? 'De twee wachtwoorden zijn niet gelijk.' : undefined}>
        <input type="password" name="new-password-repeat" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
      </TextField>
    </>
  );
  const codeInput = (label: string) => (
    <TextField label={label}>
      <input
        className="code-input"
        value={code}
        onChange={(e) => setCode(formatCode(e.target.value).slice(0, 23))}
        placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        required
      />
    </TextField>
  );

  return (
    <div className="modal-bg" onClick={fresh && !kept ? undefined : onClose}>
      <div className="modal narrow account" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Account">
        <div className="card-head">
          <h2>{fresh ? 'Bewaar je herstelcode' : signedIn ? 'Je account' : 'Account'}</h2>
          {!(fresh && !kept) && (
            <button className="secondary" onClick={onClose}>
              Sluiten
            </button>
          )}
        </div>

        {note && (
          <p className="card ok" role="status">
            {note}
          </p>
        )}

        {/* ---- Net aangemaakt: de herstelcode ---- */}
        {fresh && sync.code && (
          <>
            <p>
              Je account is klaar en je bent ingelogd als <strong>{account?.email}</strong>. Dit is je herstelcode. Je hebt ze alleen nodig als je je wachtwoord vergeet.
            </p>
            <CodeBox code={sync.code} />
            <p className="muted small">
              Later verstuurt geen mails en kan je wachtwoord niet voor je herstellen: je gegevens zijn versleuteld met een sleutel die alleen jij hebt. Ben je je wachtwoord én deze code kwijt, dan
              kan niemand nog aan de kopie in de cloud. Zet de code in je wachtwoordbeheerder of schrijf ze op.
            </p>
            <label className="inline">
              <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} /> Ik heb mijn herstelcode bewaard
            </label>
            <div className="card-actions">
              <button
                disabled={!kept}
                onClick={() => {
                  setFresh(null);
                  onClose();
                }}
              >
                Klaar
              </button>
            </div>
          </>
        )}

        {/* ---- Niet ingelogd ---- */}
        {!fresh && !linked && (
          <>
            <div className="seg" role="tablist" aria-label="Inloggen of account maken">
              <button role="tab" aria-selected={view === 'login'} className={view === 'login' ? 'on' : ''} onClick={() => { setView('login'); clear(); }}>
                Inloggen
              </button>
              <button role="tab" aria-selected={view === 'signup'} className={view === 'signup' ? 'on' : ''} onClick={() => { setView('signup'); clear(); }}>
                Account maken
              </button>
            </div>

            {view === 'login' && (
              <form className="stack" onSubmit={(e) => { e.preventDefault(); void doLogin(); }}>
                <p className="muted small">Log in om je gegevens op dit toestel te zien. Ze worden daarna vanzelf gelijk gehouden met je andere toestellen.</p>
                {emailInput}
                <TextField label="Wachtwoord">
                  <input type="password" name="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
                </TextField>
                <div className="card-actions">
                  <button type="submit" disabled={busy || !validEmail(email) || !pw}>
                    {busy ? 'Bezig…' : 'Inloggen'}
                  </button>
                  <button type="button" className="link" onClick={() => { setView('forgot'); clear(); }}>
                    Wachtwoord vergeten?
                  </button>
                </div>
              </form>
            )}

            {view === 'signup' && (
              <form className="stack" onSubmit={(e) => { e.preventDefault(); void doSignup(); }}>
                <p className="muted small">
                  Met een account staat er een versleutelde kopie van je gegevens in de cloud. Je logt op elk toestel in met hetzelfde e-mailadres en wachtwoord, en raakt niets kwijt als je browser
                  zijn opslag wist. Gratis, en niemand anders kan je gegevens lezen.
                </p>
                {emailInput}
                {newPasswordInputs('Wachtwoord')}
                <p className="muted small">
                  Je krijgt geen bevestigingsmail. Na het aanmaken toont Later één herstelcode: die heb je nodig als je je wachtwoord vergeet. Door een account te maken ga je akkoord met de{' '}
                  <a href="/voorwaarden.html" target="_blank" rel="noopener">voorwaarden</a> en het <a href="/privacy.html" target="_blank" rel="noopener">privacybeleid</a>.
                </p>
                <div className="card-actions">
                  <button type="submit" disabled={busy || !validEmail(email) || !!passwordProblem(pw, email) || pw !== pw2}>
                    {busy ? 'Bezig…' : 'Account maken'}
                  </button>
                </div>
              </form>
            )}

            {view === 'forgot' && (
              <form className="stack" onSubmit={(e) => { e.preventDefault(); void doReset(); }}>
                <p className="muted small">Vul de herstelcode in die je bij het aanmaken van je account kreeg, en kies een nieuw wachtwoord. Je e-mailadres blijft hetzelfde.</p>
                {codeInput('Herstelcode')}
                {needEmail && emailInput}
                {newPasswordInputs()}
                <div className="card-actions">
                  <button type="submit" disabled={busy || !validCode(code) || !!passwordProblem(pw) || pw !== pw2 || (needEmail && !validEmail(email))}>
                    {busy ? 'Bezig…' : 'Nieuw wachtwoord instellen'}
                  </button>
                  <button type="button" className="link" onClick={() => { setView('login'); clear(); }}>
                    Terug naar inloggen
                  </button>
                </div>
                <p className="muted small">Geen herstelcode meer? Dan kan niemand je wachtwoord herstellen. Staan je gegevens nog op een toestel, maak daar dan een nieuw account.</p>
              </form>
            )}
          </>
        )}

        {/* ---- Gekoppeld met een code van vroeger, nog zonder account ---- */}
        {!fresh && legacy && (
          <>
            <p className={sync.status === 'error' || sync.status === 'unavailable' ? 'warn-text' : ''}>
              <strong>{syncLine(sync, null)}</strong>
              {sync.error ? ` ${sync.error}` : ''}
            </p>
            <h3>Maak er een account van</h3>
            <form className="stack" onSubmit={(e) => { e.preventDefault(); void doSignup(); }}>
              <p className="muted small">
                Dit toestel synchroniseert met een code. Kies een e-mailadres en wachtwoord: dan log je voortaan daarmee in op elk toestel. Je gegevens blijven dezelfde en je huidige code wordt je
                herstelcode.
              </p>
              {emailInput}
              {newPasswordInputs('Wachtwoord')}
              <div className="card-actions">
                <button type="submit" disabled={busy || !validEmail(email) || !!passwordProblem(pw, email) || pw !== pw2}>
                  {busy ? 'Bezig…' : 'Account maken'}
                </button>
                <button type="button" className="link" onClick={() => { if (confirm('De koppeling op dit toestel uitzetten? Je gegevens blijven hier en in de cloud staan.')) sync.disable(); }}>
                  Koppeling uitzetten
                </button>
              </div>
            </form>
            <h3>Je code</h3>
            <CodeBox code={sync.code!} />
          </>
        )}

        {/* ---- Ingelogd ---- */}
        {!fresh && signedIn && (
          <>
            <p>
              Ingelogd als <strong>{account!.email}</strong>
            </p>
            <p className={sync.status === 'error' || sync.status === 'unavailable' ? 'warn-text' : 'muted'}>
              {syncLine(sync, null)}
              {sync.error ? ` ${sync.error}` : ''}
            </p>
            {sync.status === 'unavailable' && <p className="card warn">De cloudopslag van deze app is niet bereikbaar. Je gegevens blijven op dit toestel staan en worden bewaard zodra het weer kan.</p>}
            {props.broken && sync.status === 'ok' && (
              <form className="card warn stack repair" onSubmit={(e) => { e.preventDefault(); void doRestore(); }}>
                <p>
                  <strong>Bevestig je wachtwoord.</strong> De opslag van de app is verhuisd. Je gegevens zijn vanaf dit toestel opnieuw bewaard, maar inloggen op een ander toestel lukt pas weer nadat je hier één
                  keer je wachtwoord intikt. Je wachtwoord en je herstelcode blijven dezelfde.
                </p>
                <TextField label="Wachtwoord">
                  <input type="password" name="current-password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
                </TextField>
                <div className="card-actions">
                  <button type="submit" disabled={busy || !cur}>{busy ? 'Bezig…' : 'Bevestigen'}</button>
                </div>
              </form>
            )}

            <div className="card-actions">
              <button disabled={busy || sync.status === 'busy'} onClick={() => void act(sync.syncNow)}>
                Nu synchroniseren
              </button>
              <button className="secondary" onClick={() => { clear(); setPanel(panel === 'code' ? null : 'code'); }}>
                Herstelcode tonen
              </button>
              <button className="secondary" onClick={() => { clear(); setPanel(panel === 'password' ? null : 'password'); }}>
                Wachtwoord wijzigen
              </button>
              <button className="secondary" onClick={() => { clear(); setPanel(panel === 'logout' ? null : 'logout'); }}>
                Uitloggen
              </button>
              {sync.hasSafety && (
                <button className="secondary" onClick={sync.downloadSafety}>
                  Reservekopie downloaden
                </button>
              )}
            </div>

            {panel === 'code' && (
              <div className="panel">
                <h3>Je herstelcode</h3>
                <CodeBox code={sync.code!} />
                <p className="muted small">Hiermee kies je een nieuw wachtwoord als je het oude vergeet. Wie deze code heeft, kan je gegevens lezen: bewaar ze zoals een wachtwoord.</p>
              </div>
            )}
            {panel === 'password' && (
              <form className="panel stack" onSubmit={(e) => { e.preventDefault(); void doChange(); }}>
                <h3>Wachtwoord wijzigen</h3>
                <input type="email" name="email" autoComplete="username" value={account!.email} readOnly hidden />
                <TextField label="Huidig wachtwoord">
                  <input type="password" name="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required />
                </TextField>
                {newPasswordInputs()}
                <div className="card-actions">
                  <button type="submit" disabled={busy || !cur || !!passwordProblem(pw, account!.email) || pw !== pw2}>
                    {busy ? 'Bezig…' : 'Wachtwoord wijzigen'}
                  </button>
                </div>
              </form>
            )}
            {panel === 'logout' && (
              <div className="panel">
                <h3>Uitloggen</h3>
                <p className="muted small">Is dit je eigen toestel, dan mogen de gegevens blijven staan. Op een gedeelde computer wis je ze best mee; in de cloud blijven ze bewaard.</p>
                <div className="card-actions">
                  <button onClick={() => doLogout(true)}>Uitloggen en hier wissen</button>
                  <button className="secondary" onClick={() => doLogout(false)}>
                    Uitloggen, gegevens laten staan
                  </button>
                </div>
              </div>
            )}

            <p className="small">
              <button className="link" onClick={() => { clear(); setPanel(panel === 'delete' ? null : 'delete'); }}>
                Account verwijderen
              </button>
            </p>
            {panel === 'delete' && (
              <form className="panel stack" onSubmit={(e) => { e.preventDefault(); void doDelete(); }}>
                <h3>Account verwijderen</h3>
                <p className="muted small">
                  Dit verwijdert je account en de versleutelde kopie in de cloud, definitief. Andere toestellen kunnen daarna niet meer synchroniseren.
                </p>
                <label className="inline">
                  <input type="checkbox" checked={wipeToo} onChange={(e) => setWipeToo(e.target.checked)} /> Wis ook de gegevens op dit toestel
                </label>
                <TextField label="Je wachtwoord, ter bevestiging">
                  <input type="password" name="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required />
                </TextField>
                <div className="card-actions">
                  <button type="submit" className="danger" disabled={busy || !cur}>
                    {busy ? 'Bezig…' : 'Definitief verwijderen'}
                  </button>
                </div>
              </form>
            )}
            {sync.hasSafety && <p className="muted small">De reservekopie is de versie die je bij een conflict niet koos. Je kan ze laden met “Back-up laden” onderaan.</p>}
          </>
        )}

        {msg && (
          <p className="warn-text" role="alert">
            {msg}
          </p>
        )}

        {!fresh && !isStandalone() && (
          <p className="muted small note">Tip voor iPhone en iPad: zet Later op je beginscherm (deelknop, dan “Zet op beginscherm”). Dan opent het als een app.</p>
        )}
      </div>
    </div>
  );
}
