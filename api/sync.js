// Synchronisatie-eindpunt: bewaart de versleutelde gegevens.
// Staan SUPABASE_URL en SUPABASE_SECRET_KEY in de omgevingsvariabelen, dan gaat alles naar de Supabase-tabel
// sync_files (zie supabase/sync_files.sql): daar worden op het gratis plan geen verzoeken aangerekend.
// Anders valt het eindpunt terug op een privé Vercel Blob-store (gratis tot 2.000 schrijfbewerkingen per maand;
// daarboven blokkeert Vercel de opslag 30 dagen).
import { get, put, list, del, BlobPreconditionFailedError } from '@vercel/blob';
import { makeSyncHandler } from '../server/syncHandler.js';
import { supabaseStore } from '../server/supabaseStore.js';

const path = (id) => `sync/${id}.json`;

const blobStore = {
  kind: 'blob',
  configured: () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID),
  count: async () => (await list({ prefix: 'sync/', limit: 1000 })).blobs.length,
  // useCache: false leest rechtstreeks uit de opslag, zodat een net bewaarde versie meteen zichtbaar is.
  read: async (id) => {
    const r = await get(path(id), { access: 'private', useCache: false });
    if (!r || r.statusCode !== 200 || !r.stream) return null;
    return { text: await new Response(r.stream).text(), etag: r.blob.etag };
  },
  // Verwijderen is gratis bij Vercel Blob en geeft geen fout als het bestand er niet (meer) is.
  remove: async (id) => {
    await del(path(id));
  },
  write: async (id, text, ifMatch) => {
    try {
      const r = await put(path(id), text, {
        access: 'private',
        contentType: 'application/json',
        addRandomSuffix: false,
        ...(ifMatch ? { ifMatch } : { allowOverwrite: false }),
      });
      return { etag: r.etag };
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError || /already exists/i.test(String(e?.message))) return { conflict: true };
      throw e;
    }
  },
};

const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
// Het adres van het Supabase-project is niet geheim (het staat ook in elke website die Supabase gebruikt); de sleutel wel.
// Staat SUPABASE_URL niet ingesteld, dan geldt het adres van het project waarin de tabel sync_files gemaakt is.
const supabaseUrl = process.env.SUPABASE_URL || 'https://ljiqrgffvclohnfuasjh.supabase.co';
const store = supabaseKey ? supabaseStore({ url: supabaseUrl, key: supabaseKey }) : blobStore;

// Bij ?ping=1 ook melden welke Supabase-instellingen er staan (enkel de namen, nooit de waarden): zo is een tikfout of een
// ontbrekende instelling meteen te zien.
const pingInfo = () => ({
  settings: Object.keys(process.env)
    .filter((k) => /supa/i.test(k))
    .sort()
    .map((k) => ({ name: k, filled: !!String(process.env[k] || '').trim() })),
});

export default makeSyncHandler(store, { pingInfo });

