// Testes da Pages Function de cache (cloudflare-pages/functions/_lib/cache.js)
// com mocks da Cache API e da origem (Render). Rodam em `node --test`.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../cloudflare-pages/functions/_lib/cache.js';

const BASE = 'https://classificacao-indicativa.pages.dev';
let store, originCalls, originHeadersSeen, originResponder, pending;

function ctx() {
  return { waitUntil(p) { pending.push(Promise.resolve(p)); } };
}
async function settle() { await Promise.all(pending.splice(0)); }
function req(path) { return new Request(BASE + path); }

beforeEach(() => {
  store = new Map(); originCalls = []; originHeadersSeen = []; pending = [];
  globalThis.caches = {
    default: {
      async match(key) {
        const hit = store.get(key.url);
        return hit ? hit.clone() : undefined;
      },
      async put(key, res) { store.set(key.url, res.clone()); },
    },
  };
  originResponder = () => new Response(
    JSON.stringify({ metas: [{ id: 'tt1', poster: 'https://classificacao-stremio.onrender.com/poster/12/x.jpg' }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } });
  globalThis.fetch = async (url, init) => { originCalls.push(String(url)); originHeadersSeen.push(init?.headers || {}); return originResponder(String(url)); };
});

test('MISS na primeira, HIT na segunda, pôster reescrito pro pages.dev', async () => {
  const r1 = await handle(req('/catalog/movie/x.json'), ctx()); await settle();
  assert.equal(r1.headers.get('X-Cache'), 'MISS');
  const body = await r1.text();
  assert.ok(body.includes(BASE + '/poster/12/x.jpg'), body);
  assert.ok(!body.includes('onrender.com'));
  const r2 = await handle(req('/catalog/movie/x.json'), ctx()); await settle();
  assert.equal(r2.headers.get('X-Cache'), 'HIT');
  assert.equal(originCalls.length, 1);
});

test('manifest nunca serve cache (sempre origem); stats passa direto sem cache', async () => {
  originResponder = (url) => new Response(JSON.stringify({ ok: url }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  await handle(req('/manifest.json'), ctx()); await settle();
  const r = await handle(req('/manifest.json'), ctx()); await settle();
  assert.equal(r.headers.get('X-Cache'), 'MISS');
  assert.equal(r.headers.get('Cache-Control'), 'public, max-age=0, must-revalidate');
  assert.equal(originCalls.filter(u => u.includes('manifest')).length, 2);
  const s1 = await handle(req('/stats.json'), ctx()); await settle();
  const s2 = await handle(req('/stats.json'), ctx()); await settle();
  assert.equal(s1.headers.get('Cache-Control'), 'no-store');
  assert.equal(originCalls.filter(u => u.includes('stats')).length, 2);
});

test('catálogo vazio e erro não cacheiam', async () => {
  originResponder = () => new Response(JSON.stringify({ metas: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const r1 = await handle(req('/catalog/movie/vazio.json'), ctx()); await settle();
  assert.equal(r1.headers.get('X-Cache'), 'BYPASS');
  originResponder = () => new Response('erro', { status: 502 });
  const r2 = await handle(req('/catalog/movie/erro.json'), ctx()); await settle();
  assert.equal(r2.status, 502);
  assert.equal(store.size, 0);
});

test('vencido serve STALE e revalida em segundo plano', async () => {
  await handle(req('/catalog/movie/x.json'), ctx()); await settle();
  const key = BASE + '/catalog/movie/x.json';
  const old = store.get(key);
  const aged = new Response(await old.text(), old);
  aged.headers.set('X-Worker-Cached-At', String(Date.now() - 13 * 3600 * 1000)); // >12h fresco, <7d velho
  store.set(key, aged);
  const r = await handle(req('/catalog/movie/x.json'), ctx());
  assert.equal(r.headers.get('X-Cache'), 'STALE');
  await settle();
  assert.equal(originCalls.length, 2);
  const r2 = await handle(req('/catalog/movie/x.json'), ctx()); await settle();
  assert.equal(r2.headers.get('X-Cache'), 'HIT');
});

test('origem fora com cópia guardada serve STALE-ERROR; sem cópia, 502', async () => {
  await handle(req('/catalog/movie/x.json'), ctx()); await settle();
  const key = BASE + '/catalog/movie/x.json';
  const old = store.get(key);
  const aged = new Response(await old.text(), old);
  aged.headers.set('X-Worker-Cached-At', String(Date.now() - 8 * 86400 * 1000)); // além do velho
  store.set(key, aged);
  globalThis.fetch = async () => { throw new Error('down'); };
  const r = await handle(req('/catalog/movie/x.json'), ctx()); await settle();
  assert.equal(r.headers.get('X-Cache'), 'STALE-ERROR');
  const r2 = await handle(req('/catalog/movie/sem-copia.json'), ctx()); await settle();
  assert.equal(r2.status, 502);
});

test('OPTIONS responde CORS sem ir à origem', async () => {
  const r = await handle(new Request(BASE + '/manifest.json', { method: 'OPTIONS' }), ctx());
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(originCalls.length, 0);
});

test('repassa o IP de quem acessou pra origem (X-Client-IP), sem ele a contagem de únicos erra', async () => {
  originResponder = () => new Response(JSON.stringify({ ok: true }),
    { status: 200, headers: { 'Content-Type': 'application/json' } });
  const r = new Request(BASE + '/manifest.json', { headers: { 'CF-Connecting-IP': '203.0.113.99' } });
  await handle(r, ctx()); await settle();
  assert.equal(originHeadersSeen.at(-1)['X-Client-IP'], '203.0.113.99');
  // Sem CF-Connecting-IP (ex.: teste local), não inventa header.
  await handle(req('/manifest.json'), ctx()); await settle();
  assert.equal(originHeadersSeen.at(-1)['X-Client-IP'], undefined);
});

test('origem 503 (reiniciando) com cópia do manifest serve STALE-ERROR, não vaza 503', async () => {
  originResponder = () => new Response(JSON.stringify({ version: 'x', catalogs: [] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } });
  await handle(req('/manifest.json'), ctx()); await settle();
  originResponder = () => new Response('Service Unavailable', { status: 503 });
  const r = await handle(req('/manifest.json'), ctx()); await settle();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('X-Cache'), 'STALE-ERROR');
  assert.equal((await r.json()).version, 'x');
});

test('origem 503 sem cópia: tenta de novo e serve quando ela volta', async () => {
  let calls = 0;
  originResponder = () => (++calls === 1
    ? new Response('Service Unavailable', { status: 503 })
    : new Response(JSON.stringify({ meta: { id: 'colecao3:x', videos: [1] } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }));
  const r = await handle(req('/meta/series/colecao3%3Ax.json'), ctx()); await settle();
  assert.equal(r.status, 200);
  assert.equal(calls, 2);
});

test('abertura de título avisa a origem pro Top da Semana, pública separada', async () => {
  await handle(req('/meta/movie/tt0133093.json'), ctx()); await settle();
  assert.ok(originCalls.some(u => u.includes('/open/movie/tt0133093')), originCalls.join(','));
  await handle(req('/publico/meta/series/tt0903747.json'), ctx()); await settle();
  assert.ok(originCalls.some(u => u.includes('/open/series/tt0903747?public=1')), originCalls.join(','));
});


test('clique por fileira: só interação deliberada pinga, home não', async () => {
  await handle(req('/catalog/series/classificacao-tv-globinho-p100.json'), ctx()); await settle();
  assert.ok(!originCalls.some(u => u.includes('/row/')), originCalls.join(','));
  await handle(req('/publico/catalog/series/classificacao-tv-globinho-p100/skip=100.json'), ctx()); await settle();
  assert.ok(originCalls.some(u => u.includes('/row/series/classificacao-tv-globinho-p100?kind=skip&public=1')), originCalls.join(','));
  await handle(req('/catalog/movie/classificacao-busca/search=matrix.json'), ctx()); await settle();
  assert.ok(originCalls.some(u => u.includes('/row/movie/classificacao-busca?kind=search')), originCalls.join(','));
  await handle(req('/meta/series/genero3%3Aslasher.json'), ctx()); await settle();
  assert.ok(originCalls.some(u => u.includes('/row/series/classificacao-generos-v4?kind=coletanea')), originCalls.join(','));
  await handle(req('/publico/meta/series/colecao3%3Atop-semana.json'), ctx()); await settle();
  assert.ok(originCalls.some(u => u.includes('/row/series/classificacao-colecoes-v3?kind=coletanea&public=1')), originCalls.join(','));
});
