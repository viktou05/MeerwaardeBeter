import { describe, it, expect } from 'vitest';
// @ts-expect-error gewone JavaScript-module zonder types
import { makeSyncHandler, memoryStore } from './syncHandler.js';

function call(handler: any, req: any) {
  return new Promise<{ status: number; body: any }>((resolve) => {
    const res: any = { code: 200, setHeader() {}, status(c: number) { this.code = c; return this; }, json(b: any) { resolve({ status: this.code, body: b }); } };
    handler({ query: {}, ...req }, res);
  });
}
const ID = 'a'.repeat(64);

describe('synchronisatie-eindpunt', () => {
  it('meldt dat de opslag niet gekoppeld is', async () => {
    const h = makeSyncHandler({ ...memoryStore(), configured: () => false });
    expect((await call(h, { method: 'GET', query: { ping: '1' } })).body).toMatchObject({ ok: false, configured: false });
    expect((await call(h, { method: 'GET', query: { id: ID } })).status).toBe(501);
  });
  it('aanmaken, lezen, bijwerken met de juiste etag', async () => {
    const h = makeSyncHandler(memoryStore());
    expect((await call(h, { method: 'GET', query: { id: ID } })).body).toMatchObject({ ok: true, found: false });
    const made = await call(h, { method: 'PUT', body: { id: ID, body: 'v1', at: '2026-12-22T10:00:00Z', ifMatch: null } });
    expect(made.status).toBe(200);
    const got = await call(h, { method: 'GET', query: { id: ID } });
    expect(got.body).toMatchObject({ found: true, body: 'v1', etag: made.body.etag });
    const upd = await call(h, { method: 'PUT', body: { id: ID, body: 'v2', at: 'x', ifMatch: made.body.etag } });
    expect(upd.status).toBe(200);
    expect((await call(h, { method: 'GET', query: { id: ID } })).body.body).toBe('v2');
  });
  it('weigert te overschrijven als er ondertussen een andere versie staat', async () => {
    const h = makeSyncHandler(memoryStore());
    const a = await call(h, { method: 'PUT', body: { id: ID, body: 'v1', ifMatch: null } });
    await call(h, { method: 'PUT', body: { id: ID, body: 'v2', ifMatch: a.body.etag } });
    // toestel B werkte nog verder op v1
    expect((await call(h, { method: 'PUT', body: { id: ID, body: 'v3', ifMatch: a.body.etag } })).status).toBe(409);
    // en aanmaken over een bestaand bestand kan ook niet
    expect((await call(h, { method: 'PUT', body: { id: ID, body: 'v4', ifMatch: null } })).status).toBe(409);
    expect((await call(h, { method: 'GET', query: { id: ID } })).body.body).toBe('v2');
  });
  it('aanvaardt etags met of zonder aanhalingstekens', async () => {
    const h = makeSyncHandler(memoryStore());
    const a = await call(h, { method: 'PUT', body: { id: ID, body: 'v1', ifMatch: null } });
    const stripped = String(a.body.etag).replace(/"/g, '');
    expect((await call(h, { method: 'PUT', body: { id: ID, body: 'v2', ifMatch: stripped } })).status).toBe(200);
  });
  it('weigert ongeldige id, te grote inhoud en te veel bestanden', async () => {
    const h = makeSyncHandler(memoryStore());
    expect((await call(h, { method: 'GET', query: { id: '../etc' } })).status).toBe(400);
    expect((await call(h, { method: 'PUT', body: { id: ID, body: 'x'.repeat(2_000_001), ifMatch: null } })).status).toBe(413);
    const full = makeSyncHandler({ ...memoryStore(), count: async () => 900 });
    expect((await call(full, { method: 'PUT', body: { id: ID, body: 'v', ifMatch: null } })).status).toBe(507);
  });
  it('verwijdert een bestand, en dat mag ook als het er niet meer is', async () => {
    const h = makeSyncHandler(memoryStore());
    await call(h, { method: 'PUT', body: { id: ID, body: 'v1', ifMatch: null } });
    expect((await call(h, { method: 'DELETE', query: { id: ID } })).body).toMatchObject({ ok: true });
    expect((await call(h, { method: 'GET', query: { id: ID } })).body).toMatchObject({ found: false });
    expect((await call(h, { method: 'DELETE', query: { id: ID } })).status).toBe(200);
    expect((await call(h, { method: 'DELETE', query: { id: 'x' } })).status).toBe(400);
  });
});
