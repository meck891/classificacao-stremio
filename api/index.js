'use strict';

const http = require('node:http');

const manifest = {
  id: 'community.classificacao.detalhada.v3',
  version: '4.1.0',
  name: 'Classificação Indicativa Brasil',
  description: 'Classificação indicativa brasileira e de outros países, com explicação detalhada da faixa, temas de conteúdo traduzidos e link do guia de cenas.',
  resources: ['meta'],
  types: ['movie', 'series'],
  idPrefixes: ['tt'],
  catalogs: [],
  behaviorHints: { configurable: false }
};

class UpstreamError extends Error {}

// Explicação detalhada de cada faixa, resumida dos critérios oficiais da
// Classificação Indicativa (violência, sexo/nudez e drogas). Descreve o que
// a faixa pode conter em geral — não é o motivo específico de cada obra.
const BAND_INFO = {
  L: {
    label: 'Livre para todos os públicos',
    detail: 'Pode conter violência fantasiosa leve, armas sem violência, nudez não erótica ou velada e uso moderado ou sugestivo de drogas lícitas (álcool/cigarro), sem conteúdo prejudicial a crianças.'
  },
  6: {
    label: 'Não recomendado para menores de 6 anos',
    detail: 'Pode conter violência fantasiosa, linguagem ofensiva leve, tristeza equilibrada e conteúdo educativo sobre prevenção de drogas.'
  },
  10: {
    label: 'Não recomendado para menores de 10 anos',
    detail: 'Pode conter violência ou linguagem imprópria de intensidade leve, angústia, medo ou tensão, exibição de armas com violência e uso de drogas lícitas.'
  },
  12: {
    label: 'Não recomendado para menores de 12 anos',
    detail: 'Pode conter agressão física, uso de drogas lícitas, insinuação sexual, nudez velada, linguagem imprópria e violência de intensidade moderada.'
  },
  14: {
    label: 'Não recomendado para menores de 14 anos',
    detail: 'Pode conter violência mais forte, referências sexuais e nudez mais intensas, uso de drogas ilícitas sem apologia e linguagem imprópria frequente.'
  },
  16: {
    label: 'Não recomendado para menores de 16 anos',
    detail: 'Pode conter produção, tráfico ou uso de drogas ilícitas, sexo hiper-realista, violência sexual, tortura, mutilação, suicídio e violência forte com banalização da morte.'
  },
  18: {
    label: 'Não recomendado para menores de 18 anos',
    detail: 'Pode conter sexo explícito, incesto, pedofilia (como tema), apologia ao uso de drogas ilícitas e violência de forte impacto visual, como violência extrema e gore.'
  }
};

// Etiquetas de conteúdo do TMDB (comunidade) traduzidas. Só entram temas de
// conteúdo — o restante das etiquetas (gênero, enredo etc.) é descartado.
const CONTENT_KEYWORDS = {
  'violence': 'violência',
  'violent': 'violência',
  'brutal violence': 'violência brutal',
  'graphic violence': 'violência gráfica',
  'gore': 'gore (sangue e mutilação)',
  'blood': 'sangue',
  'murder': 'assassinato',
  'killings': 'mortes violentas',
  'torture': 'tortura',
  'rape': 'estupro/violência sexual',
  'sexual violence': 'violência sexual',
  'child abuse': 'abuso infantil',
  'domestic violence': 'violência doméstica',
  'suicide': 'suicídio',
  'self-harm': 'autoagressão',
  'nudity': 'nudez',
  'female nudity': 'nudez feminina',
  'male nudity': 'nudez masculina',
  'sex': 'sexo',
  'sex scene': 'cena de sexo',
  'sexual content': 'conteúdo sexual',
  'erotic': 'erotismo',
  'prostitution': 'prostituição',
  'drug use': 'uso de drogas',
  'drugs': 'drogas',
  'drug abuse': 'abuso de drogas',
  'drug trafficking': 'tráfico de drogas',
  'cocaine': 'cocaína',
  'heroin': 'heroína',
  'marijuana': 'maconha',
  'alcohol': 'álcool',
  'alcoholism': 'alcoolismo',
  'drinking': 'consumo de álcool',
  'smoking': 'cigarro',
  'cigarette smoking': 'cigarro',
  'profanity': 'palavrões',
  'strong language': 'linguagem forte',
  'horror': 'terror',
  'jump scare': 'sustos (jump scare)',
  'gambling': 'jogos de azar/apostas',
  'crime': 'crime',
  'corruption': 'corrupção',
  'racism': 'racismo/preconceito',
  'bullying': 'bullying'
};

async function jsonFetch(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new UpstreamError(`Serviço externo retornou HTTP ${response.status}`);
  return response.json();
}

function tmdbUrl(path, key, extra = {}) {
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  url.searchParams.set('api_key', key);
  for (const [name, value] of Object.entries(extra)) url.searchParams.set(name, value);
  return url.toString();
}

function certificate(data, type) {
  if (type === 'movie') {
    const entries = data.release_dates?.results?.find(x => x.iso_3166_1 === 'BR')?.release_dates || [];
    return entries.find(x => typeof x.certification === 'string' && x.certification.trim())?.certification.trim() || '';
  }
  return data.content_ratings?.results?.find(x => x.iso_3166_1 === 'BR')?.rating?.trim() || '';
}

// Descritores oficiais, quando a fonte os fornece (campo descriptors do TMDB).
function officialDescriptors(data, type) {
  if (type !== 'series') return [];
  const list = data.content_ratings?.results?.find(x => x.iso_3166_1 === 'BR')?.descriptors;
  if (!Array.isArray(list)) return [];
  return list.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim());
}

// Classificação nos principais sistemas do mundo, na ordem de exibição.
const WORLD_COUNTRIES = [
  ['US', 'EUA'], ['PT', 'Portugal'], ['ES', 'Espanha'], ['GB', 'Reino Unido'],
  ['DE', 'Alemanha'], ['FR', 'França'], ['IT', 'Itália'], ['AR', 'Argentina'],
  ['MX', 'México'], ['CA', 'Canadá'], ['AU', 'Austrália'], ['JP', 'Japão'],
  ['KR', 'Coreia do Sul']
];

function worldRatings(data, type) {
  const byCountry = {};
  if (type === 'movie') {
    for (const entry of data.release_dates?.results || []) {
      const cert = entry.release_dates?.find(x => typeof x.certification === 'string' && x.certification.trim())?.certification.trim();
      if (cert) byCountry[entry.iso_3166_1] = cert;
    }
  } else {
    for (const entry of data.content_ratings?.results || []) {
      const rating = entry.rating?.trim();
      if (rating) byCountry[entry.iso_3166_1] = rating;
    }
  }
  return WORLD_COUNTRIES
    .filter(([code]) => byCountry[code])
    .map(([code, name]) => `${name} ${byCountry[code]}`);
}

function contentThemes(data) {
  const raw = data.keywords?.keywords || data.keywords?.results || [];
  const themes = [];
  for (const item of raw) {
    const name = typeof item?.name === 'string' ? item.name.trim().toLowerCase() : '';
    const translated = CONTENT_KEYWORDS[name];
    if (translated && !themes.includes(translated)) themes.push(translated);
  }
  return themes;
}

function classificationBlock(cert, descriptors, themes, imdbId, world = []) {
  const lines = [];
  const band = BAND_INFO[cert];
  if (band) {
    lines.push(`🔞 Classificação indicativa (Brasil): ${cert === 'L' ? 'Livre' : cert + ' anos'} — ${band.label}.`);
    if (descriptors.length) {
      lines.push(`Motivo oficial (descritores): ${descriptors.join(', ')}.`);
    }
    lines.push(`O que essa faixa pode conter: ${band.detail}`);
  } else {
    lines.push('🔞 Classificação indicativa (Brasil): não informada no TMDB para este título.');
  }
  if (world.length) {
    lines.push(`🌍 Classificação em outros países: ${world.join(' · ')}.`);
  }
  if (themes.length) {
    lines.push(`Temas de conteúdo (etiquetas da comunidade TMDB, não é o motivo oficial): ${themes.join(', ')}.`);
  }
  lines.push(`Cenas descritas uma a uma (Guia para Pais do IMDb, em inglês): https://www.imdb.com/title/${imdbId}/parentalguide`);
  return lines.join('\n');
}

async function getMeta(type, id, key, fetchImpl = fetch) {
  if (!key) throw new Error('TMDB_API_KEY não configurada');
  const find = await jsonFetch(tmdbUrl(`/find/${id}`, key, { external_source: 'imdb_id', language: 'pt-BR' }), fetchImpl);
  const tmdbId = (type === 'movie' ? find.movie_results : find.tv_results)?.[0]?.id;
  if (!tmdbId) return null;
  const kind = type === 'movie' ? 'movie' : 'tv';
  const append = type === 'movie' ? 'release_dates,keywords' : 'content_ratings,keywords';
  const [data, cinemeta] = await Promise.all([
    jsonFetch(tmdbUrl(`/${kind}/${tmdbId}`, key, { language: 'pt-BR', append_to_response: append }), fetchImpl),
    jsonFetch(`https://v3-cinemeta.strem.io/meta/${type}/${id}.json`, fetchImpl).catch(() => null)
  ]);
  const base = cinemeta?.meta && typeof cinemeta.meta === 'object' ? cinemeta.meta : {};
  if (type === 'series' && !Array.isArray(base.videos)) {
    throw new UpstreamError('Episódios indisponíveis no Cinemeta');
  }
  const cert = certificate(data, type).toUpperCase();
  const block = classificationBlock(cert, officialDescriptors(data, type), contentThemes(data), id, worldRatings(data, type));
  const description = [block, data.overview || base.description || ''].filter(Boolean).join('\n\n');
  const meta = {
    ...base,
    id,
    type,
    name: data.title || data.name || base.name || id,
    description,
    genres: data.genres?.map(g => g.name).filter(Boolean) || base.genres || []
  };
  if (data.poster_path) meta.poster = `https://image.tmdb.org/t/p/w500${data.poster_path}`;
  if (data.backdrop_path) meta.background = `https://image.tmdb.org/t/p/original${data.backdrop_path}`;
  const date = data.release_date || data.first_air_date;
  if (date) meta.releaseInfo = date.slice(0, 4);
  if (type === 'movie' && data.runtime) meta.runtime = `${data.runtime} min`;
  return meta;
}

function send(res, status, value) {
  res.statusCode = status;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (value === null || value === undefined) return res.end();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(value));
}

async function handler(req, res) {
  if (req.method === 'OPTIONS') return send(res, 204, null);
  if (req.method !== 'GET') return send(res, 405, { error: 'Método não permitido' });
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/' || path === '/manifest.json') return send(res, 200, manifest);
  const match = path.match(/^\/meta\/(movie|series)\/(tt\d+)\.json$/);
  if (!match) return send(res, 404, { error: 'Rota não encontrada' });
  if (!process.env.TMDB_API_KEY) return send(res, 503, { error: 'TMDB_API_KEY não configurada no servidor' });
  try {
    const meta = await getMeta(match[1], match[2], process.env.TMDB_API_KEY);
    if (!meta) return send(res, 404, { error: 'Título não encontrado no TMDB' });
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return send(res, 200, { meta });
  } catch (error) {
    // Never log request URLs: TMDB credentials are in the query string.
    console.error('Falha ao consultar metadados:', error instanceof UpstreamError ? error.message : error.name);
    return send(res, 502, { error: 'Não foi possível consultar os metadados. Tente novamente.' });
  }
}

module.exports = handler;
module.exports.getMeta = getMeta;
module.exports.certificate = certificate;
module.exports.classificationBlock = classificationBlock;
module.exports.contentThemes = contentThemes;
module.exports.worldRatings = worldRatings;
module.exports.manifest = manifest;

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  http.createServer(handler).listen(port, () => console.log(`Addon disponível em http://localhost:${port}/manifest.json`));
}
