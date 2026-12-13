'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const handler = require('../api/index.js');
const { getMeta, classificationBlock, contentThemes, manifest } = handler;

function fakeFetch(routes) {
  return async (url) => {
    const key = Object.keys(routes).find(k => String(url).includes(k));
    if (!key) return { ok: false, status: 404, json: async () => ({}) };
    const value = routes[key];
    if (value instanceof Error) throw value;
    return { ok: true, status: 200, json: async () => value };
  };
}

const movieRoutes = {
  '/find/tt0000001': { movie_results: [{ id: 10 }] },
  '/movie/10': {
    title: 'Filme Teste', overview: 'Sinopse do filme.', runtime: 110,
    release_date: '2024-05-01', poster_path: '/p.jpg', backdrop_path: '/b.jpg',
    genres: [{ name: 'Drama' }],
    release_dates: { results: [
      { iso_3166_1: 'BR', release_dates: [{ certification: '' }, { certification: '16' }] },
      { iso_3166_1: 'US', release_dates: [{ certification: 'R' }] },
      { iso_3166_1: 'PT', release_dates: [{ certification: 'M/16' }] },
      { iso_3166_1: 'XX', release_dates: [{ certification: 'Z' }] }
    ] },
    keywords: { keywords: [{ name: 'violence' }, { name: 'drug use' }, { name: 'based on novel' }, { name: 'violence' }] }
  },
  'cinemeta': { meta: { id: 'tt0000001', type: 'movie', name: 'Filme Teste', description: 'Old' } }
};

test('filme mostra faixa, explicação detalhada, temas traduzidos e link do guia de cenas', async () => {
  const meta = await getMeta('movie', 'tt0000001', 'chave', fakeFetch(movieRoutes));
  assert.match(meta.description, /Classificação indicativa \(Brasil\): 16 anos/);
  assert.match(meta.description, /Não recomendado para menores de 16 anos/);
  assert.match(meta.description, /O que essa faixa pode conter:.*tortura/);
  assert.match(meta.description, /Classificação em outros países: EUA R · Portugal M\/16\./);
  assert.doesNotMatch(meta.description, /XX|Brasil 16/);
  assert.match(meta.description, /Temas de conteúdo.*violência, uso de drogas/);
  assert.doesNotMatch(meta.description, /based on novel/);
  assert.match(meta.description, /https:\/\/www\.imdb\.com\/title\/tt0000001\/parentalguide/);
  assert.match(meta.description, /Sinopse do filme\./);
  // Sem descritores oficiais na fonte, não inventa motivo oficial.
  assert.doesNotMatch(meta.description, /Motivo oficial/);
});

test('série preserva episódios do Cinemeta e mostra descritores oficiais quando a fonte fornece', async () => {
  const routes = {
    '/find/tt0000002': { tv_results: [{ id: 20 }] },
    '/tv/20': {
      name: 'Série Teste', overview: 'Sinopse da série.', first_air_date: '2023-01-01',
      genres: [{ name: 'Crime' }],
      content_ratings: { results: [{ iso_3166_1: 'BR', rating: '18', descriptors: ['violência extrema', 'conteúdo sexual'] }] },
      keywords: { results: [{ name: 'nudity' }, { name: 'profanity' }] }
    },
    'cinemeta': { meta: { id: 'tt0000002', type: 'series', name: 'Série Teste', videos: [{ id: 'tt0000002:1:1' }] } }
  };
  const meta = await getMeta('series', 'tt0000002', 'chave', fakeFetch(routes));
  assert.equal(meta.videos.length, 1);
  assert.match(meta.description, /18 anos/);
  assert.match(meta.description, /Motivo oficial \(descritores\): violência extrema, conteúdo sexual/);
  assert.match(meta.description, /nudez, palavrões/);
});

test('série sem episódios retorna erro em vez de metadados incompletos', async () => {
  const routes = {
    '/find/tt0000003': { tv_results: [{ id: 30 }] },
    '/tv/30': { name: 'Série X', content_ratings: { results: [] }, keywords: { results: [] } },
    'cinemeta': { meta: { id: 'tt0000003', type: 'series', name: 'Série X' } }
  };
  await assert.rejects(() => getMeta('series', 'tt0000003', 'chave', fakeFetch(routes)), /Episódios indisponíveis/);
});

test('filme sem classificação informa ausência sem inventar faixa', async () => {
  const routes = {
    '/find/tt0000004': { movie_results: [{ id: 40 }] },
    '/movie/40': { title: 'Sem Faixa', overview: 'Sinopse.', release_dates: { results: [] }, keywords: { keywords: [] } },
    'cinemeta': { meta: { id: 'tt0000004', type: 'movie', name: 'Sem Faixa' } }
  };
  const meta = await getMeta('movie', 'tt0000004', 'chave', fakeFetch(routes));
  assert.match(meta.description, /não informada no TMDB/);
  assert.doesNotMatch(meta.description, /O que essa faixa pode conter/);
});

test('obra inexistente retorna null', async () => {
  const meta = await getMeta('movie', 'tt9999999', 'chave', fakeFetch({ '/find/tt9999999': { movie_results: [] } }));
  assert.equal(meta, null);
});

test('bloco de classificação cobre Livre e faixa 12', () => {
  assert.match(classificationBlock('L', [], [], 'tt1'), /Livre — Livre para todos os públicos/);
  assert.match(classificationBlock('12', [], ['violência'], 'tt1'), /12 anos.*agressão física/s);
});

test('temas de conteúdo traduzem, filtram e deduplicam', () => {
  const themes = contentThemes({ keywords: { keywords: [{ name: 'Gore' }, { name: 'gore' }, { name: 'sequel' }, { name: 'suicide' }] } });
  assert.deepEqual(themes, ['gore (sangue e mutilação)', 'suicídio']);
});

test('manifesto, rotas e erro de configuração via HTTP', async () => {
  delete process.env.TMDB_API_KEY;
  const server = http.createServer(handler);
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const man = await (await fetch(`${base}/manifest.json`)).json();
    assert.equal(man.id, manifest.id);
    assert.equal(man.version, '4.1.0');
    const missing = await fetch(`${base}/meta/movie/tt0000001.json`);
    assert.equal(missing.status, 503);
    const notFound = await fetch(`${base}/qualquer`);
    assert.equal(notFound.status, 404);
    const options = await fetch(`${base}/manifest.json`, { method: 'OPTIONS' });
    assert.equal(options.status, 204);
    assert.equal(await options.text(), '');
  } finally {
    server.close();
  }
});
