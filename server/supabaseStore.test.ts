import { describe, it, expect } from 'vitest';
// @ts-expect-error gewone JS-modules zonder types
import { supabaseStore } from './supabaseStore.js';
// @ts-expect-error gewone JS-modules zonder types
import { makeSyncHandler } from './syncHandler.js';

/** Nagebootste Data API van Supabase (PostgREST): net genoeg om de vier soorten verzoeken van de opslag te beantwoorden. */
function fakeSupabase(opts: { key?: string; down?: boolean } = {}) {
  const rows = new Map<string, { id: string; body: string; etag: string }>();
  const log: { method: string; url: string; headers: Record<string, string> }[] = [];
  const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers });
  const fetchImpl = async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    const method = init.method || 'GET';
    const h = init.headers || {};
    log.push({ method, url, headers: h });
    if (opts.down) return json(503, { message: 'project paused' });
    if (opts.key && h.apikey !== opts.key) return json(401, { message: 'Invalid API key' });
    const u = new URL(url);
    if (u.pathname !== '/rest/v1/sync_files') return json(404, { code: 'PGRST205', message: 'Could not find the table' });
    const eq = (name: string) => (u.searchParams.get(name) || '').replace(/^eq\./, '') || undefined;
    const id = eq('id');
    const etag = eq('etag');
    if (method === 'GET') {
      if (h.Prefer === 'count=exact') return json(200, [...rows.values()].slice(0, 1).map((r) => ({ id: r.id })), { 'content-range': rows.size ? `0-0/${rows.size}` : '*/0' });
      const r = id ? rows.get(id) : undefined;
      return json(200, r ? [{ body: r.body, etag: r.etag }] : []);
    }
    if (method === 'POST') {
      const b = JSON.parse(init.body || '{}');
      if (rows.has(b.id)) return json(409, { code: '23505', message: 'duplicate key value violates unique constraint' });
      rows.set(b.id, { id: b.id, body: b.body, etag: b.etag });
      return json(201, null);
    }
    if (method === 'PATCH') {
      const r = id ? rows.get(id) : undefined;
      if (!r || r.etag !== etag) return json(200, []);
      const b = JSON.parse(init.body || '{}');
      rows.set(r.id, { ...r, body: b.body, etag: b.etag });
      return json(200, [{ id: r.id }]);
    }
    if (method === 'DELETE') {
      if (id) rows.delete(id);
      return json(204, null);
    }
    return json(405, { message: 'method' });
  };
  return { rows, log, fetchImpl };
}

const ID = 'a'.repeat(64);
const call = async (handler: (req: unknown, res: unknown) => Promise<unknown>, req: Record<string, unknown>) => {
  let status = 0;
  let body: Record<string, unknown> = {};
  const res = { setHeader() {}, status(c: number) { status = c; return this; }, json(b: Record<string, unknown>) { body = b; return this; } };
  await handler({ query: {}, headers: {}, ...req }, res);
  return { status, body };
};

describe('opslag in Supabase', () => {
  it('aanmaken, lezen, bijwerken, weigeren bij een oude versie, tellen en verwijderen', async () => {
    const f = fakeSupabase();
    const s = supabaseStore({ url: 'https://x.supabase.co/', key: 'sb_secret_test', fetchImpl: f.fetchImpl });
    expect(await s.read(ID)).toBeNull();
    expect(await s.count()).toBe(0);
    const a = await s.write(ID, 'een', null);
    expect(a.etag).toMatch(/^[0-9a-f]{32}$/);
    expect((await s.write(ID, 'dubbel', null)).conflict).toBe(true);
    expect(await s.read(ID)).toEqual({ text: 'een', etag: a.etag });
    const b = await s.write(ID, 'twee', a.etag);
    expect(b.conflict).toBeUndefined();
    expect((await s.write(ID, 'drie', a.etag)).conflict).toBe(true);
    expect((await s.read(ID))?.text).toBe('twee');
    expect(await s.count()).toBe(1);
    await s.remove(ID);
    expect(await s.read(ID)).toBeNull();
    expect(f.log.every((x) => x.url.startsWith('https://x.supabase.co/rest/v1/sync_files'))).toBe(true);
  });

  it('stuurt een nieuwe sleutel enkel in de apikey-kop en een oude ook in Authorization', async () => {
    const f = fakeSupabase();
    await supabaseStore({ url: 'https://x.supabase.co', key: 'sb_secret_test', fetchImpl: f.fetchImpl }).read(ID);
    expect(f.log[0].headers.apikey).toBe('sb_secret_test');
    expect(f.log[0].headers.Authorization).toBeUndefined();
    await supabaseStore({ url: 'https://x.supabase.co', key: 'eyJoud', fetchImpl: f.fetchImpl }).read(ID);
    expect(f.log[1].headers.Authorization).toBe('Bearer eyJoud');
  });

  it('werkt achter het eindpunt net als de andere opslag', async () => {
    const f = fakeSupabase();
    const h = makeSyncHandler(supabaseStore({ url: 'https://x.supabase.co', key: 'sb_secret_test', fetchImpl: f.fetchImpl }));
    expect((await call(h, { method: 'GET', query: { ping: '1' } })).body).toMatchObject({ ok: true, configured: true, store: 'supabase' });
    expect((await call(h, { method: 'GET', query: { id: ID } })).body).toMatchObject({ ok: true, found: false });
    const made = await call(h, { method: 'PUT', body: { id: ID, body: 'geheim', at: '2026-12-24T22:00:00Z', ifMatch: null } });
    expect(made.status).toBe(200);
    const got = await call(h, { method: 'GET', query: { id: ID } });
    expect(got.body).toMatchObject({ found: true, body: 'geheim', etag: made.body.etag });
    const upd = await call(h, { method: 'PUT', body: { id: ID, body: 'nieuw', at: '2026-12-24T22:01:00Z', ifMatch: made.body.etag } });
    expect(upd.status).toBe(200);
    expect((await call(h, { method: 'PUT', body: { id: ID, body: 'te laat', at: 'x', ifMatch: made.body.etag } })).status).toBe(409);
    expect((await call(h, { method: 'PUT', body: { id: ID, body: 'dubbel', at: 'x', ifMatch: null } })).status).toBe(409);
    expect((await call(h, { method: 'DELETE', query: { id: ID } })).body).toMatchObject({ ok: true });
    expect(f.rows.size).toBe(0);
  });

  it('de proef (ping=3) slaagt en ruimt zichzelf op; ping=2 meldt een onbereikbare opslag zonder te crashen', async () => {
    const f = fakeSupabase();
    const h = makeSyncHandler(supabaseStore({ url: 'https://x.supabase.co', key: 'sb_secret_test', fetchImpl: f.fetchImpl }));
    const t = await call(h, { method: 'GET', query: { ping: '3' } });
    expect(t.body.ok).toBe(true);
    expect((t.body.steps as { ok: boolean }[]).length).toBe(8);
    expect(f.rows.size).toBe(0);
    expect((await call(h, { method: 'GET', query: { ping: '2' } })).body).toMatchObject({ ok: true, reachable: true });

    const down = makeSyncHandler(supabaseStore({ url: 'https://x.supabase.co', key: 'sb_secret_test', fetchImpl: fakeSupabase({ down: true }).fetchImpl }));
    const d = await call(down, { method: 'GET', query: { ping: '2' } });
    expect(d.status).toBe(200);
    expect(d.body).toMatchObject({ ok: false, reachable: false });
    expect(String(d.body.reason)).toContain('503');
    const wrongKey = makeSyncHandler(supabaseStore({ url: 'https://x.supabase.co', key: 'sb_secret_fout', fetchImpl: fakeSupabase({ key: 'sb_secret_juist' }).fetchImpl }));
    expect(String((await call(wrongKey, { method: 'GET', query: { ping: '2' } })).body.reason)).toContain('401');
  });
});
