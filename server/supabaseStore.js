// Opslag van de versleutelde bestanden in een Supabase-tabel, via de Data API (PostgREST).
// Supabase rekent op het gratis plan geen verzoeken aan; de tabel staat in supabase/sync_files.sql.
// De sleutel is een geheime sleutel (sb_secret_...) en leeft enkel op de server, als omgevingsvariabele.
import { randomUUID } from 'node:crypto';

export function supabaseStore({ url, key, table = 'sync_files', fetchImpl = fetch }) {
  const base = `${String(url || '').replace(/\/+$/, '')}/rest/v1/${table}`;
  // Nieuwe sleutels (sb_...) horen enkel in de apikey-kop; de oudere service_role-sleutel ook in Authorization.
  const auth = String(key || '').startsWith('sb_') ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
  const headers = (extra) => ({ ...auth, 'Content-Type': 'application/json', ...extra });
  const fail = async (r, what) => {
    let d = '';
    try {
      const j = await r.json();
      d = [j?.code, j?.message].filter(Boolean).join(' ');
    } catch {
      /* geen JSON */
    }
    throw new Error(`Supabase, ${what}: HTTP ${r.status}${d ? ` (${d.slice(0, 160)})` : ''}`);
  };
  const store = {
    kind: 'supabase',
    configured: () => !!(url && key),
    read: async (id) => {
      const r = await fetchImpl(`${base}?id=eq.${id}&select=body,etag`, { headers: headers() });
      if (!r.ok) await fail(r, 'lezen');
      const rows = await r.json();
      return rows[0] ? { text: rows[0].body, etag: rows[0].etag } : null;
    },
    write: async (id, text, ifMatch) => {
      const etag = randomUUID().replace(/-/g, '');
      if (!ifMatch) {
        const r = await fetchImpl(base, { method: 'POST', headers: headers({ Prefer: 'return=minimal' }), body: JSON.stringify({ id, body: text, etag }) });
        if (r.status === 409) return { conflict: true }; // het id bestaat al
        if (!r.ok) await fail(r, 'aanmaken');
        return { etag };
      }
      // Enkel bijwerken als de rij nog de etag heeft waarop de beller verder werkte: de database doet die controle zelf.
      const r = await fetchImpl(`${base}?id=eq.${id}&etag=eq.${encodeURIComponent(ifMatch)}&select=id`, {
        method: 'PATCH',
        headers: headers({ Prefer: 'return=representation' }),
        body: JSON.stringify({ body: text, etag, updated_at: new Date().toISOString() }),
      });
      if (!r.ok) await fail(r, 'bijwerken');
      const rows = await r.json();
      return rows.length ? { etag } : { conflict: true };
    },
    count: async () => {
      const r = await fetchImpl(`${base}?select=id&limit=1`, { headers: headers({ Prefer: 'count=exact' }) });
      if (!r.ok) await fail(r, 'tellen');
      const m = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
      return m ? Number(m[1]) : 0;
    },
    remove: async (id) => {
      const r = await fetchImpl(`${base}?id=eq.${id}`, { method: 'DELETE', headers: headers({ Prefer: 'return=minimal' }) });
      if (!r.ok) await fail(r, 'verwijderen');
    },
    /** Loopt alles één keer door met een proefbestand: aanmaken, lezen, bijwerken, weigeren bij een oude etag, verwijderen. */
    selfTest: async () => {
      const id = '0'.repeat(64);
      const steps = [];
      const step = async (name, fn) => {
        try {
          const ok = await fn();
          steps.push({ step: name, ok: ok !== false });
        } catch (e) {
          steps.push({ step: name, ok: false, reason: String(e?.message || e).slice(0, 220) });
        }
      };
      let etag;
      await step('tellen', () => store.count().then(() => true));
      await step('opruimen', () => store.remove(id));
      await step('aanmaken', async () => {
        const w = await store.write(id, 'proef 1', null);
        etag = w.etag;
        return !w.conflict;
      });
      await step('niet dubbel aanmaken', async () => (await store.write(id, 'proef x', null)).conflict === true);
      await step('lezen', async () => {
        const c = await store.read(id);
        return c?.text === 'proef 1' && c.etag === etag;
      });
      await step('bijwerken', async () => {
        const w = await store.write(id, 'proef 2', etag);
        const ok = !w.conflict && (await store.read(id))?.text === 'proef 2';
        return ok;
      });
      await step('weigeren bij een oude versie', async () => (await store.write(id, 'proef 3', etag)).conflict === true);
      await step('verwijderen', async () => {
        await store.remove(id);
        return (await store.read(id)) === null;
      });
      return steps;
    },
  };
  return store;
}
