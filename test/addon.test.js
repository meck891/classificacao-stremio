'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const handler = require('../api/index.js');
const { getMeta, classificationBlock, contentThemes, manifest, getCatalog, getSearch, badgeSvg, compositePoster, compositeThumbnail, collectionThumbnail, collectionVideos, pickCollection } = handler;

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
    title: 'Filme Teste', overview: 'Sinopse do filme.', runtime: 110, vote_average: 7.8, vote_count: 1234,
    'watch/providers': { results: { BR: {
      flatrate: [{ provider_name: 'Netflix' }, { provider_name: 'Disney Plus' }],
      rent: [{ provider_name: 'Apple TV' }, { provider_name: 'Netflix' }],
      buy: [{ provider_name: 'Google Play Movies' }]
    } } },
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
  // Veredito família, ficha rápida e onde assistir no Brasil (dados reais).
  assert.match(meta.description, /Veredito família: não é para crianças.*faixa 16 anos/);
  assert.match(meta.description, /Nota TMDB: 7,8\/10 \(1\.234 votos\) · ⏱️ Duração: 1h50/);
  assert.match(meta.description, /Onde assistir no Brasil \(streaming\): Netflix, Disney Plus\./);
  assert.match(meta.description, /Alugar\/comprar no Brasil: Apple TV, Google Play Movies\./);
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
    assert.equal(man.version, '4.54.0');
    // Página de 100 declarada (Nuvio TV parava em 20 na home).
    for (const c of man.catalogs) if ((c.extra || []).some(e => e.name === 'skip')) { assert.equal(c.pageSize, 100, c.id); assert.ok(c.id.endsWith('-p100'), c.id); }
    assert.equal(man.catalogs.length, 50);
    assert.ok(man.catalogs.some(c => c.id === 'classificacao-cabe-no-tempo-p100'));
    assert.ok(man.catalogs.some(c => c.id === 'classificacao-dublado-familia-12-v3-p100'));
    assert.ok(man.catalogs.some(c => c.id === 'classificacao-estreias-brasil-v3-p100'));
    assert.ok(man.catalogs.some(c => c.type === 'movie' && c.id === 'classificacao-12-v2-p100'));
    assert.ok(man.catalogs.every(c => !c.id.includes('ate-')));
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

test('catálogo por idade é faixa exata: só entra o selo da fileira', async () => {
  const routes = {
    '/discover/movie': { results: [
      { id: 10, title: 'Filme Livre', poster_path: '/a.jpg', release_date: '2024-01-01', overview: 'Sinopse.' },
      { id: 11, title: 'Filme 10', poster_path: '/b.jpg', release_date: '2024-02-01' },
      { id: 12, title: 'Filme 12', poster_path: '/c.jpg', release_date: '2024-03-01' },
      { id: 13, title: 'Sem Faixa BR', poster_path: '/d.jpg', release_date: '2024-04-01' }
    ] },
    '/movie/10': { external_ids: { imdb_id: 'tt0000010' }, release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ certification: 'L' }] }] } },
    '/movie/11': { external_ids: { imdb_id: 'tt0000011' }, release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ certification: '10' }] }] } },
    '/movie/12': { external_ids: { imdb_id: 'tt0000012' }, release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ certification: '12 ANOS' }] }] } },
    '/movie/13': { external_ids: { imdb_id: 'tt0000013' }, release_dates: { results: [] } }
  };
  // Fileira 10: Livre e 12 fora, sem faixa fora.
  const metas10 = await getCatalog('movie', 'classificacao-10-v2', 0, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.deepEqual(metas10.map(m => m.id), ['tt0000011']);
  assert.equal(metas10[0].poster, 'https://exemplo.app/poster/10/w185/b.jpg');
  assert.equal(metas10[0].releaseInfo, '2024');
  // Id antigo "até 12" responde já com faixa exata 12.
  const metas12 = await getCatalog('movie', 'classificacao-ate-12', 0, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.deepEqual(metas12.map(m => m.id), ['tt0000012']);
  assert.equal(metas12[0].poster, 'https://exemplo.app/poster/12/w185/c.jpg');
});

test('catálogo desconhecido retorna null', async () => {
  assert.equal(await getCatalog('movie', 'nao-existe', 0, 'chave', 'https://exemplo.app', fakeFetch({})), null);
});

test('selo do pôster usa cor e rótulo da faixa e compõe JPEG', async () => {
  assert.match(badgeSvg('L'), /#009444/);
  assert.doesNotMatch(badgeSvg('16'), /<text/);
  const sharp = require('sharp');
  const base = await sharp({ create: { width: 342, height: 513, channels: 3, background: { r: 40, g: 40, b: 40 } } }).jpeg().toBuffer();
  const output = await compositePoster(base, '12');
  const meta = await sharp(output).metadata();
  assert.equal(meta.format, 'jpeg');
  assert.equal(meta.width, 342);
});

test('catálogo erótico 18+ filtra por palavra-chave e selo 18', async () => {
  const routes = {
    '/search/keyword': { results: [{ id: 111, name: 'erotic' }, { id: 201, name: 'sexploitation' }, { id: 202, name: 'female nudity' }, { id: 203, name: 'sex scene' }, { id: 301, name: 'unsimulated sex' }] },
    '/discover/movie': { results: [
      { id: 50, title: 'Filme Erótico', poster_path: '/e.jpg', release_date: '2023-01-01', overview: 'Sinopse.' }
    ] },
    '/movie/50': { external_ids: { imdb_id: 'tt0000050' }, adult: true, release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ certification: '18' }] }] } }
  };
  const metas = await getCatalog('movie', 'classificacao-eroticos-18-v12', 0, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.equal(metas.length, 1);
  assert.equal(metas[0].poster, 'https://exemplo.app/poster/18/w185/e.jpg');
  // Acervo deduplicado: o mesmo título vindo de várias fontes não repete,
  // e a página seguinte não traz o título de novo.
  assert.equal(new Set(metas.map(meta => meta.id)).size, metas.length);
  const nextPage = await getCatalog('movie', 'classificacao-eroticos-18-v12', 100, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.equal(nextPage.length, 0);
});

test('busca retorna resultados com selo da classificação', async () => {
  const routes = {
    '/search/movie': { results: [
      { id: 70, title: 'Filme Buscado', poster_path: '/s.jpg', release_date: '2020-01-01', overview: 'Sinopse.' }
    ] },
    '/movie/70': { external_ids: { imdb_id: 'tt0000070' }, release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ certification: '14' }] }] } }
  };
  const metas = await getSearch('movie', 'filme buscado', 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.equal(metas.length, 1);
  assert.equal(metas[0].poster, 'https://exemplo.app/poster/14/w185/s.jpg');
});

test('catálogo dublado e séries eróticas respondem', async () => {
  const routes = {
    '/search/keyword': { results: [{ id: 111, name: 'erotic' }, { id: 201, name: 'sexploitation' }, { id: 202, name: 'female nudity' }, { id: 203, name: 'sex scene' }, { id: 301, name: 'unsimulated sex' }] },
    '/discover/movie': { results: [
      { id: 80, title: 'Filme Dublado', poster_path: '/d.jpg', release_date: '2024-01-01' }
    ] },
    '/movie/80': { external_ids: { imdb_id: 'tt0000080' }, release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ certification: '12' }] }] } },
    '/discover/tv': { results: [
      { id: 81, name: 'Série Erótica', poster_path: '/e.jpg', first_air_date: '2023-01-01', vote_count: 100 }
    ] },
    '/tv/81': { external_ids: { imdb_id: 'tt0000081' }, adult: true, content_ratings: { results: [{ iso_3166_1: 'BR', rating: '18' }] } }
  };
  const dubbed = await getCatalog('movie', 'classificacao-dublado-ptbr', 0, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.equal(dubbed[0].poster, 'https://exemplo.app/poster/12-dub/w185/d.jpg');
  const series = await getCatalog('series', 'classificacao-eroticas-18-v11', 0, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.equal(series[0].poster, 'https://exemplo.app/poster/18/w185/e.jpg');
});

test('versão pública não lista fileiras eróticas', () => {
  const pub = handler.manifestPublic;
  assert.equal(pub.id, 'community.classificacao.detalhada.publico');
  assert.equal(pub.catalogs.length, 40);
  assert.ok(pub.catalogs.length < manifest.catalogs.length);
  assert.ok(pub.catalogs.every(c => !c.id.includes('erotic')));
  assert.ok(pub.catalogs.every(c => c.id !== 'classificacao-pornochanchadas-erotic-18-v14'));
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-pornochanchadas-erotic-18-v14-p100'));
  assert.ok(pub.catalogs.every(c => c.id !== 'classificacao-comedia-erotica-internacional-erotic-18-v19'));
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-comedia-erotica-internacional-erotic-18-v19-p100'));
  assert.ok(pub.catalogs.every(c => c.id !== 'classificacao-thriller-erotico-erotic-18-v10'));
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-thriller-erotico-erotic-18-v10-p100'));
  assert.ok(pub.catalogs.every(c => c.id !== 'classificacao-vampiros-eroticos-erotic-18-v12'));
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-vampiros-eroticos-erotic-18-v12-p100'));
  assert.ok(pub.catalogs.every(c => c.id !== 'classificacao-cenas-explicitas-erotic-18-v17'));
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-cenas-explicitas-erotic-18-v17-p100'));
  for (const id of ['classificacao-europeu-erotic-18-v10-p100', 'classificacao-amantes-erotic-18-v10-p100', 'classificacao-polemicos-erotic-18-v10-p100']) {
    assert.ok(pub.catalogs.every(c => c.id !== id));
    assert.ok(manifest.catalogs.some(c => c.id === id));
  }
});

test('pornochanchadas: clássico curado e discover brasileiro com selo 18, sem duplicar', async () => {
  const routes = {
    '/search/keyword': { results: [{ id: 111, name: 'erotic' }, { id: 201, name: 'sexploitation' }, { id: 202, name: 'female nudity' }, { id: 203, name: 'sex scene' }, { id: 301, name: 'unsimulated sex' }] },
    '/search/movie': { results: [
      { id: 91, title: 'A Viúva Virgem', poster_path: '/p.jpg', release_date: '1972-01-01', original_language: 'pt' },
      { id: 93, title: 'Homônimo Estrangeiro', poster_path: '/x.jpg', release_date: '1972-01-01', original_language: 'en' }
    ] },
    '/discover/movie': { results: [
      { id: 92, title: 'Comédia Erótica Obscura', poster_path: '/o.jpg', release_date: '1978-01-01', original_language: 'pt' }
    ] },
    '/movie/91': { external_ids: { imdb_id: 'tt0000091' }, original_language: 'pt', release_dates: { results: [] } },
    '/movie/92': { external_ids: { imdb_id: 'tt0000092' }, original_language: 'pt', adult: true, genres: [{ id: 35 }], release_dates: { results: [] } }
  };
  const metas = await getCatalog('movie', 'classificacao-pornochanchadas-erotic-18-v14', 0, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.deepEqual(metas.map(m => m.id).sort(), ['tt0000091', 'tt0000092']);
  assert.ok(metas.every(m => m.poster.includes('/poster/18/')));
  const nextPage = await getCatalog('movie', 'classificacao-pornochanchadas-erotic-18-v14', 100, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.equal(nextPage.length, 0);
});

test('fileiras novas respondem com selo: cabe no tempo, dublado família e estreias', async () => {
  const routes = {
    '/discover/movie': { results: [
      { id: 90, title: 'Filme Curto', poster_path: '/c.jpg', release_date: '2024-01-01' }
    ] },
    '/movie/90': { external_ids: { imdb_id: 'tt0000090' }, release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ certification: '10' }] }] } }
  };
  for (const id of ['classificacao-cabe-no-tempo', 'classificacao-dublado-familia-12-v3', 'classificacao-estreias-brasil-v3']) {
    const metas = await getCatalog('movie', id, 0, 'chave', 'https://exemplo.app', fakeFetch(routes));
    assert.equal(metas.length, 1, id);
    const expected = id === 'classificacao-dublado-familia-12-v3' ? '10-dub' : '10';
    assert.equal(metas[0].poster, `https://exemplo.app/poster/${expected}/w185/c.jpg`, id);
  }
});

test('veredito família cobre Livre, 12, 18 e faixa desconhecida', () => {
  assert.match(handler.familyVerdict('L', []), /tranquilo para ver com crianças/);
  assert.match(handler.familyVerdict('12', []), /pré-adolescentes/);
  assert.match(handler.familyVerdict('18', ['gore (sangue e mutilação)']), /somente adultos.*Atenção aos temas: gore/);
  assert.match(handler.familyVerdict('', []), /sem faixa brasileira informada/);
  assert.deepEqual(handler.watchProvidersBR({}), []);
});

test('vale a pena deriva só de nota, duração e faixa', () => {
  assert.match(handler.worthItVerdict({ vote_average: 8.1, vote_count: 900, runtime: 85 }, 'movie', 'L'),
    /Vale a pena\? Vale muito a sessão, e cabe numa sentada só em família \(pela nota 8,1\/10 no TMDB, duração de 1h25, faixa Livre\)/);
  assert.match(handler.worthItVerdict({ vote_average: 5.4, vote_count: 300, runtime: 170 }, 'movie', '18'),
    /Nota baixa.*filme longo.*só adultos/);
  assert.match(handler.worthItVerdict({ vote_average: 0, vote_count: 0 }, 'movie', '12'), /sem nota suficiente/);
  assert.match(handler.worthItVerdict({ vote_average: 7.2, vote_count: 800, number_of_seasons: 6 }, 'series', '16'),
    /Vale a sessão, mas é compromisso longo/);
});

test('sinal DUB exige streaming BR + tradução PT-BR e não marca filme brasileiro', () => {
  const base = {
    original_language: 'en',
    translations: { translations: [{ iso_639_1: 'pt', iso_3166_1: 'BR', data: { title: 'Filme', overview: 'Sinopse' } }] },
    'watch/providers': { results: { BR: { flatrate: [{ provider_name: 'Netflix' }] } } }
  };
  assert.equal(handler.dubbedSignal(base), true);
  assert.equal(handler.dubbedSignal({ ...base, original_language: 'pt' }), false);
  assert.equal(handler.dubbedSignal({ ...base, translations: { translations: [] } }), false);
  assert.equal(handler.dubbedSignal({ ...base, 'watch/providers': { results: { BR: { rent: [{}] } } } }), false);
  assert.equal(handler.dubbedSignal(null), false);
  // v4.54.0: entrada PT-BR vazia não prova versão brasileira.
  assert.equal(handler.dubbedSignal({ ...base, translations: { translations: [{ iso_639_1: 'pt', iso_3166_1: 'BR', data: {} }] } }), false);
  // Grátis/com anúncios no Brasil conta como streaming; aluguel não.
  assert.equal(handler.dubbedSignal({ ...base, 'watch/providers': { results: { BR: { ads: [{ provider_name: 'Pluto TV' }] } } } }), true);
  assert.match(handler.dubbedLine(base), /sinal forte/);
  assert.match(handler.dubbedLine({ original_language: 'pt' }), /original em português/);
  assert.match(handler.dubbedLine({ original_language: 'en' }), /sem confirmação/);
  assert.doesNotMatch(handler.dubBadgeSvg(116, 38), /<text/);
});

test('pôster com selo duplo compõe JPEG e fileira duplicada saiu do manifesto', async () => {
  const sharp = require('sharp');
  const base = await sharp({ create: { width: 342, height: 513, channels: 3, background: { r: 40, g: 40, b: 40 } } }).jpeg().toBuffer();
  for (const args of [['12', true], ['', true]]) {
    const output = await compositePoster(base, args[0], args[1]);
    const meta = await sharp(output).metadata();
    assert.equal(meta.format, 'jpeg');
    assert.equal(meta.width, 342);
  }
  assert.ok(manifest.catalogs.every(c => c.id !== 'classificacao-em-alta-brasil'));
  assert.equal(await getCatalog('movie', 'classificacao-em-alta-brasil', 0, 'chave', 'https://exemplo.app', fakeFetch({})), null);
});

test('sexploitation internacional: gate duro barra comédia leve, mantém curado e adult, sem brasileiro', async () => {
  const routes = {
    '/search/keyword': { results: [{ id: 111, name: 'erotic' }, { id: 201, name: 'sexploitation' }, { id: 202, name: 'female nudity' }, { id: 203, name: 'sex scene' }, { id: 301, name: 'unsimulated sex' }] },
    '/search/movie': { results: [
      { id: 94, title: 'Malizia', poster_path: '/m.jpg', release_date: '1973-01-01', original_language: 'it', genre_ids: [35] }
    ] },
    '/discover/movie': { results: [
      { id: 95, title: 'Sexploitation Italiana Obscura', poster_path: '/i.jpg', release_date: '1978-01-01', original_language: 'it', genre_ids: [35, 10749], adult: true },
      { id: 96, title: 'Pornochanchada Brasileira', poster_path: '/b.jpg', release_date: '1978-01-01', original_language: 'pt', genre_ids: [35], adult: true },
      { id: 97, title: 'Comédia Leve Americana', poster_path: '/f.jpg', release_date: '1999-01-01', original_language: 'en', genre_ids: [35], adult: false },
      { id: 98, title: 'Comédia Moderna Leve', poster_path: '/n.jpg', release_date: '2010-01-01', original_language: 'en', genre_ids: [35], adult: false }
    ] },
    '/movie/94': { external_ids: { imdb_id: 'tt0000094' }, original_language: 'it', release_dates: { results: [] } },
    '/movie/95': { external_ids: { imdb_id: 'tt0000095' }, original_language: 'it', adult: true, release_dates: { results: [] } },
    '/movie/97': { external_ids: { imdb_id: 'tt0000097' }, original_language: 'en', adult: false,
      keywords: { keywords: [{ id: 999, name: 'sex comedy' }] },
      release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'R' }] }] } }
  };
  const metas = await getCatalog('movie', 'classificacao-comedia-erotica-internacional-erotic-18-v19', 0, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.deepEqual(metas.map(m => m.id).sort(), ['tt0000094', 'tt0000095']);
  assert.ok(metas.every(m => m.poster.includes('/poster/18/')));
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-comedia-erotica-internacional-erotic-18-v19-p100'
    && c.name === 'Filmes · Sexploitation Internacional 18+'));
  const nextPage = await getCatalog('movie', 'classificacao-comedia-erotica-internacional-erotic-18-v19', 100, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.equal(nextPage.length, 0);
});

test('thriller erótico: gate exige suspense e sinal duro, sem comédia erótica', async () => {
  const routes = {
    '/search/keyword': { results: [{ id: 111, name: 'erotic' }, { id: 201, name: 'sexploitation' }, { id: 202, name: 'female nudity' }, { id: 203, name: 'sex scene' }, { id: 301, name: 'unsimulated sex' }] },
    '/search/movie': { results: [
      { id: 101, title: 'Basic Instinct', poster_path: '/t.jpg', release_date: '1992-01-01', original_language: 'en', genre_ids: [53, 9648] }
    ] },
    '/discover/movie': { results: [
      { id: 102, title: 'Thriller Erótico Obscuro', poster_path: '/o.jpg', release_date: '1994-01-01', original_language: 'en', genre_ids: [53], adult: true, vote_count: 500 },
      { id: 103, title: 'Comédia Erótica', poster_path: '/c.jpg', release_date: '1994-01-01', original_language: 'en', genre_ids: [35], adult: true },
      { id: 104, title: 'Suspense Sem Erotismo', poster_path: '/s.jpg', release_date: '1994-01-01', original_language: 'en', genre_ids: [53], adult: false },
      { id: 105, title: 'Suspense Moderno Sem Erotismo', poster_path: '/n.jpg', release_date: '2010-01-01', original_language: 'en', genre_ids: [53], adult: false }
    ] },
    '/movie/101': { external_ids: { imdb_id: 'tt0000101' }, original_language: 'en', genres: [{ id: 53 }, { id: 9648 }], release_dates: { results: [] } },
    '/movie/102': { external_ids: { imdb_id: 'tt0000102' }, original_language: 'en', adult: true, vote_count: 500, genres: [{ id: 53 }], keywords: { keywords: [{ id: 201, name: 'sexploitation' }, { id: 202, name: 'female nudity' }] }, release_dates: { results: [] } },
    '/movie/104': { external_ids: { imdb_id: 'tt0000104' }, original_language: 'en', adult: false, genres: [{ id: 53 }],
      keywords: { keywords: [{ id: 999, name: 'sex comedy' }] },
      release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'R' }] }] } }
  };
  const metas = await getCatalog('movie', 'classificacao-thriller-erotico-erotic-18-v10', 0, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.deepEqual(metas.map(m => m.id).sort(), ['tt0000101', 'tt0000102']);
  assert.ok(metas.every(m => m.poster.includes('/poster/18/')));
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-thriller-erotico-erotic-18-v10-p100'
    && c.name === 'Filmes · Thriller Erótico 18+'));
  const nextPage = await getCatalog('movie', 'classificacao-thriller-erotico-erotic-18-v10', 100, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.equal(nextPage.length, 0);
});

test('vampiros eróticos: gate exige vampiro e erotismo, sem vampiro comum nem terror sem vampiro', async () => {
  const routes = {
    '/search/keyword': { results: [{ id: 111, name: 'vampire' }, { id: 112, name: 'erotic horror' }, { id: 113, name: 'erotic' }] },
    '/search/movie': { results: [
      { id: 201, title: 'The Vampire Lovers', poster_path: '/d.jpg', release_date: '1970-01-01', original_language: 'en', genre_ids: [27, 10749] }
    ] },
    '/discover/movie': { results: [
      { id: 202, title: 'Vampiras Obscuras', poster_path: '/v.jpg', release_date: '1974-01-01', original_language: 'it', genre_ids: [27], adult: true, vote_count: 100 },
      { id: 203, title: 'Vampiro Adolescente', poster_path: '/t.jpg', release_date: '2008-01-01', original_language: 'en', genre_ids: [10749, 14], adult: false },
      { id: 204, title: 'Terror Erótico Gótico', poster_path: '/h.jpg', release_date: '1974-01-01', original_language: 'it', genre_ids: [27], adult: true }
    ] },
    '/movie/201': { external_ids: { imdb_id: 'tt0000201' }, original_language: 'en', genres: [{ id: 27 }], release_dates: { results: [] } },
    '/movie/202': { external_ids: { imdb_id: 'tt0000202' }, original_language: 'it', adult: true, vote_count: 100,
      genres: [{ id: 27 }], keywords: { keywords: [{ id: 111, name: 'vampire' }, { id: 201, name: 'sexploitation' }] }, release_dates: { results: [] } },
    '/movie/203': { external_ids: { imdb_id: 'tt0000203' }, original_language: 'en', adult: false,
      genres: [{ id: 10749 }], keywords: { keywords: [{ id: 111, name: 'vampire' }] },
      release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'PG-13' }] }] } },
    '/movie/204': { external_ids: { imdb_id: 'tt0000204' }, original_language: 'it', adult: true, vote_count: 100,
      genres: [{ id: 27 }], keywords: { keywords: [{ id: 999, name: 'erotic horror' }] }, release_dates: { results: [] } }
  };
  const metas = await getCatalog('movie', 'classificacao-vampiros-eroticos-erotic-18-v12', 0, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.deepEqual(metas.map(m => m.id).sort(), ['tt0000201', 'tt0000202']);
  assert.ok(metas.every(m => m.poster.includes('/poster/18/')));
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-vampiros-eroticos-erotic-18-v12-p100'
    && c.name === 'Filmes · Vampiros Eróticos 18+'));
  const nextPage = await getCatalog('movie', 'classificacao-vampiros-eroticos-erotic-18-v12', 100, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.equal(nextPage.length, 0);
});

test('cenas explícitas: curado e explícito autoral entram, sexploitation e leve fora', async () => {
  const routes = {
    '/search/keyword': { results: [
      { id: 301, name: 'unsimulated sex' }, { id: 302, name: 'sexploitation' },
      { id: 303, name: 'erotic drama' }
    ] },
    '/search/movie': { results: [
      { id: 401, title: 'Love', poster_path: '/l.jpg', release_date: '2015-01-01', original_language: 'fr', genre_ids: [18, 10749], popularity: 50 }
    ] },
    '/discover/movie': { results: [
      { id: 402, title: 'Drama Autoral Explícito', poster_path: '/a.jpg', release_date: '2001-01-01', original_language: 'fr', genre_ids: [18], adult: true, vote_count: 500 },
      { id: 403, title: 'Comédia Erótica', poster_path: '/c.jpg', release_date: '1994-01-01', original_language: 'en', genre_ids: [35], adult: true, vote_count: 500 },
      { id: 404, title: 'Sexploitation Genérico', poster_path: '/s.jpg', release_date: '1974-01-01', original_language: 'it', genre_ids: [18], adult: true, vote_count: 500 },
      { id: 405, title: 'Erótico Leve', poster_path: '/e.jpg', release_date: '2005-01-01', original_language: 'en', genre_ids: [18, 10749], adult: false, vote_count: 500 }
    ] },
    '/movie/401': { external_ids: { imdb_id: 'tt0000401' }, original_language: 'fr', genres: [{ id: 18 }], runtime: 135, vote_count: 900, release_dates: { results: [] } },
    '/movie/402': { external_ids: { imdb_id: 'tt0000402' }, original_language: 'fr', adult: true,
      genres: [{ id: 18 }], runtime: 110, vote_count: 500, vote_average: 7.2,
      keywords: { keywords: [{ id: 301, name: 'unsimulated sex' }] }, release_dates: { results: [] } },
    '/movie/404': { external_ids: { imdb_id: 'tt0000404' }, original_language: 'it', adult: true,
      genres: [{ id: 18 }], runtime: 90, vote_count: 500,
      keywords: { keywords: [{ id: 301, name: 'unsimulated sex' }, { id: 302, name: 'sexploitation' }] },
      release_dates: { results: [] } },
    '/movie/405': { external_ids: { imdb_id: 'tt0000405' }, original_language: 'en', adult: false,
      genres: [{ id: 18 }, { id: 10749 }], runtime: 100, vote_count: 500,
      keywords: { keywords: [{ id: 303, name: 'erotic drama' }] },
      release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'R' }] }] } }
  };
  const metas = await getCatalog('movie', 'classificacao-cenas-explicitas-erotic-18-v17', 0, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.deepEqual(metas.map(m => m.id).sort(), ['tt0000401', 'tt0000402']);
  assert.ok(metas.every(m => m.poster.includes('/poster/18/')));
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-cenas-explicitas-erotic-18-v17-p100'
    && c.name === 'Filmes · Cenas Explícitas 18+'));
  const nextPage = await getCatalog('movie', 'classificacao-cenas-explicitas-erotic-18-v17', 100, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.equal(nextPage.length, 0);
});

test('stats conta usuários únicos por dia sem guardar IP nem user-agent', async () => {
  const server = http.createServer(handler);
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const today = handler.statsDay();
  try {
    const before = await (await fetch(`${base}/stats.json`)).json();
    const beforeUnique = before.uniqueUsers?.[today] || 0;
    const ua = { 'user-agent': 'Stremio/4.4 (teste)' };
    // Mesmo IP duas vezes conta uma; IP diferente soma; bot não conta.
    await fetch(`${base}/manifest.json`, { headers: { ...ua, 'x-forwarded-for': '203.0.113.10' } });
    await fetch(`${base}/manifest.json`, { headers: { ...ua, 'x-forwarded-for': '203.0.113.10' } });
    await fetch(`${base}/publico/manifest.json`, { headers: { ...ua, 'x-forwarded-for': '203.0.113.11, 10.0.0.1' } });
    await fetch(`${base}/manifest.json`, { headers: { 'user-agent': 'Googlebot/2.1', 'x-forwarded-for': '203.0.113.12' } });
    // Atrás da Cloudflare: mesmo x-forwarded-for (nó da Cloudflare), mas
    // X-Client-IP diferente = pessoa diferente, conta separado.
    await fetch(`${base}/manifest.json`, { headers: { ...ua, 'x-forwarded-for': '203.0.113.10', 'x-client-ip': '198.51.100.7' } });
    const stats = await (await fetch(`${base}/stats.json`)).json();
    assert.equal(stats.timezone, 'America/Boa_Vista');
    assert.equal(stats.uniqueUsers[today], beforeUnique + 3);
    assert.ok(stats.days[today]['/manifest.json'] >= 3);
    const raw = JSON.stringify(stats);
    assert.doesNotMatch(raw, /203\.0\.113|198\.51\.100|Googlebot|Stremio\/4\.4/);
  } finally {
    server.close();
  }
});


test('coletânea: thumbnail horizontal limpa (backdrop nítido) e vídeos sem sinopse/data', async () => {
  const sharp = require('sharp');
  const poster = await sharp({ create: { width: 342, height: 513, channels: 3, background: { r: 60, g: 60, b: 60 } } }).jpeg().toBuffer();
  const backdrop = await sharp({ create: { width: 780, height: 439, channels: 3, background: { r: 80, g: 80, b: 80 } } }).jpeg().toBuffer();
  const output = await compositeThumbnail(poster, backdrop, '12', true);
  const meta = await sharp(output).metadata();
  assert.equal(meta.format, 'jpeg');
  assert.equal(meta.width, 780);
  assert.equal(meta.height, 439);
  // Backdrop nítido, sem borrão nem pôster embutido: média perto do original.
  const stats = await sharp(output).stats();
  assert.ok(stats.channels[0].mean > 75 && stats.channels[0].mean < 95, `média ${stats.channels[0].mean}`);
  assert.equal(
    collectionThumbnail({ thumbLandscape: 'https://exemplo.app/thumb2/12-dub/p.jpg/b.jpg', poster: 'x' }),
    'https://exemplo.app/thumb2/12-dub/p.jpg/b.jpg'
  );
  assert.equal(
    collectionThumbnail({ poster: 'https://exemplo.app/poster/16-dub/w185/p.jpg', background: 'https://image.tmdb.org/t/p/w780/b.jpg' }),
    'https://exemplo.app/thumb2/16-dub/p.jpg/b.jpg'
  );
  assert.ok(manifest.idPrefixes.includes('genero2:') && manifest.idPrefixes.includes('colecao2:'));
  assert.ok(manifest.idPrefixes.includes('genero3:') && manifest.idPrefixes.includes('colecao3:'));
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-generos-v4-p100'));
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-colecoes-v3-p100'));
  const videos = collectionVideos([{ id: 'tt1', name: 'Psicose', releaseInfo: '1960', description: 'Sinopse longa', thumbLandscape: 'https://exemplo.app/thumb2/16/p.jpg/b.jpg' }]);
  assert.equal(videos[0].title, 'Psicose (1960)');
  assert.equal(videos[0].overview, undefined);
  assert.equal(videos[0].released, undefined);
  assert.equal(videos[0].thumbnail, 'https://exemplo.app/thumb2/16/p.jpg/b.jpg');
});

test('ordenação por tipo de fileira: estreias por data, clássicos por fama, geral por popularidade', async () => {
  const seen = [];
  const routes = {
    '/discover/movie': { results: [
      { id: 90, title: 'Filme', poster_path: '/c.jpg', release_date: '2024-01-01' }
    ] },
    '/movie/90': { external_ids: { imdb_id: 'tt0000090' }, release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ certification: '10' }] }] } }
  };
  const capture = async (url) => { seen.push(String(url)); return fakeFetch(routes)(url); };
  const sortOf = async (id) => {
    seen.length = 0;
    await getCatalog('movie', id, 0, 'chave', 'https://exemplo.app', capture);
    const discover = seen.find(u => u.includes('/discover/movie'));
    return new URL(discover).searchParams.get('sort_by');
  };
  assert.equal(await sortOf('classificacao-estreias-brasil-v3'), 'primary_release_date.desc');
  assert.equal(await sortOf('classificacao-estreias-brasil'), 'primary_release_date.desc'); // alias antigo
  assert.equal(await sortOf('classificacao-classicos-90-v2'), 'vote_count.desc');
  assert.equal(await sortOf('classificacao-classicos-80'), 'vote_count.desc'); // alias antigo
  assert.equal(await sortOf('classificacao-cinema-brasileiro'), 'popularity.desc');
  assert.equal(await sortOf('classificacao-cabe-no-tempo'), 'popularity.desc');
});

test('novelas por emissora: mais populares primeiro, sem duplicar entre páginas', async () => {
  const novelas = Array.from({ length: 25 }, (_, i) => ({
    id: 1000 + i, name: `Novela ${i}`, poster_path: `/n${i}.jpg`,
    first_air_date: `${1990 + i}-01-01`, genre_ids: [10766],
    popularity: i, vote_count: i * 10, overview: ''
  }));
  const routes = { '/discover/tv': { results: novelas, total_pages: 1 } };
  for (const n of novelas) {
    routes[`/tv/${n.id}`] = { external_ids: { imdb_id: `tt${String(n.id).padStart(7, '0')}` }, content_ratings: { results: [{ iso_3166_1: 'BR', rating: '12' }] }, number_of_episodes: 100, networks: [{ name: 'Record' }] };
  }
  routes['/search/tv'] = { results: [{ id: 1024, name: 'Os Dez Mandamentos' }] };
  const page1 = await getCatalog('series', 'classificacao-novelas-record-v2', 0, 'chave', 'https://exemplo.app', fakeFetch(routes));
  const page2 = await getCatalog('series', 'classificacao-novelas-record-v2', 100, 'chave', 'https://exemplo.app', fakeFetch(routes));
  assert.equal(page1[0].name, 'Novela 24'); // maior popularidade primeiro
  assert.equal(page1.length, 25); // página de 100: acervo inteiro de uma vez
  const ids = [...page1, ...page2].map(m => m.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('configuração sem cadastro: parse, manifesto filtrado/reordenado e pública sem erótica', () => {
  const { parseConfig, configuredManifest, manifestPublic } = handler;
  const cfg = parseConfig('max12.dub.min70.nohorror.sort-rating.hide-0.ord-2_1.lixo');
  assert.equal(cfg.maxAge, 12); assert.equal(cfg.dub, true);
  assert.equal(cfg.minRating, 7); assert.equal(cfg.noHorror, true);
  assert.equal(cfg.sort, 'rating'); assert.ok(cfg.hide.has(0));
  assert.equal(cfg.raw, 'max12.dub.min70.nohorror.sort-rating.hide-0.ord-2_1');
  const full = configuredManifest(manifest, cfg);
  assert.ok(!full.catalogs.some(c => c.id.includes('erotic')), 'max12 esconde eróticas');
  assert.ok(!full.catalogs.some(c => /classificacao-(filmes|series)-(14|16|18)/.test(c.id) || c.id.endsWith('-14-p100') || c.id.endsWith('-16-p100') || c.id.endsWith('-18-p100')));
  assert.equal(full.catalogs[0], manifest.catalogs[2]);
  const pub = configuredManifest(manifestPublic, parseConfig('ord-10_11_12'));
  assert.ok(!pub.catalogs.some(c => c.id.includes('erotic')), 'config não vaza erótica no público');
  assert.equal(configuredManifest(manifest, parseConfig('')), manifest);
});

test('busca inteligente: pessoa, coleção e ID IMDb', async () => {
  const detail = { external_ids: { imdb_id: 'tt0000010' }, original_language: 'en',
    release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ certification: '12' }] }] },
    translations: { translations: [] }, 'watch/providers': { results: {} } };
  const routes = {
    '/search/movie': { results: [] },
    '/search/person': { results: [{ id: 7, name: 'Ator Teste', popularity: 50 }] },
    '/person/7/combined_credits': { cast: [{ id: 10, media_type: 'movie', title: 'Filme do Ator', poster_path: '/a.jpg', popularity: 9, vote_average: 8, release_date: '2020-01-01' }], crew: [] },
    '/search/collection': { results: [] },
    '/movie/10': detail
  };
  const byPerson = await getSearch('movie', 'Ator Teste', 'chave', 'https://x.test', fakeFetch(routes));
  assert.equal(byPerson[0].name, 'Filme do Ator');
  const byId = await getSearch('movie', 'tt0000010', 'chave', 'https://x.test', fakeFetch({
    '/find/tt0000010': { movie_results: [{ id: 10, title: 'Filme do Ator', poster_path: '/a.jpg' }] },
    '/movie/10': detail
  }));
  assert.equal(byId[0].id, 'tt0000010');
  const byCollection = await getSearch('movie', 'Saga Teste', 'chave', 'https://x.test', fakeFetch({
    '/search/movie': { results: [] }, '/search/person': { results: [] },
    '/search/collection': { results: [{ id: 3, name: 'Saga Teste Coleção' }] },
    '/collection/3': { parts: [{ id: 10, title: 'Saga Teste 1', poster_path: '/a.jpg', release_date: '2001-01-01' }] },
    '/movie/10': detail
  }));
  assert.equal(byCollection[0].name, 'Saga Teste 1');
});

test('configuração na instalação: behaviorHints, página pré-preenchida e rotas do cliente', async () => {
  const { parseConfig, configuredManifest, configurePage, manifestPublic } = handler;
  // Stremio/Nuvio só mostram o botão Configurar com configurable=true;
  // configurationRequired=false mantém a instalação direta liberada.
  for (const m of [manifest, manifestPublic, configuredManifest(manifest, parseConfig('max12')),
    configuredManifest(manifestPublic, parseConfig('max12.dub'))]) {
    assert.deepEqual(m.behaviorHints, { configurable: true, configurationRequired: false });
  }
  assert.ok(!manifestPublic.catalogs.some(c => c.id.includes('erotic')));

  // Reconfigurar (botão abre /c/<config>/configure) abre já preenchido.
  const page = configurePage(true, parseConfig('max12.dub.min70.nohorror.sort-rating.hide-0.ord-2_1'));
  assert.match(page, /"max":"max12"/);
  assert.match(page, /"min":"min70"/);
  assert.match(page, /"sort":"sort-rating"/);
  assert.match(page, /"dub":true/);
  assert.match(page, /"nohorror":true/);
  assert.match(page, /"hidden":\[0\]/);
  assert.match(page, /"order":\[2,1,/);
  // Botão é Salvar (quem já tem instalado reconfigura sem reinstalar do zero):
  // substitui a versão atual, sem desinstalar e sem perder nada.
  assert.match(page, /id="save-stremio"[^>]*>Salvar no Stremio</);
  assert.match(page, /id="save-nuvio"[^>]*>Salvar no Nuvio</);
  assert.match(page, /Salvar configuração/);
  assert.match(page, /substitui a versão atual/);
  assert.match(page, /sem desinstalar antes e sem perder nada/);
  assert.match(page, /editando sua configuração atual/);
  assert.doesNotMatch(page, /Instalar no Stremio|Instalar no Nuvio/);
  // O script da página tem que parsear (regex com \/ dentro de template
  // literal já quebrou a página inteira uma vez).
  assert.doesNotThrow(() => new Function(page.match(/<script>([\s\S]*)<\/script>/)[1]));
  const fresh = configurePage(true, parseConfig(''));
  assert.match(fresh, /Salvar no Stremio/);
  assert.doesNotMatch(fresh, /editando sua configuração atual/);
  assert.match(page, /'nuvio:\/\/'/);
  // Página pública não lista fileiras eróticas.
  assert.doesNotMatch(page, /Eróticos 18\+|erotic/);

  // Rotas como o cliente monta: {base}/configure e o /configure/manifest.json
  // que o Nuvio gera ao colar a URL de configuração.
  const server = http.createServer(handler);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const path of ['/configure', '/publico/configure', '/c/max12.dub/configure',
      '/publico/c/max12.dub/configure', '/configure/']) {
      const res = await fetch(base + path);
      assert.equal(res.status, 200, path);
      assert.match(res.headers.get('content-type'), /text\/html/);
      const html = await res.text();
      if (path.includes('/c/')) assert.match(html, /"max":"max12"/, path);
    }
    const viaConfigure = await (await fetch(base + '/publico/configure/manifest.json')).json();
    assert.equal(viaConfigure.id, manifestPublic.id);
    assert.equal(viaConfigure.behaviorHints.configurable, true);
    assert.ok(!viaConfigure.catalogs.some(c => c.id.includes('erotic')));
    const configured = await (await fetch(base + '/publico/c/max12/configure/manifest.json')).json();
    assert.ok(configured.catalogs.length < manifestPublic.catalogs.length);
    assert.ok(!configured.catalogs.some(c => c.id.includes('erotic')));
  } finally {
    await new Promise(r => server.close(r));
  }
});

test('pickCollection ignora bastidores e escolhe a saga de verdade', () => {
  const saga = { name: 'O Senhor dos Anéis', query: 'The Lord of the Rings' };
  const picked = pickCollection([
    { id: 1, name: 'The Making of The Lord of the Rings' },
    { id: 2, name: 'O Senhor dos Anéis: Coleção' },
  ], saga);
  assert.equal(picked.id, 2);
});


test('Sessão da Tarde/Cinema em Casa reorganizados, sem fileira de domínio público', async () => {
  assert.ok(handler.curatedCounts.sessaoDaTarde > 400);
  assert.ok(handler.curatedCounts.cinemaEmCasa > 600);
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-sessao-da-tarde-v2-p100'));
  assert.ok(manifest.catalogs.some(c => c.id === 'classificacao-cinema-em-casa-v4-p100'));
  assert.ok(!manifest.catalogs.some(c => c.id.includes('dominio-publico')));
  assert.ok(!handler.manifestPublic.catalogs.some(c => c.id.includes('dominio-publico')));
  assert.equal(manifest.catalogs.length, 50);
  assert.equal(handler.manifestPublic.catalogs.length, 40);
});

test('busca esperta: ano, erro de digitação, relevância e adulto só na completa', async () => {
  const detail = id => ({ external_ids: { imdb_id: `tt00000${id}` },
    release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ certification: '12' }] }] },
    translations: { translations: [] }, 'watch/providers': { results: {} } });
  const seen = [];
  const fetchSearch = async url => {
    const u = new URL(String(url));
    seen.push(u);
    const reply = value => ({ ok: true, status: 200, json: async () => value });
    if (u.pathname.endsWith('/search/movie')) {
      const query = u.searchParams.get('query');
      // "matrx" direto não acha; a variante truncada "matr" acha Matrix.
      if (query === 'matr') return reply({ results: [
        { id: 11, title: 'Matrix', original_title: 'The Matrix', poster_path: '/m.jpg', release_date: '1999-03-31', popularity: 90, vote_count: 20000 },
        { id: 12, title: 'Matriz do Mal', poster_path: '/x.jpg', release_date: '2020-01-01', popularity: 5, vote_count: 10 },
        { id: 13, title: 'Adulto Secreto', poster_path: '/a.jpg', release_date: '1999-01-01', adult: true, popularity: 99, vote_count: 99999 }
      ] });
      return reply({ results: [] });
    }
    if (u.pathname.endsWith('/search/person') || u.pathname.endsWith('/search/collection')) return reply({ results: [] });
    const m = u.pathname.match(/\/movie\/(\d+)$/);
    if (m) return reply(detail(m[1]));
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const { parseConfig } = handler;
  const metas = await getSearch('movie', 'matrx 1999', 'chave', 'https://x.test', fetchSearch, parseConfig(''), false);
  assert.equal(metas[0].name, 'Matrix', 'erro de digitação + ano acha e relevância põe na frente');
  assert.ok(seen.some(u => u.searchParams.get('query') === 'matrx' && u.searchParams.get('year') === '1999'),
    'ano sai do título e vira parâmetro year');
  assert.ok(seen.some(u => u.searchParams.get('include_adult') === 'true'), 'completa busca adulto');
  const pub = await getSearch('movie', 'matrx 1999', 'chave', 'https://x.test', fetchSearch, parseConfig(''), true);
  assert.ok(!pub.some(m => m.name === 'Adulto Secreto'), 'pública nunca mostra adulto');
  assert.ok(seen.some(u => u.searchParams.get('include_adult') === 'false'), 'pública pede sem adulto');
});


test('coleções: top da semana primeiro, saga automática descoberta, pública separada', async () => {
  const part = (id, title, date) => ({ id, title, release_date: date, poster_path: `/p${id}.jpg`, backdrop_path: `/b${id}.jpg`, overview: 'x', popularity: 10, vote_count: 3000, vote_average: 7 });
  const routes = {
    '/search/collection': { results: [{ id: 555, name: 'Saga Curada Coleção', poster_path: '/cur.jpg', backdrop_path: '/curb.jpg' }] },
    '/movie/popular': { results: [part(1, 'Franquia Um', '2020-01-01'), part(2, 'Franquia Dois', '2022-01-01')] },
    '/movie/top_rated': { results: [] },
    '/movie/1': { id: 1, belongs_to_collection: { id: 777, name: 'Franquia Teste Coleção', poster_path: '/col.jpg', backdrop_path: '/colb.jpg' } },
    '/movie/2': { id: 2, belongs_to_collection: { id: 777, name: 'Franquia Teste Coleção', poster_path: '/col.jpg', backdrop_path: '/colb.jpg' } },
    '/collection/777': { id: 777, name: 'Franquia Teste Coleção', poster_path: '/col.jpg', backdrop_path: '/colb.jpg',
      parts: [part(2, 'Franquia Dois', '2022-01-01'), part(1, 'Franquia Um', '2020-01-01')] },
    '/trending/all/week': { results: [] }
  };
  // buildMetas pede detalhe com append: /movie/1 e /movie/2 precisam de imdb.
  routes['/movie/1'] = { ...routes['/movie/1'], external_ids: { imdb_id: 'tt1000001' }, release_dates: { results: [] }, translations: { translations: [] }, 'watch/providers': { results: {} } };
  routes['/movie/2'] = { ...routes['/movie/2'], external_ids: { imdb_id: 'tt1000002' }, release_dates: { results: [] }, translations: { translations: [] }, 'watch/providers': { results: {} } };

  handler.recordTopOpen('movie', 'tt2000001', { name: 'Aberto na Completa', poster: 'https://img/p.jpg' }, false, null);
  handler.recordTopOpen('movie', 'tt2000001', { name: 'Aberto na Completa', poster: 'https://img/p.jpg' }, false, null);
  handler.recordTopOpen('series', 'tt2000002', { name: 'Aberta na Pública', poster: 'https://img/q.jpg' }, true, null);

  const cards = await handler.getCollections(0, 'chave', 'https://exemplo.app', fakeFetch(routes), false);
  assert.equal(cards[0].id, 'colecao3:top-semana');
  assert.ok(cards.some(c => c.id === 'colecao3:auto-777'), 'saga automática descoberta');
  assert.ok(cards.length > 50, 'curadas + top + automática');

  const auto = await handler.getCollectionMeta('auto-777', 'chave', 'https://exemplo.app', fakeFetch(routes), false);
  assert.equal(auto.name, 'Saga Franquia Teste');
  assert.deepEqual(auto.videos.map(v => v.id), ['tt1000001', 'tt1000002'], 'ordem de lançamento');

  const topFull = await handler.getCollectionMeta('top-semana', 'chave', 'https://exemplo.app', fakeFetch(routes), false);
  assert.match(topFull.videos[0].title, /Aberto na Completa.*2 aberturas/);
  const topPublic = await handler.getCollectionMeta('top-semana', 'chave', 'https://exemplo.app', fakeFetch(routes), true);
  assert.ok(topPublic.videos.every(v => v.id !== 'tt2000001'), 'pública não vaza abertura da completa');
  assert.match(topPublic.videos[0].title, /Aberta na Pública/);

  assert.equal(manifest.catalogs.length, 50);
  assert.equal(handler.manifestPublic.catalogs.length, 40);
});

test('saga automática não duplica curada nem sai com dois-pontos', () => {
  assert.equal(handler.isCuratedSagaName('Vingadores:'), true);
  assert.equal(handler.isCuratedSagaName('Batman: A Queda do Morcego'), true);
  assert.equal(handler.isCuratedSagaName('Jogos Vorazes: Coleção da Nova Trilogia'), true);
  assert.equal(handler.isCuratedSagaName('Duna Coleção'), false);
  assert.equal(handler.cleanSagaName('Duna:'), 'Duna');
  assert.equal(handler.cleanSagaName('Coleção: Ramayana'), 'Ramayana');
});

test('saga automática só entra lançada e com público', () => {
  const p = (date, votes) => ({ poster_path: '/p.jpg', release_date: date, vote_count: votes });
  const today = '2026-12-29';
  assert.equal(handler.autoSagaPasses([p('2021-01-01', 5000), p('2024-01-01', 4000)], today), true, 'franquia conhecida lançada');
  assert.equal(handler.autoSagaPasses([p('2026-11-01', 300), p('2028-01-01', 50)], today), false, 'parte futura não conta (Ramayana)');
  assert.equal(handler.autoSagaPasses([p('2019-01-01', 9000), p('2027-01-01', 10)], today), false, 'filme único + continuação futura');
  assert.equal(handler.autoSagaPasses([p('2010-01-01', 200), p('2012-01-01', 150), p('2014-01-01', 100)], today), false, 'sem público no TMDB (Recep İvedik)');
});


test('clique por fileira: atribui à interação deliberada, separa variantes, sem IP', async () => {
  const server = http.createServer(handler);
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const today = handler.statsDay();
  const ua = { 'user-agent': 'Stremio/4.4 (teste)' };
  try {
    const before = await (await fetch(`${base}/stats.json`)).json();
    const bPub = before.rowClicks.public[today]?.rows['series:classificacao-tv-globinho']?.opens || 0;
    const bUnknown = before.rowClicks.full[today]?.unknownOpens || 0;
    // Pública: rolou TV Globinho e abriu título -> atribui à fileira.
    await fetch(`${base}/row/series/classificacao-tv-globinho-p100?kind=skip&public=1`,
      { headers: { ...ua, 'x-client-ip': '198.51.100.21' } });
    await fetch(`${base}/open/series/tt0214341?public=1`,
      { headers: { ...ua, 'x-client-ip': '198.51.100.21' } });
    // Repetido em <60s não conta de novo.
    await fetch(`${base}/open/series/tt0214341?public=1`,
      { headers: { ...ua, 'x-client-ip': '198.51.100.21' } });
    // Completa sem interação deliberada -> unknown, nunca inventa fileira.
    await fetch(`${base}/open/movie/tt0133093`,
      { headers: { ...ua, 'x-client-ip': '198.51.100.22' } });
    // Erótica na pública não conta nem arma sessão.
    await fetch(`${base}/row/movie/classificacao-eroticos-18-v12?kind=skip&public=1`,
      { headers: { ...ua, 'x-client-ip': '198.51.100.23' } });
    await fetch(`${base}/open/movie/tt0000009?public=1`,
      { headers: { ...ua, 'x-client-ip': '198.51.100.23' } });
    const stats = await (await fetch(`${base}/stats.json`)).json();
    assert.equal(stats.rowClicks.public[today].rows['series:classificacao-tv-globinho'].opens, bPub + 1);
    assert.equal(stats.rowClicks.full[today].unknownOpens, bUnknown + 1);
    assert.ok(!JSON.stringify(stats.rowClicks.public).includes('erotic'));
    assert.ok(Array.isArray(stats.topWeekPublic));
    assert.ok(stats.variants.public.days[today] !== undefined || stats.variants.full.days[today] !== undefined);
    assert.doesNotMatch(JSON.stringify(stats), /198\.51\.100|Stremio\/4\.4/);
  } finally {
    server.close();
  }
});

test('TV Globinho e Bom Dia e Companhia: acervo grande, sem duplicação, nas duas versões', () => {
  assert.ok(handler.curatedCounts.tvGlobinho >= 150, handler.curatedCounts.tvGlobinho);
  assert.ok(handler.curatedCounts.bomDiaECompanhia >= 250, handler.curatedCounts.bomDiaECompanhia);
  for (const id of ['classificacao-tv-globinho-p100', 'classificacao-bom-dia-e-companhia-p100']) {
    assert.ok(manifest.catalogs.some(c => c.type === 'series' && c.id === id), id);
    assert.ok(handler.manifestPublic.catalogs.some(c => c.id === id), `pública ${id}`);
  }
  assert.ok(handler.manifestPublic.catalogs.every(c => !c.id.includes('erotic')));
});


test('nota dos pais estima violência, linguagem e sexo sem inventar cena', () => {
  assert.match(handler.parentsGuide('L', [], []), /Violência ○○○○○ 0\/5 · Linguagem ○○○○○ 0\/5 · Sexo\/nudez ○○○○○ 0\/5/);
  assert.match(handler.parentsGuide('16', ['gore (sangue e mutilação)', 'palavrões', 'cena de sexo'], []),
    /Violência ●●●●● 5\/5 · Linguagem ●●●●○ 4\/5 · Sexo\/nudez ●●●●○ 4\/5/);
  assert.match(handler.parentsGuide('', ['nudez'], []), /sem faixa BR.*Sexo\/nudez ●●●○○ 3\/5/);
  assert.match(handler.classificationBlock('12', [], ['violência'], 'tt1'), /Nota dos pais \(estimativa/);
});

test('sai em breve lê data digital futura no Brasil e próximo episódio', () => {
  const movie = { release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [
    { type: 3, release_date: '2027-03-01' }, { type: 4, release_date: '2027-02-10' }] }] } };
  assert.match(handler.upcomingBR(movie, 'movie', '2027-01-02'), /lançamento digital\/streaming em 10\/02\/2027/);
  assert.equal(handler.upcomingBR(movie, 'movie', '2027-03-02'), '');
  assert.match(handler.upcomingBR({ next_episode_to_air: { air_date: '2027-01-09' } }, 'series', '2027-01-02'),
    /próximo episódio em 09\/01\/2027/);
});

test('coleções ganham aleatório e sai em breve sem fileira nova', async () => {
  const item = (id, title) => ({ id, title, name: title, release_date: '2020-01-01', first_air_date: '2020-01-01',
    poster_path: `/p${id}.jpg`, backdrop_path: `/b${id}.jpg`, popularity: 10, vote_count: 1000, vote_average: 7 });
  const routes = {
    '/search/collection': { results: [{ id: 555, name: 'Saga Curada Coleção', poster_path: '/cur.jpg', backdrop_path: '/curb.jpg' }] },
    '/movie/popular': { results: [item(1, 'Popular Um')] },
    '/movie/top_rated': { results: [item(2, 'Bem Avaliado')] },
    '/tv/popular': { results: [item(3, 'Série Popular')] },
    '/trending/all/week': { results: [{ ...item(4, 'Tendência'), media_type: 'movie' }, { ...item(5, 'Adulto Fora'), media_type: 'movie', adult: true }] },
    '/discover/movie': { results: [{ ...item(6, 'Estreia Digital'), release_date: '2999-01-01' }] },
    '/discover/tv': { results: [] }
  };
  for (const id of [1, 2, 3, 4, 5, 6]) {
    routes[`/movie/${id}`] = { external_ids: { imdb_id: `tt300000${id}` }, release_dates: { results: [] }, translations: { translations: [] }, 'watch/providers': { results: {} } };
    routes[`/tv/${id}`] = { external_ids: { imdb_id: `tt300000${id}` }, content_ratings: { results: [] }, translations: { translations: [] }, 'watch/providers': { results: {} } };
  }
  const cards = await handler.getCollections(0, 'chave', 'https://exemplo.app', fakeFetch(routes), true);
  assert.equal(cards[0].id, 'colecao3:top-semana');
  assert.equal(cards[1].id, 'colecao3:aleatorio');
  assert.equal(cards[2].id, 'colecao3:sai-em-breve');
  assert.equal(manifest.catalogs.length, 50, 'sem fileira nova na home');
  assert.equal(handler.manifestPublic.catalogs.length, 40);

  const random = await handler.getCollectionMeta('aleatorio', 'chave', 'https://exemplo.app', fakeFetch(routes), true);
  assert.ok(random.videos.length >= 3);
  assert.ok(random.videos.every(v => !/Adulto Fora/.test(v.title)), 'aleatório sem adulto');
  const upcoming = await handler.getCollectionMeta('sai-em-breve', 'chave', 'https://exemplo.app', fakeFetch(routes), true);
  assert.match(upcoming.videos[0].title, /01\/01\/2999 — Estreia Digital/);
});
