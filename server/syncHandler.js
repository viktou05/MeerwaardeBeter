// Versleutelde synchronisatie en accounts van Later (en van Sidequest, dat dit eindpunt meegebruikt).
// De server bewaart bestanden met versleutelde inhoud onder een id van 64 hex-tekens. Hij kent geen e-mailadres,
// wachtwoord of code: de browser leidt daaruit een sleutel (om te versleutelen) en een id (de bestandsnaam) af,
// en stuurt enkel het id. Wie het id kent, mag het bestand lezen, vervangen en verwijderen.
// Per account zijn er drie bestanden: de gegevens, het wachtwoordbestand en het bestand bij de herstelcode.
//   GET  /api/sync?ping=1          -> { ok, configured, store }   (ping=2: ook of de opslag bereikbaar is; ping=3: volledige proef)
//   GET  /api/sync?id=<64 hex>     -> { ok, found, etag, at, body }
//   PUT  /api/sync  { id, body, at, ifMatch }   ifMatch = etag van de versie waarop je verder werkte, of null om aan te maken
//        -> { ok, etag } | 409 { error: 'conflict' } als er ondertussen een andere versie staat
//   DELETE /api/sync?id=<64 hex>   -> { ok }

const ID_RE = /^[0-9a-f]{64}$/;
const MAX_BODY = 1_000_000; // tekens base64; ruim boven wat één gebruiker ooit bewaart
// Rem op wie het eindpunt bestookt (bv. om wachtwoorden te raden): per adres zoveel verzoeken per minuut.
// De teller leeft in het geheugen van één serverinstantie; dat is geen waterdichte grens, wel een drempel.
const MAX_PER_MINUTE = 240;
const hits = new Map();
function tooMany(req) {
  const ip = String(req.headers?.['x-real-ip'] || req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  if (!ip) return false;
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.t > 60_000) {
    if (hits.size > 5000) hits.clear();
    hits.set(ip, { t: now, n: 1 });
    return false;
  }
  return ++h.n > MAX_PER_MINUTE;
}
const MAX_FILES = 900; // drie bestanden per account: ruimte voor 300 accounts
// Etags vergelijken zonder aanhalingstekens of W/-voorvoegsel, zodat de schrijfwijze geen valse conflicten geeft.
const bare = (e) => String(e || '').replace(/^W\//, '').replace(/"/g, '');

export function makeSyncHandler(store, opts = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (tooMany(req)) return res.status(429).json({ ok: false, error: 'slow_down' });
      if (!store.configured()) return res.status(req.query?.ping ? 200 : 501).json({ ok: false, configured: false, error: 'not_configured' });
      if (req.method === 'GET') {
        if (req.query?.ping) {
          const kind = store.kind || 'memory';
          // ping=2: kan de opslag echt gelezen worden? ping=3: volledige proef met een proefbestand (enkel waar de opslag dat aanbiedt).
          if (String(req.query.ping) === '2') {
            try {
              await store.read('0'.repeat(64));
              return res.status(200).json({ ok: true, configured: true, store: kind, reachable: true });
            } catch (e) {
              return res.status(200).json({ ok: false, configured: true, store: kind, reachable: false, reason: String(e?.message || e).slice(0, 220) });
            }
          }
          if (String(req.query.ping) === '3' && store.selfTest) {
            const steps = await store.selfTest();
            return res.status(200).json({ ok: steps.every((x) => x.ok), configured: true, store: kind, steps });
          }
          return res.status(200).json({ ok: true, configured: true, store: kind, ...(opts.pingInfo ? opts.pingInfo() : {}) });
        }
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
      if (req.method === 'DELETE') {
        const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
        const id = String(req.query?.id || b.id || '');
        if (!ID_RE.test(id)) return res.status(400).json({ ok: false, error: 'bad_id' });
        await store.remove(id);
        return res.status(200).json({ ok: true });
      }
      res.setHeader('Allow', 'GET, PUT, POST, DELETE');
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
    remove: async (id) => {
      files.delete(id);
    },
  };
}
