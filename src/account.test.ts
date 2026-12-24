import { beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error gewone JavaScript-module zonder types
import { makeSyncHandler, memoryStore } from '../server/syncHandler.js';
import { AccountError, accountFilesMissing, changePassword, checkPassword, deleteAccount, logIn, passwordProblem, resetWithCode, restoreAccount, signUp, validEmail } from './account';
import { apiGet, apiPut, derive, encrypt, newCode } from './sync';

let store: ReturnType<typeof memoryStore>;

/** fetch die rechtstreeks het echte eindpunt aanroept, met opslag in het geheugen. */
function install() {
  store = memoryStore();
  const handler = makeSyncHandler(store);
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const u = new URL(url, 'http://x');
    return new Promise((resolve) => {
      const res: any = {
        code: 200,
        setHeader() {},
        status(c: number) { this.code = c; return this; },
        json(b: unknown) { resolve({ ok: this.code < 400, status: this.code, json: async () => b }); },
      };
      handler({ method: init?.method ?? 'GET', query: Object.fromEntries(u.searchParams), body: init?.body }, res);
    });
  });
}
const kind = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'geen fout';
  } catch (e) {
    return e instanceof AccountError ? e.kind : `andere fout: ${e}`;
  }
};
const MAIL = 'Ada@Example.com';
const PW = 'een lange zin 42';

beforeEach(install);
vi.setConfig({ testTimeout: 60_000 });

describe('account', () => {
  it('keurt e-mailadressen en wachtwoorden', () => {
    expect(validEmail(' ada@example.com ')).toBe(true);
    expect(validEmail('ada@example')).toBe(false);
    expect(passwordProblem('kort')).not.toBe('');
    expect(passwordProblem('aaaaaaaaaaaa')).not.toBe('');
    expect(passwordProblem('ada@example.com', 'ada@example.com')).not.toBe('');
    expect(passwordProblem(PW, MAIL)).toBe('');
  });

  it('aanmaken en inloggen geven dezelfde herstelcode; hoofdletters in het adres maken niet uit', async () => {
    const made = await signUp(MAIL, PW);
    expect(made.existed).toBeUndefined();
    expect(made.email).toBe('ada@example.com');
    const back = await logIn('ada@example.com ', PW);
    expect(back.code).toBe(made.code);
    expect(back.pwId).toBe(made.pwId);
    expect(await checkPassword(back, PW)).toBe(true);
    expect(await checkPassword(back, PW + 'x')).toBe(false);
  });

  it('weigert een fout wachtwoord of een onbekend adres met dezelfde melding', async () => {
    await signUp(MAIL, PW);
    expect(await kind(logIn(MAIL, 'een andere zin 42'))).toBe('wrong-login');
    expect(await kind(logIn('eve@example.com', PW))).toBe('wrong-login');
  });

  it('twee keer aanmaken met dezelfde gegevens logt gewoon in', async () => {
    const a = await signUp(MAIL, PW);
    const b = await signUp(MAIL, PW);
    expect(b.existed).toBe(true);
    expect(b.code).toBe(a.code);
    expect(store.files.size).toBe(2);
  });

  it('de server krijgt geen e-mailadres, wachtwoord of code te zien', async () => {
    const made = await signUp(MAIL, PW);
    const all = JSON.stringify([...store.files.entries()]).toLowerCase();
    expect(all).not.toContain('ada');
    expect(all).not.toContain('example.com');
    expect(all).not.toContain(PW);
    expect(all).not.toContain(made.code.toLowerCase());
    expect(all).not.toContain(made.code.replace(/-/g, '').toLowerCase());
  });

  it('met de herstelcode kies je een nieuw wachtwoord en vervalt het oude', async () => {
    const made = await signUp(MAIL, PW);
    const reset = await resetWithCode(made.code.toLowerCase().replace(/-/g, ' '), 'helemaal nieuw 99');
    expect(reset.email).toBe('ada@example.com');
    expect(reset.code).toBe(made.code);
    expect((await logIn(MAIL, 'helemaal nieuw 99')).code).toBe(made.code);
    expect(await kind(logIn(MAIL, PW))).toBe('wrong-login');
    expect(store.files.size).toBe(2);
    // en nog een keer: het vorige wachtwoordbestand wordt telkens opgeruimd
    await resetWithCode(made.code, 'nog een derde 77');
    expect(await kind(logIn(MAIL, 'helemaal nieuw 99'))).toBe('wrong-login');
    expect(store.files.size).toBe(2);
  });

  it('wachtwoord wijzigen vraagt het huidige wachtwoord', async () => {
    const made = await signUp(MAIL, PW);
    expect(await kind(changePassword(made, made.code, 'fout wachtwoord', 'helemaal nieuw 99'))).toBe('wrong-password');
    const s = await changePassword(made, made.code, PW, 'helemaal nieuw 99');
    expect(s.pwId).not.toBe(made.pwId);
    expect((await logIn(MAIL, 'helemaal nieuw 99')).code).toBe(made.code);
  });

  it('een onbekende of foute herstelcode doet niets', async () => {
    await signUp(MAIL, PW);
    expect(await kind(resetWithCode(newCode(), 'helemaal nieuw 99'))).toBe('unknown-code');
    expect(await kind(resetWithCode('ABC', 'helemaal nieuw 99'))).toBe('input');
    expect(store.files.size).toBe(2);
  });

  it('een synchronisatiecode van vroeger wordt een account, met dezelfde gegevens', async () => {
    const code = newCode();
    const { key, id } = await derive(code);
    await apiPut(id, await encrypt(key, '{"oud":true}'), 'x', null);
    expect(await kind(resetWithCode(code, 'helemaal nieuw 99'))).toBe('need-email');
    const s = await resetWithCode(code, 'helemaal nieuw 99', MAIL);
    expect(s.code).toBe(code);
    expect((await logIn(MAIL, 'helemaal nieuw 99')).code).toBe(code);
    // of rechtstreeks bij het aanmaken op een toestel dat de code al gebruikt
    const code2 = newCode();
    const made = await signUp('bob@example.com', PW, code2);
    expect(made.code).toBe(code2);
    expect(await kind(signUp('carol@example.com', PW, code2))).toBe('has-account');
  });

  it('na een verhuis van de opslag zet een ingelogd toestel het account terug met hetzelfde wachtwoord en dezelfde code', async () => {
    const made = await signUp(MAIL, PW);
    const account = { email: made.email, pwId: made.pwId };
    expect(await accountFilesMissing(made.code)).toBe(false);
    install(); // de opslag is leeg: alles van vroeger is weg
    expect(store.files.size).toBe(0);
    expect(await accountFilesMissing(made.code)).toBe(true);
    expect(await kind(logIn(MAIL, PW))).toBe('wrong-login');
    expect(await kind(restoreAccount(account, 'een ander wachtwoord 1', made.code))).toBe('wrong-password');
    expect(store.files.size).toBe(0);
    const back = await restoreAccount(account, PW, made.code);
    expect(back).toMatchObject({ email: made.email, pwId: made.pwId, code: made.code });
    expect(store.files.size).toBe(2);
    expect(await accountFilesMissing(made.code)).toBe(false);
    expect((await logIn(MAIL, PW)).code).toBe(made.code);
    // nog eens terugzetten verandert niets
    await restoreAccount(account, PW, made.code);
    expect(store.files.size).toBe(2);
    // ontbreekt enkel het wachtwoordbestand, dan komt ook dat terug
    await store.remove(made.pwId);
    expect(await accountFilesMissing(made.code)).toBe(true);
    await restoreAccount(account, PW, made.code);
    expect((await logIn(MAIL, PW)).code).toBe(made.code);
  });

  it('account verwijderen haalt alles weg uit de cloud', async () => {
    const made = await signUp(MAIL, PW);
    const { key, id } = await derive(made.code);
    await apiPut(id, await encrypt(key, '{"gegevens":1}'), 'x', null);
    expect(store.files.size).toBe(3);
    await deleteAccount(made, made.code);
    expect(store.files.size).toBe(0);
    expect((await apiGet(id)).found).toBe(false);
    expect(await kind(logIn(MAIL, PW))).toBe('wrong-login');
  });
});
