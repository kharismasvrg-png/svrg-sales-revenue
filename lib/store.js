// Penyimpanan JSON privat di Vercel Blob (butuh env BLOB_READ_WRITE_TOKEN dari Blob store "Private").
const { env } = require('./auth');

const API = 'https://vercel.com/api/blob';
const token = () => env('BLOB_READ_WRITE_TOKEN');
const storeId = (t) => t.split('_')[3] || '';
const ready = () => !!token();

async function readJson(path) {
  const t = token();
  if (!t) return null;
  const res = await fetch(`https://${storeId(t)}.private.blob.vercel-storage.com/${path}?cache=0&t=${Date.now()}`, {
    headers: { authorization: `Bearer ${t}` },
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Blob read ${path} ${res.status}`);
  return res.json();
}

async function writeJson(path, data) {
  const t = token();
  if (!t) throw new Error('STORE');
  const res = await fetch(`${API}/?pathname=${encodeURIComponent(path)}`, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${t}`,
      'x-api-version': '13',
      'x-vercel-blob-store-id': storeId(t),
      'x-vercel-blob-access': 'private',
      'x-content-type': 'application/json',
      'x-add-random-suffix': '0',
      'x-allow-overwrite': '1',
      'x-cache-control-max-age': '60',
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`Blob write ${path} ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

module.exports = { ready, readJson, writeJson };
