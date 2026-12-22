// Versleutelde synchronisatie van Later tussen toestellen.
// De server bewaart per synchronisatiecode één bestand met versleutelde inhoud. Hij kent de code niet:
// de browser leidt er een sleutel (om te versleutelen) en een id (de bestandsnaam) uit af, en stuurt enkel het id.
//   GET  /api/sync?ping=1          -> { ok, configured }
//   GET  /api/sync?id=<64 hex>     -> { ok, found, etag, at, body }
//   PUT  /api/sync  { id, body, at, ifMatch }   ifMatch = etag van de versie waarop je verder werkte, of null om aan te maken
//        -> { ok, etag } | 409 { error: 'conflict' } als er ondertussen een andere versie staat

const ID_RE = /^[0-9a-f]{64}$/;
const MAX_BODY = 2_000_000; // tekens base64; ruim boven wat een persoonlijk plan ooit wordt
const MAX_FILES = 10; // zoveel verschillende synchronisatiecodes mogen er bestaan
// Etags vergelijken zonder aanhalingstekens of W/-voorvoegsel, zodat de schrijfwijze geen valse conflicten geeft.
const bare = (e) => String(e || '').replace(/^W\//, '').replace(/"/g, '');

export function makeSyncHandler(store) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!store.configured()) return res.status(req.query?.ping ? 200 : 501).json({ ok: false, configured: false, error: 'not_configured' });
      if (req.method === 'GET') {
        if (req.query?.ping) return res.status(200).json({ ok: true, configured: true });
        const id = String(req.query?.id || '');
        if (!ID_RE.test(id)) return res.status(400).json({ ok: false, error: 'bad_id' });
        const cur = await store.read(id);
        if (!cur) return res.status(200).json({ ok: true, found: false });
        const doc = JSON.parse(cur.text);
        return res.status(200).json({ ok: true, found: true, etag: cur.etag, at: doc.at, body: doc.body });
      }
      if (req.method === 'PUT' || req.method === 'POST') {
        const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
        const id = String(b.id || '');
        if (!ID_RE.test(id)) return res.status(400).json({ ok: false, error: 'bad_id' });
        if (typeof b.body !== 'string' || !b.body || b.body.length > MAX_BODY) return res.status(413).json({ ok: false, error: 'bad_body' });
        const at = typeof b.at === 'string' ? b.at.slice(0, 40) : new Date().toISOString();
        const text = JSON.stringify({ v: 1, at, body: b.body });
        const cur = await store.read(id);
        if (!b.ifMatch) {
          // Aanmaken: mag enkel als er nog niets staat.
          if (cur) return res.status(409).json({ ok: false, error: 'conflict' });
          if ((await store.count()) >= MAX_FILES) return res.status(507).json({ ok: false, error: 'full' });
          const w = await store.write(id, text, null);
          if (w.conflict) return res.status(409).json({ ok: false, error: 'conflict' });
          return res.status(200).json({ ok: true, etag: (await store.read(id))?.etag ?? w.etag });
        }
        if (!cur || bare(cur.etag) !== bare(b.ifMatch)) return res.status(409).json({ ok: false, error: 'conflict' });
        // Schrijven met de etag zoals de opslag hem zelf gaf: zo weigert de opslag als er net iemand anders schreef.
        const w = await store.write(id, text, cur.etag);
        if (w.conflict) return res.status(409).json({ ok: false, error: 'conflict' });
        // De etag opnieuw uitlezen: dat is exact de waarde die een volgende GET teruggeeft.
        return res.status(200).json({ ok: true, etag: (await store.read(id))?.etag ?? w.etag });
      }
      res.setHeader('Allow', 'GET, PUT, POST');
      return res.status(405).json({ ok: false, error: 'method' });
    } catch (e) {
      return res.status(500).json({ ok: false, error: 'server', detail: String(e?.message || e).slice(0, 200) });
    }
  };
}

/** Opslag in het geheugen: voor tests en om lokaal te proberen. */
export function memoryStore() {
  const files = new Map();
  let n = 0;
  return {
    files,
    configured: () => true,
    count: async () => files.size,
    read: async (id) => files.get(id) ?? null,
    write: async (id, text, ifMatch) => {
      const cur = files.get(id);
      if (ifMatch ? !cur || cur.etag !== ifMatch : !!cur) return { conflict: true };
      const etag = `"m${++n}"`;
      files.set(id, { text, etag });
      return { etag };
    },
  };
}
