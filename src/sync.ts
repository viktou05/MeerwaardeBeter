// Synchronisatie tussen toestellen, versleuteld in de browser.
//
// Je kiest geen wachtwoord: de app maakt een synchronisatiecode van 20 tekens. Uit die code worden twee dingen
// afgeleid: een sleutel (AES-256) waarmee alles versleuteld wordt vóór het de browser verlaat, en een id
// waaronder de server het versleutelde bestand bewaart. De server (en wie er ooit in zou kijken) ziet dus
// enkel onleesbare tekst. Zonder de code is er niets mee te doen; ben je de code kwijt op al je toestellen,
// dan kan niemand de cloudkopie nog openen. De gegevens op je toestel zelf blijven gewoon staan.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppData } from './engine/types';
import type { Plan } from './plan/types';
import { normalize } from './store';
import { normalizePlan } from './plan/store';

const KEY = 'later.sync.v1';
const SAFETY = 'later.sync.safety.v1';
const SALT = 'later-sync-v1';
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // zonder I, L, O en U: geen verwarring bij overtypen

interface Stored {
  code: string;
  /** Etag van de cloudversie waarmee dit toestel het laatst gelijk stond. */
  etag?: string;
  /** Vingerafdruk van de lokale gegevens op dat moment. */
  hash?: string;
  at?: string;
}

export type SyncStatus = 'off' | 'busy' | 'ok' | 'conflict' | 'unavailable' | 'error';

export interface Payload {
  later: 1;
  plan: Plan;
  meerwaarde: AppData;
  savedAt?: string;
  /** Enkel bij opnieuw aanmaken na een lege cloud: de datum van de versie waarmee het toestel toen gelijk stond. */
  restoredFrom?: string;
}

export interface SyncCtl {
  status: SyncStatus;
  code?: string;
  /** Tijdstip van de laatste geslaagde synchronisatie (ISO). */
  at?: string;
  error?: string;
  /** De gegevens op dit toestel waren leeg en zijn uit de cloud teruggezet. */
  restored: boolean;
  conflict?: { at?: string; remote: Payload };
  /** Er staat een reservekopie klaar van de versie die bij een conflict niet gekozen werd. */
  hasSafety: boolean;
  enable: () => Promise<void>;
  join: (code: string) => Promise<void>;
  disable: () => void;
  resolve: (keep: 'cloud' | 'local') => Promise<void>;
  syncNow: () => Promise<void>;
  downloadSafety: () => void;
  dismissRestored: () => void;
}

// ---------- code, sleutel en versleuteling ----------

export function newCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(20));
  return formatCode([...b].map((x) => ALPHABET[x % 32]).join(''));
}

/** Hoofdletters, zonder streepjes of spaties; O wordt 0, I en L worden 1. */
export function cleanCode(s: string): string {
  return s.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
}
export const formatCode = (s: string) => cleanCode(s).replace(/(.{5})(?=.)/g, '$1-');
export const validCode = (s: string) => cleanCode(s).length === 20 && [...cleanCode(s)].every((c) => ALPHABET.includes(c));

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

function toB64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const derived = new Map<string, Promise<{ key: CryptoKey; id: string }>>();
export function derive(code: string): Promise<{ key: CryptoKey; id: string }> {
  const c = cleanCode(code);
  if (!derived.has(c)) {
    derived.set(
      c,
      (async () => {
        const material = await crypto.subtle.importKey('raw', enc.encode(c), 'PBKDF2', false, ['deriveBits']);
        const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(SALT), iterations: 200_000, hash: 'SHA-256' }, material, 512);
        const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
        return { key, id: hex(bits.slice(32, 64)) };
      })(),
    );
  }
  return derived.get(c)!;
}

export async function encrypt(key: CryptoKey, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text)));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return toB64(out);
}
export async function decrypt(key: CryptoKey, body: string): Promise<string> {
  const raw = fromB64(body);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12) }, key, raw.subarray(12));
  return new TextDecoder().decode(pt);
}

// ---------- wat telt als "veranderd" ----------

/**
 * De gegevens zonder de automatisch opgehaalde koersen. Koersen haalt elk toestel zelf op; ze mogen geen
 * synchronisatie of conflict veroorzaken.
 */
export function stableString(plan: Plan, data: AppData): string {
  const assets = data.assets.map((a) => {
    if (a.priceManual) return a;
    const { currentPrice: _p, priceDate: _d, quoteSource: _s, ...rest } = a;
    return rest;
  });
  const { fifoNotice: _n, ...settings } = data.settings;
  return JSON.stringify({ plan, meerwaarde: { ...data, assets, settings } });
}

export async function fingerprint(plan: Plan, data: AppData): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(stableString(plan, data))));
}

export function isEmpty(plan: Plan, data: AppData): boolean {
  return (
    !plan.birthYear && plan.pots.length === 0 && plan.properties.length === 0 && plan.loans.length === 0 && plan.snapshots.length === 0 &&
    data.accounts.length === 0 && data.startPositions.length === 0 && data.transactions.length === 0
  );
}

// ---------- opslag van de instellingen op dit toestel ----------

function readStored(): Stored | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    return s && typeof s.code === 'string' && validCode(s.code) ? s : null;
  } catch {
    return null;
  }
}
function writeStored(s: Stored | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* geen opslag */
  }
}
const hasSafetyCopy = () => {
  try {
    return !!localStorage.getItem(SAFETY);
  } catch {
    return false;
  }
};

// ---------- de koppeling met de app ----------

interface Remote {
  found: boolean;
  etag?: string;
  at?: string;
  body?: string;
}
export class NotConfigured extends Error {}
export class Conflict extends Error {}
// Etags vergelijken zonder aanhalingstekens of W/-voorvoegsel.
const bare = (e?: string) => String(e || '').replace(/^W\//, '').replace(/"/g, '');

export async function apiGet(id: string): Promise<Remote> {
  const r = await fetch(`/api/sync?id=${id}`, { cache: 'no-store' });
  const b = await r.json().catch(() => ({}));
  if (r.status === 501 || b?.error === 'not_configured') throw new NotConfigured();
  if (!r.ok || !b.ok) throw new Error(b?.error || `HTTP ${r.status}`);
  return b;
}
export async function apiPut(id: string, body: string, at: string, ifMatch: string | null): Promise<string> {
  const payload = JSON.stringify({ id, body, at, ifMatch });
  // keepalive laat een verzoek aflopen terwijl het tabblad sluit; browsers staan dat enkel toe voor kleine verzoeken.
  const r = await fetch('/api/sync', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: payload.length < 60_000 });
  const b = await r.json().catch(() => ({}));
  if (r.status === 501 || b?.error === 'not_configured') throw new NotConfigured();
  if (r.status === 409) throw new Conflict();
  if (!r.ok || !b.ok) throw new Error(b?.error === 'full' ? 'De cloudopslag zit vol: er kunnen geen nieuwe accounts bij.' : b?.error || `HTTP ${r.status}`);
  return b.etag;
}

export async function apiDelete(id: string): Promise<void> {
  const r = await fetch(`/api/sync?id=${id}`, { method: 'DELETE' });
  const b = await r.json().catch(() => ({}));
  if (r.status === 501 || b?.error === 'not_configured') throw new NotConfigured();
  if (!r.ok || !b.ok) throw new Error(b?.error || `HTTP ${r.status}`);
}

// Elke bewaarbeurt telt mee voor de gratis limiet van de opslag: daarom even wachten na een wijziging,
// en bij terugkeren naar de app niet vaker dan om de twee minuten gaan kijken.
const DEBOUNCE_MS = 15_000;
const RECHECK_MS = 120_000;

export function useSync(plan: Plan, data: AppData, apply: (p: Plan, d: AppData) => void): SyncCtl {
  const [stored, setStoredState] = useState<Stored | null>(readStored);
  const [status, setStatus] = useState<SyncStatus>(() => (readStored() ? 'busy' : 'off'));
  const [error, setError] = useState<string>();
  const [conflict, setConflict] = useState<SyncCtl['conflict'] & { etag?: string }>();
  const [restored, setRestored] = useState(false);
  const [hasSafety, setHasSafety] = useState(hasSafetyCopy);

  const latest = useRef({ plan, data });
  latest.current = { plan, data };
  const st = useRef<Stored | null>(stored);
  const busy = useRef(false);
  const again = useRef(false);
  const wantFull = useRef(false);
  const blocked = useRef(false); // conflict open: niets automatisch versturen
  const applyRef = useRef(apply);
  applyRef.current = apply;

  const setStored = (s: Stored | null) => {
    st.current = s;
    writeStored(s);
    setStoredState(s);
  };
  const fail = (e: unknown) => {
    if (e instanceof NotConfigured) {
      setStatus('unavailable');
      setError(undefined);
    } else {
      setStatus('error');
      setError(navigator.onLine === false ? 'Geen internet: de synchronisatie gebeurt zodra je weer online bent.' : 'De synchronisatie lukte niet. De app probeert het later opnieuw.');
    }
  };

  const keepSafety = (label: string, p: Payload) => {
    try {
      localStorage.setItem(SAFETY, JSON.stringify({ label, savedAt: new Date().toISOString(), ...p }));
      setHasSafety(true);
    } catch {
      /* geen opslag */
    }
  };

  /** Stuurt de lokale gegevens naar de cloud. ifMatch = de etag waarop we verder werkten, of null om aan te maken. */
  const push = async (ifMatch: string | null) => {
    const cur = st.current;
    if (!cur) return;
    const { plan: p, data: d } = latest.current;
    const { key, id } = await derive(cur.code);
    const at = new Date().toISOString();
    // Was de cloud leeg terwijl dit toestel al eens synchroniseerde (de opslag is verhuisd of gewist), dan gaat mee
    // van wanneer deze versie dateert. Een toestel dat nadien nog synchroniseerde, neemt ze dan niet blind over.
    const restoredFrom = ifMatch === null && cur.at ? cur.at : undefined;
    const body = await encrypt(key, JSON.stringify({ later: 1, plan: p, meerwaarde: d, savedAt: at, ...(restoredFrom ? { restoredFrom } : {}) } satisfies Payload));
    const hash = await fingerprint(p, d);
    const etag = await apiPut(id, body, at, ifMatch);
    setStored({ ...cur, etag, hash, at });
  };

  /** Eén volledige ronde: kijken wat er in de cloud staat en beslissen wie gelijk heeft. */
  const round = async () => {
    const cur = st.current;
    if (!cur || blocked.current) return;
    const { key, id } = await derive(cur.code);
    const { plan: p, data: d } = latest.current;
    const localHash = await fingerprint(p, d);
    const localEmpty = isEmpty(p, d);
    const remote = await apiGet(id);

    if (!remote.found) {
      if (!localEmpty) await push(null);
      setStatus('ok');
      return;
    }
    if (cur.etag && bare(remote.etag) === bare(cur.etag)) {
      // De cloud is niet veranderd sinds onze laatste synchronisatie.
      if (localHash !== cur.hash) await push(cur.etag ?? null);
      setStatus('ok');
      return;
    }
    // De cloud heeft een versie die dit toestel nog niet kent.
    const raw = JSON.parse(await decrypt(key, remote.body!)) as Payload;
    const rp = normalizePlan(raw.plan);
    const rd = normalize(raw.meerwaarde);
    const remoteHash = await fingerprint(rp, rd);
    const remoteEmpty = isEmpty(rp, rd);
    if (remoteHash === localHash) {
      setStored({ ...cur, etag: remote.etag, hash: localHash, at: remote.at });
      setStatus('ok');
      return;
    }
    const localUnchanged = cur.hash !== undefined && localHash === cur.hash;
    // De cloudversie is teruggezet door een toestel dat minder recent synchroniseerde dan dit: mogelijk ouder dan wat hier staat.
    const olderRestore = !localEmpty && !!raw.restoredFrom && !!cur.at && raw.restoredFrom < cur.at;
    if ((localEmpty || localUnchanged) && !(remoteEmpty && !localEmpty) && !olderRestore) {
      // Dit toestel heeft zelf niets nieuws: de cloudversie overnemen.
      setStored({ ...cur, etag: remote.etag, hash: remoteHash, at: remote.at });
      applyRef.current(rp, rd);
      if (localEmpty && !remoteEmpty) setRestored(true);
      setStatus('ok');
      return;
    }
    // Beide kanten zijn veranderd (of de cloud is leeg terwijl hier gegevens staan): jij kiest.
    blocked.current = true;
    setConflict({ at: remote.at, etag: remote.etag, remote: { later: 1, plan: rp, meerwaarde: rd, savedAt: raw.savedAt, ...(olderRestore ? { restoredFrom: raw.restoredFrom } : {}) } });
    setStatus('conflict');
  };

  /**
   * 'check' kijkt eerst wat er in de cloud staat (bij openen, terugkeren, handmatig).
   * 'change' komt na een wijziging op dit toestel: is er niets veranderd, dan gebeurt er niets; anders
   * gaat de nieuwe versie meteen door, en kijkt de server zelf na of de cloud nog op de oude versie staat.
   */
  const run = useCallback(async (kind: 'check' | 'change' = 'check') => {
    if (!st.current) return;
    if (busy.current) {
      again.current = true;
      if (kind === 'check') wantFull.current = true;
      return;
    }
    busy.current = true;
    try {
      let full = kind === 'check';
      do {
        again.current = false;
        if (wantFull.current) {
          full = true;
          wantFull.current = false;
        }
        try {
          const cur = st.current;
          if (!full && cur?.etag && !blocked.current) {
            const { plan: p, data: d } = latest.current;
            if ((await fingerprint(p, d)) !== cur.hash) await push(cur.etag);
            setStatus((s) => (s === 'unavailable' || s === 'conflict' ? s : 'ok'));
          } else await round();
          setError(undefined);
        } catch (e) {
          if (e instanceof Conflict) {
            // De cloud staat niet meer op de versie die dit toestel kende: eerst vergelijken.
            again.current = true;
            full = true;
          } else {
            fail(e);
            break;
          }
        }
      } while (again.current);
    } finally {
      busy.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Bij het openen, en telkens je naar de app terugkeert.
  useEffect(() => {
    let last = Date.now();
    void run();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        if (Date.now() - last < RECHECK_MS) return;
        last = Date.now();
        void run();
      } else void run('change'); // het tabblad verdwijnt: wat nog niet bewaard is meteen doorsturen
    };
    const onOnline = () => void run();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
  }, [run]);

  // Na elke wijziging, even wachten tot je klaar bent met typen.
  useEffect(() => {
    if (!st.current) return;
    const t = window.setTimeout(() => void run('change'), DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [plan, data, run]);

  const enable = async () => {
    const code = newCode();
    setStatus('busy');
    setStored({ code });
    await run();
  };
  const join = async (code: string) => {
    if (!validCode(code)) throw new Error('Die code klopt niet: het zijn 20 letters en cijfers.');
    setStatus('busy');
    blocked.current = false;
    setConflict(undefined);
    setStored({ code: formatCode(code) });
    await run();
  };
  const disable = () => {
    blocked.current = false;
    setConflict(undefined);
    setStored(null);
    setStatus('off');
    setError(undefined);
  };
  const resolve = async (keep: 'cloud' | 'local') => {
    const cur = st.current;
    const c = conflict;
    if (!cur || !c) return;
    const { plan: p, data: d } = latest.current;
    setStatus('busy');
    try {
      if (keep === 'cloud') {
        keepSafety('De versie van dit toestel, vervangen door de cloudversie', { later: 1, plan: p, meerwaarde: d });
        setStored({ ...cur, etag: c.etag, hash: await fingerprint(c.remote.plan, c.remote.meerwaarde), at: c.at });
        applyRef.current(c.remote.plan, c.remote.meerwaarde);
      } else {
        keepSafety('De cloudversie, vervangen door de versie van dit toestel', c.remote);
        st.current = { ...cur, etag: c.etag };
        await push(c.etag ?? null);
      }
      blocked.current = false;
      setConflict(undefined);
      setStatus('ok');
    } catch (e) {
      if (e instanceof Conflict) {
        // De cloud veranderde nog eens terwijl je koos: opnieuw vergelijken.
        blocked.current = false;
        setConflict(undefined);
        await run();
      } else fail(e);
    }
  };
  const downloadSafety = () => {
    try {
      const raw = localStorage.getItem(SAFETY);
      if (!raw) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
      a.download = 'later-reservekopie.json';
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      /* niets */
    }
  };

  return {
    status: stored ? status : 'off',
    code: stored?.code,
    at: stored?.at,
    error,
    restored,
    conflict: conflict ? { at: conflict.at, remote: conflict.remote } : undefined,
    hasSafety,
    enable,
    join,
    disable,
    resolve,
    syncNow: () => run('check'),
    downloadSafety,
    dismissRestored: () => setRestored(false),
  };
}
