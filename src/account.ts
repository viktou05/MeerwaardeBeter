// Inloggen met e-mail en wachtwoord, bovenop de versleutelde synchronisatie.
//
// Er komt geen gewone gebruikerslijst op de server. Alles gebeurt in de browser:
//  - De gegevens zijn versleuteld met de herstelcode van 20 tekens (zie sync.ts). Die code is de echte sleutel.
//  - Uit e-mail + wachtwoord wordt een sleutel en een bestandsnaam afgeleid. In dat "wachtwoordbestand" staat de
//    herstelcode, versleuteld. Inloggen = dat bestand vinden en openen, en daarna gewoon synchroniseren.
//  - Uit de herstelcode wordt nog een tweede bestandsnaam afgeleid. In dat "codebestand" staat, versleuteld, welk
//    e-mailadres en welk wachtwoordbestand bij de code horen. Zo kan je met de code een nieuw wachtwoord kiezen
//    en wordt het oude wachtwoord ongeldig.
// De server ziet nooit een e-mailadres, wachtwoord of code, en kan niets ontsleutelen. Er worden geen mails
// verstuurd: wie zijn wachtwoord én zijn herstelcode kwijt is, kan niet meer aan de cloudkopie.
import { apiDelete, apiGet, apiPut, cleanCode, Conflict, decrypt, derive, encrypt, formatCode, newCode, validCode } from './sync';

const KEY = 'later.account.v1';
const PW_SALT = 'later-account-v1|';
const INDEX_SALT = 'later-account-index-v1';
const PW_ITERATIONS = 600_000;
export const MIN_PASSWORD = 10;

export interface Account {
  email: string;
  /** Bestandsnaam van het wachtwoordbestand; dient ook om het huidige wachtwoord na te kijken. */
  pwId: string;
}

/** Fouten met een tekst die zo aan de gebruiker getoond mag worden. */
export class AccountError extends Error {
  kind: 'wrong-login' | 'unknown-code' | 'need-email' | 'has-account' | 'wrong-password' | 'input';
  constructor(kind: AccountError['kind'], message: string) {
    super(message);
    this.kind = kind;
  }
}

export const cleanEmail = (s: string) => s.trim().toLowerCase();
export const validEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail(s));

/** Waarom een wachtwoord niet goed genoeg is, of een lege tekst als het in orde is. */
export function passwordProblem(pw: string, email = ''): string {
  if (pw.length < MIN_PASSWORD) return `Kies een wachtwoord van minstens ${MIN_PASSWORD} tekens.`;
  if (new Set(pw).size < 5) return 'Dat wachtwoord is te eenvoudig: gebruik meer verschillende tekens.';
  const e = cleanEmail(email);
  if (e && (pw.toLowerCase() === e || pw.toLowerCase() === e.split('@')[0])) return 'Gebruik niet je e-mailadres als wachtwoord.';
  return '';
}

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

// De laatste afleidingen blijven even in het geheugen: aanmaken of herstellen heeft dezelfde sleutel meerdere keren nodig,
// en elke afleiding kost op een gsm al gauw een seconde.
const cache = new Map<string, Promise<{ key: CryptoKey; id: string }>>();
function pbkdf(secret: string, salt: string, iterations: number): Promise<{ key: CryptoKey; id: string }> {
  const k = `${salt}\u0000${secret}`;
  let hit = cache.get(k);
  if (!hit) {
    hit = slowPbkdf(secret, salt, iterations);
    hit.catch(() => cache.delete(k));
    cache.set(k, hit);
    if (cache.size > 6) cache.delete(cache.keys().next().value!);
  }
  return hit;
}
async function slowPbkdf(secret: string, salt: string, iterations: number): Promise<{ key: CryptoKey; id: string }> {
  const material = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations, hash: 'SHA-256' }, material, 512);
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { key, id: hex(bits.slice(32, 64)) };
}

/** Sleutel en bestandsnaam van het wachtwoordbestand. Het e-mailadres zit in het zout: hetzelfde wachtwoord bij een ander adres geeft iets heel anders. */
export const derivePassword = (email: string, password: string) => pbkdf(password, PW_SALT + cleanEmail(email), PW_ITERATIONS);
/** Sleutel en bestandsnaam van het codebestand. */
export const deriveIndex = (code: string) => pbkdf(cleanCode(code), INDEX_SALT, 200_000);

// ---------- wat dit toestel onthoudt ----------

export function readAccount(): Account | null {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) || 'null');
    return a && typeof a.email === 'string' && typeof a.pwId === 'string' ? a : null;
  } catch {
    return null;
  }
}
export function writeAccount(a: Account | null) {
  try {
    if (a) localStorage.setItem(KEY, JSON.stringify(a));
    else localStorage.removeItem(KEY);
  } catch {
    /* geen opslag */
  }
}

// ---------- de bestanden ----------

interface PwFile {
  v: 1;
  code: string;
}
interface IndexFile {
  v: 1;
  email: string;
  pwId: string;
}

async function readPw(email: string, password: string): Promise<{ id: string; code?: string }> {
  const { key, id } = await derivePassword(email, password);
  const r = await apiGet(id);
  if (!r.found || !r.body) return { id };
  try {
    const f = JSON.parse(await decrypt(key, r.body)) as PwFile;
    return validCode(f.code) ? { id, code: formatCode(f.code) } : { id };
  } catch {
    return { id };
  }
}
async function writePw(email: string, password: string, code: string): Promise<string> {
  const { key, id } = await derivePassword(email, password);
  const body = await encrypt(key, JSON.stringify({ v: 1, code: formatCode(code) } satisfies PwFile));
  try {
    await apiPut(id, body, new Date().toISOString(), null);
  } catch (e) {
    // Bestaat het al, dan is het met dezelfde sleutel gemaakt: nakijken dat het naar dezelfde code wijst.
    if (!(e instanceof Conflict)) throw e;
    const cur = await readPw(email, password);
    if (cur.code !== formatCode(code)) throw new AccountError('has-account', 'Met dit e-mailadres en wachtwoord bestaat al een ander account. Log daarmee in.');
  }
  return id;
}
async function readIndex(code: string): Promise<{ id: string; key: CryptoKey; etag?: string; file?: IndexFile }> {
  const { key, id } = await deriveIndex(code);
  const r = await apiGet(id);
  if (!r.found || !r.body) return { id, key };
  try {
    const f = JSON.parse(await decrypt(key, r.body)) as IndexFile;
    return { id, key, etag: r.etag, file: typeof f.email === 'string' && typeof f.pwId === 'string' ? f : undefined };
  } catch {
    return { id, key, etag: r.etag };
  }
}
async function writeIndex(code: string, file: IndexFile, etag: string | undefined) {
  const { key, id } = await deriveIndex(code);
  const body = await encrypt(key, JSON.stringify(file));
  await apiPut(id, body, new Date().toISOString(), etag ?? null);
}

// ---------- wat de gebruiker kan doen ----------

export interface Session extends Account {
  code: string;
  /** Het account bestond al: er is ingelogd in plaats van aangemaakt. */
  existed?: boolean;
}

/** Inloggen: geeft de herstelcode terug waarmee de synchronisatie gekoppeld wordt. */
export async function logIn(email: string, password: string): Promise<Session> {
  if (!validEmail(email)) throw new AccountError('input', 'Vul je e-mailadres volledig in.');
  const pw = await readPw(email, password);
  if (!pw.code) throw new AccountError('wrong-login', 'E-mailadres of wachtwoord klopt niet.');
  return { email: cleanEmail(email), pwId: pw.id, code: pw.code };
}

/**
 * Account maken. Met existingCode wordt een synchronisatiecode die dit toestel al gebruikt de herstelcode van het
 * nieuwe account, zodat de gegevens in de cloud dezelfde blijven.
 */
export async function signUp(email: string, password: string, existingCode?: string): Promise<Session> {
  if (!validEmail(email)) throw new AccountError('input', 'Vul je e-mailadres volledig in.');
  const problem = passwordProblem(password, email);
  if (problem) throw new AccountError('input', problem);
  const mail = cleanEmail(email);
  const had = await readPw(mail, password);
  if (had.code) return { email: mail, pwId: had.id, code: had.code, existed: true };
  const code = existingCode && validCode(existingCode) ? formatCode(existingCode) : newCode();
  const idx = await readIndex(code);
  if (idx.file) throw new AccountError('has-account', `Bij deze gegevens hoort al een account (${idx.file.email}). Log daarmee in, of kies “Wachtwoord vergeten”.`);
  const pwId = await writePw(mail, password, code);
  await writeIndex(code, { v: 1, email: mail, pwId }, idx.etag);
  return { email: mail, pwId, code };
}

/**
 * Een nieuw wachtwoord kiezen met de herstelcode. Het oude wachtwoord werkt daarna niet meer.
 * Hoort er bij de code nog geen account (enkel een synchronisatiecode van vroeger), dan is ook een e-mailadres nodig.
 */
export async function resetWithCode(code: string, newPassword: string, email?: string): Promise<Session> {
  if (!validCode(code)) throw new AccountError('input', 'Die herstelcode klopt niet: het zijn 20 letters en cijfers.');
  const idx = await readIndex(code);
  let mail = idx.file?.email;
  if (!mail) {
    const data = await apiGet((await derive(code)).id);
    if (!data.found) throw new AccountError('unknown-code', 'Bij deze herstelcode zijn geen gegevens gevonden. Kijk na of je ze juist overnam.');
    if (!email || !validEmail(email)) throw new AccountError('need-email', 'Bij deze code hoort nog geen account. Vul ook een e-mailadres in om er een te maken.');
    mail = cleanEmail(email);
  }
  const problem = passwordProblem(newPassword, mail);
  if (problem) throw new AccountError('input', problem);
  const pwId = await writePw(mail, newPassword, code);
  await writeIndex(code, { v: 1, email: mail, pwId }, idx.etag);
  if (idx.file && idx.file.pwId !== pwId) await apiDelete(idx.file.pwId).catch(() => undefined);
  return { email: mail, pwId, code: formatCode(code) };
}

/**
 * Klopt dit wachtwoord voor het account? Met de code wordt in de cloud nagekeken welk wachtwoord nu geldt
 * (het kan op een ander toestel gewijzigd zijn); zonder code telt wat dit toestel onthield.
 */
export async function checkPassword(account: Account, password: string, code?: string): Promise<boolean> {
  const id = (await derivePassword(account.email, password)).id;
  if (code) {
    const idx = await readIndex(code);
    if (idx.file) return id === idx.file.pwId;
  }
  return id === account.pwId;
}

/**
 * Ontbreken de accountbestanden in de cloud (het wachtwoordbestand of het bestand bij de herstelcode)?
 * Dat kan na een verhuis van de opslag: de gegevens gaan vanaf dit toestel vanzelf opnieuw omhoog, maar het
 * wachtwoordbestand kan enkel met het wachtwoord opnieuw gemaakt worden. Tot dan lukt inloggen elders niet.
 */
export async function accountFilesMissing(code: string): Promise<boolean> {
  const idx = await readIndex(code);
  if (!idx.file) return true;
  return !(await apiGet(idx.file.pwId)).found;
}

/** Zet de accountbestanden terug vanaf een toestel dat nog ingelogd is. Het wachtwoord blijft hetzelfde, de herstelcode ook. */
export async function restoreAccount(account: Account, password: string, code: string): Promise<Session> {
  const mail = cleanEmail(account.email);
  const idx = await readIndex(code);
  // Wijst de cloud al naar een ander wachtwoord (elders gewijzigd), dan geldt dat; anders wat dit toestel onthield.
  const expected = idx.file?.pwId ?? account.pwId;
  if ((await derivePassword(mail, password)).id !== expected) throw new AccountError('wrong-password', 'Dat is niet het wachtwoord van dit account.');
  const pwId = await writePw(mail, password, code);
  if (!idx.file) await writeIndex(code, { v: 1, email: mail, pwId }, idx.etag);
  return { email: mail, pwId, code: formatCode(code) };
}

/** Wachtwoord wijzigen terwijl je ingelogd bent. */
export async function changePassword(account: Account, code: string, current: string, next: string): Promise<Session> {
  if (!(await checkPassword(account, current, code))) throw new AccountError('wrong-password', 'Je huidige wachtwoord klopt niet.');
  return resetWithCode(code, next);
}

/** Het account en alle gegevens in de cloud verwijderen. De gegevens op dit toestel blijven staan. */
export async function deleteAccount(account: Account | null, code: string): Promise<void> {
  const idx = await readIndex(code);
  const pwId = idx.file?.pwId ?? account?.pwId;
  if (pwId) await apiDelete(pwId);
  await apiDelete(idx.id);
  await apiDelete((await derive(code)).id);
}
