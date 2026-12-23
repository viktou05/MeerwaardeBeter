// Synchronisatie-eindpunt: bewaart de versleutelde gegevens in een privé Vercel Blob-store.
// Werkt zodra er in Vercel een Blob-store aan dit project gekoppeld is (Storage > Create > Blob, toegang "Private").
// Vercel Blob pauzeert niet bij inactiviteit en is gratis binnen de limieten van het Hobby-plan.
import { get, put, list, del, BlobPreconditionFailedError } from '@vercel/blob';
import { makeSyncHandler } from '../server/syncHandler.js';

const path = (id) => `sync/${id}.json`;

const blobStore = {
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

export default makeSyncHandler(blobStore);

