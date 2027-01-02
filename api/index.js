'use strict';

const http = require('node:http');
const crypto = require('node:crypto');

// Faixas dos catálogos por idade: faixa EXATA, sem mistura. A fileira
// "10 anos" só tem selo 10, a "12 anos" só selo 12 etc. (Livre não entra
// na de 10, 12 não entra na de 10). Ids v2 para furar o cache das
// fileiras antigas "até", que misturavam faixas.
const CATALOG_BANDS = [
  { id: 'livre-v2', name: 'Livre', cert: 'L', mode: 'exact' },
  { id: '10-v2', name: '10 anos', cert: '10', mode: 'exact' },
  { id: '12-v2', name: '12 anos', cert: '12', mode: 'exact' },
  { id: '14-v2', name: '14 anos', cert: '14', mode: 'exact' },
  { id: '16-v2', name: '16 anos', cert: '16', mode: 'exact' },
  { id: '18-v2', name: '18 anos', cert: '18', mode: 'exact' }
];

// Ids antigos das fileiras por idade (antes da faixa exata) continuam
// respondendo, já com o filtro novo, para instalações antigas não quebrarem.
const LEGACY_BAND_IDS = {
  'classificacao-livre': 'L',
  'classificacao-ate-10': '10',
  'classificacao-ate-12': '12',
  'classificacao-ate-14': '14',
  'classificacao-ate-16': '16',
  'classificacao-18': '18'
};


// Fileira especial que muda com a época do ano.
function currentSpecial(now = new Date()) {
  const month = now.getMonth() + 1;
  const day = now.getDate();
  if (month === 12 || (month === 11 && day >= 15) || (month === 1 && day <= 6)) {
    return { name: 'Filmes · Especial de Natal', keywords: ['christmas', 'christmas movie'] };
  }
  if (month === 10 && day <= 12) {
    return { name: 'Filmes · Dia das Crianças', kids: true };
  }
  if (month === 10) {
    return { name: 'Filmes · Especial Halloween', keywords: ['halloween'] };
  }
  if (month === 5) {
    return { name: 'Filmes · Dia das Mães', keywords: ['mother', 'motherhood'] };
  }
  if (month === 8) {
    return { name: 'Filmes · Dia dos Pais', keywords: ['father', 'fatherhood'] };
  }
  return { name: 'Filmes · Para Ver em Família', kids: true };
}

const SAGAS = {
  'classificacao-saga-harry-potter': { name: 'Harry Potter', query: 'Harry Potter' },
  'classificacao-saga-senhor-dos-aneis': { name: 'O Senhor dos Anéis', query: 'The Lord of the Rings' },
  'classificacao-saga-velozes': { name: 'Velozes e Furiosos', query: 'Fast & Furious' },
  'classificacao-saga-john-wick': { name: 'John Wick', query: 'John Wick' },
  'classificacao-saga-matrix': { name: 'Matrix', query: 'The Matrix' },
  'classificacao-saga-jurassic': { name: 'Jurassic Park', query: 'Jurassic Park' },
  'classificacao-saga-star-wars': { name: 'Star Wars', query: 'Star Wars' },
  'classificacao-saga-marvel-vingadores': { name: 'Vingadores (Marvel)', query: 'The Avengers' },
  'classificacao-saga-homem-aranha': { name: 'Homem-Aranha', query: 'Spider-Man' },
  'classificacao-saga-batman': { name: 'Batman', query: 'Batman' },
  'classificacao-saga-x-men': { name: 'X-Men', query: 'X-Men' },
  'classificacao-saga-de-volta-futuro': { name: 'De Volta para o Futuro', query: 'Back to the Future' },
  'classificacao-saga-missao-impossivel': { name: 'Missão Impossível', query: 'Mission: Impossible' },
  'classificacao-saga-007-james-bond': { name: '007 James Bond', query: 'James Bond' },
  'classificacao-saga-piratas-caribe': { name: 'Piratas do Caribe', query: 'Pirates of the Caribbean' },
  'classificacao-saga-jogos-vorazes': { name: 'Jogos Vorazes', query: 'The Hunger Games' },
  'classificacao-saga-crepusculo': { name: 'Crepúsculo', query: 'The Twilight Saga' },
  'classificacao-saga-shrek': { name: 'Shrek', query: 'Shrek' },
  'classificacao-saga-toy-story': { name: 'Toy Story', query: 'Toy Story' },
  'classificacao-saga-procurando-nemo': { name: 'Procurando Nemo', query: 'Finding Nemo' },
  'classificacao-saga-meu-malvado-favorito': { name: 'Meu Malvado Favorito', query: 'Despicable Me' },
  'classificacao-saga-kung-fu-panda': { name: 'Kung Fu Panda', query: 'Kung Fu Panda' },
  'classificacao-saga-madagascar': { name: 'Madagascar', query: 'Madagascar' },
  'classificacao-saga-era-do-gelo': { name: 'A Era do Gelo', query: 'Ice Age' },
  'classificacao-saga-resident-evil': { name: 'Resident Evil', query: 'Resident Evil' },
  'classificacao-saga-invocacao-do-mal': { name: 'Invocação do Mal', query: 'The Conjuring' },
  'classificacao-saga-panico-v3': { name: 'Pânico', query: 'Scream Collection' },
  'classificacao-saga-halloween': { name: 'Halloween', query: 'Halloween' },
  'classificacao-saga-sexta-feira-13': { name: 'Sexta-Feira 13', query: 'Sexta-Feira 13' },
  'classificacao-saga-a-hora-do-pesadelo': { name: 'A Hora do Pesadelo', query: 'A Nightmare on Elm Street' },
  'classificacao-saga-jogos-mortais': { name: 'Jogos Mortais', query: 'Jogos Mortais' },
  'classificacao-saga-transformers': { name: 'Transformers', query: 'Transformers' },
  'classificacao-saga-planeta-dos-macacos': { name: 'Planeta dos Macacos', query: 'Planet of the Apes' },
  'classificacao-saga-mad-max': { name: 'Mad Max', query: 'Mad Max' },
  'classificacao-saga-alien': { name: 'Alien', query: 'Alien' },
  'classificacao-saga-predador': { name: 'Predador', query: 'Predator' },
  'classificacao-saga-exterminador-do-futuro': { name: 'O Exterminador do Futuro', query: 'The Terminator' },
  'classificacao-saga-rambo': { name: 'Rambo', query: 'Rambo' },
  'classificacao-saga-rocky-creed': { name: 'Rocky e Creed', query: 'Rocky' },
  'classificacao-saga-duro-de-matar': { name: 'Duro de Matar', query: 'Die Hard' },
  'classificacao-saga-maquina-mortifera': { name: 'Máquina Mortífera', query: 'Lethal Weapon' },
  'classificacao-saga-bad-boys': { name: 'Bad Boys', query: 'Bad Boys' },
  'classificacao-saga-rush-hour': { name: 'A Hora do Rush', query: 'Rush Hour' },
  'classificacao-saga-homens-de-preto': { name: 'Homens de Preto', query: 'Men in Black' },
  'classificacao-saga-caca-fantasmas': { name: 'Os Caça-Fantasmas', query: 'Ghostbusters' },
  'classificacao-saga-karate-kid': { name: 'Karatê Kid', query: 'The Karate Kid' },
  'classificacao-saga-de-pernas-pro-ar': { name: 'De Pernas pro Ar', query: 'De Pernas pro Ar' },
  'classificacao-saga-minha-mae-e-uma-peca': { name: 'Minha Mãe é uma Peça', query: 'Minha Mãe é uma Peça' },
  'classificacao-saga-tropa-de-elite': { name: 'Tropa de Elite', query: 'Tropa de Elite' }
};

// Política de ordenação dentro das fileiras (v4.44.0, sem fileiras novas):
// descoberta geral (idade exata, dublado, família, anime, fatos reais,
// cinema brasileiro, finalizadas, especial, cabe no tempo) = popularidade
// TMDB; eróticas = popularidade (v4.43.2); clássicos por década e
// coletâneas de gênero = fama (vote_count, estável); estreias = data de
// lançamento mais nova primeiro; novelas por emissora = popularidade sobre
// o mesmo acervo coletado; listas curadas (Sessão da Tarde, Cinema em Casa,
// novelas estrangeiras, sagas e gêneros na fileira) = ordem de curadoria,
// filmes de saga = cronológica; busca = relevância do TMDB. Ids das
// fileiras cuja ordem mudou foram versionados (-v2) para furar o cache de
// 12h; os ids antigos seguem respondendo como alias.
// Página de 100 (v4.48.0, TV/Nuvio 2026-12-26): a home da TV mostrava só
// 20 por fileira e parava — builds do Nuvio TV avançam skip em passos de
// 100 e/ou tratam página curta como fim, e a página seguinte fria (skip=20)
// estourava o timeout de ~30s do cliente sob carga, sem retry. Com 100 por
// página + pageSize declarado, rolar na home não depende de segunda
// requisição fria; skip=100/200 continua a paginação sem repetir nem pular.
const PAGE_SIZE = 100;

const manifest = {
  id: 'community.classificacao.detalhada.v3',
  version: '4.54.0',
  name: 'Classificação Indicativa Brasil',
  description: 'Catálogo com classificação indicativa brasileira e de outros países, veredito família, vale a pena, onde assistir no Brasil, fileiras por idade e dublado PT-BR com selo duplo de idade e DUB no pôster, filmes curtinhos que cabem no seu tempo, estreias no Brasil, busca com classificação, explicação detalhada da faixa, nota dos pais (violência, linguagem e sexo), sinal de dublagem PT-BR mais preciso, card aleatório me-surpreenda e sai-em-breve no streaming dentro de Coleções, temas de conteúdo traduzidos e link do guia de cenas. Este addon é apenas um catálogo: não contém, não hospeda e não transmite filmes ou séries.',
  resources: ['meta', 'catalog'],
  types: ['movie', 'series'],
  idPrefixes: ['tt', 'colecao:', 'genero:', 'colecao2:', 'genero2:', 'colecao3:', 'genero3:'],
  catalogs: [
    { type: 'series', id: 'classificacao-generos-v4', name: 'Filmes por Gênero (coletâneas)', extra: [{ name: 'skip' }] },
    ...['movie', 'series'].flatMap(type => CATALOG_BANDS.map(band => ({
      type,
      id: `classificacao-${band.id}`,
      name: `${type === 'movie' ? 'Filmes' : 'Séries'} · ${band.name} (BR)`,
      extra: [{ name: 'skip' }]
    }))),
    // Bloco erótico (só versão completa) ordenado por popularidade
    // provável do nicho, mais procuradas primeiro (pedido do Gerson
    // 2026-12-21): geral BR, explícitas, thriller e polêmicos (apelo
    // mainstream/curiosidade), amantes e séries, depois os nichos
    // clássicos/internacionais e o mais nichado por último.
    // Ids com "erotic" de propósito, para o filtro do manifesto
    // público e o 404 público excluírem as fileiras privadas.
    { type: 'movie', id: 'classificacao-eroticos-18-v12', name: 'Filmes · Eróticos 18+ (BR)', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-cenas-explicitas-erotic-18-v17', name: 'Filmes · Cenas Explícitas 18+', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-thriller-erotico-erotic-18-v10', name: 'Filmes · Thriller Erótico 18+', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-polemicos-erotic-18-v10', name: 'Filmes · Polêmicos de Sexo 18+', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-amantes-erotic-18-v10', name: 'Filmes · Amantes e Infidelidade 18+', extra: [{ name: 'skip' }] },
    { type: 'series', id: 'classificacao-eroticas-18-v11', name: 'Séries · Eróticas 18+ (BR)', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-comedia-erotica-internacional-erotic-18-v19', name: 'Filmes · Sexploitation Internacional 18+', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-europeu-erotic-18-v10', name: 'Filmes · Cinema Erótico Europeu 18+', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-pornochanchadas-erotic-18-v14', name: 'Filmes · Pornochanchadas 18+ (BR)', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-vampiros-eroticos-erotic-18-v12', name: 'Filmes · Vampiros Eróticos 18+', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-dublado-ptbr', name: 'Filmes · Dublado PT-BR', extra: [{ name: 'skip' }] },
    { type: 'series', id: 'classificacao-dublado-ptbr', name: 'Séries · Dublado PT-BR', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-dublado-familia-12-v3', name: 'Filmes · Dublado para Família (até 12 anos)', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-cabe-no-tempo', name: 'Filmes · Cabe no Meu Tempo (até 90 min)', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-estreias-brasil-v3', name: 'Filmes · Estreias no Brasil', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-busca', name: 'Busca com classificação (BR)', extra: [{ name: 'search', isRequired: true }] },
    { type: 'series', id: 'classificacao-busca', name: 'Busca com classificação (BR)', extra: [{ name: 'search', isRequired: true }] },
    { type: 'movie', id: 'classificacao-cinema-brasileiro', name: 'Filmes · Cinema Brasileiro', extra: [{ name: 'skip' }] },
    { type: 'series', id: 'classificacao-series-finalizadas', name: 'Séries · Finalizadas', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-especial', name: currentSpecial().name, extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-sessao-da-tarde-v2', name: 'Filmes · Sessão da Tarde', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-cinema-em-casa-v4', name: 'Filmes · Cinema em Casa', extra: [{ name: 'skip' }] },
    { type: 'series', id: 'classificacao-colecoes-v3', name: 'Coleções de Filmes (sagas completas)', extra: [{ name: 'skip' }] },
    { type: 'series', id: 'classificacao-novelas-estrangeiras-dubladas', name: 'Séries · Novelas Estrangeiras Dubladas', extra: [{ name: 'skip' }] },
    { type: 'series', id: 'classificacao-novelas-globo-v3', name: 'Séries · Novelas da Globo', extra: [{ name: 'skip' }] },
    { type: 'series', id: 'classificacao-novelas-sbt-v2', name: 'Séries · Novelas do SBT', extra: [{ name: 'skip' }] },
    { type: 'series', id: 'classificacao-novelas-record-v2', name: 'Séries · Novelas da Record', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-anime-dublado', name: 'Filmes · Anime Dublado PT-BR', extra: [{ name: 'skip' }] },
    { type: 'series', id: 'classificacao-anime-dublado', name: 'Séries · Anime Dublado PT-BR', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-fatos-reais', name: 'Filmes · Baseado em Fatos Reais', extra: [{ name: 'skip' }] },
    { type: 'series', id: 'classificacao-fatos-reais', name: 'Séries · Baseado em Fatos Reais', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-classicos-70-v2', name: 'Filmes · Clássicos Anos 70', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-classicos-80-v2', name: 'Filmes · Clássicos Anos 80', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-classicos-90-v2', name: 'Filmes · Clássicos Anos 90', extra: [{ name: 'skip' }] },
    { type: 'movie', id: 'classificacao-classicos-2000-v2', name: 'Filmes · Clássicos Anos 2000', extra: [{ name: 'skip' }] },
    { type: 'series', id: 'classificacao-tv-globinho', name: 'Séries · TV Globinho (desenhos)', extra: [{ name: 'skip' }] },
    { type: 'series', id: 'classificacao-bom-dia-e-companhia', name: 'Séries · Bom Dia e Companhia (desenhos)', extra: [{ name: 'skip' }] },
  ],
  logo: 'https://classificacao-stremio.vercel.app/logo.svg',
  background: 'https://classificacao-stremio.vercel.app/logo.svg',
  behaviorHints: { configurable: true, configurationRequired: false }
};

for (const catalog of manifest.catalogs) {
  if ((catalog.extra || []).some(e => e.name === 'skip')) {
    catalog.pageSize = PAGE_SIZE;
    // v4.48.2: ids novos (-p100) furam TODAS as cópias velhas de 20 —
    // cache regional da Cloudflare servindo STALE e cache HTTP da TV
    // (max-age=3600 + stale-while-revalidate=7d) mantinham a página
    // antiga mesmo após a v4.48.1 e reinstalação. O handler tira o
    // sufixo antes de montar, então cache/estado da origem são os
    // mesmos dos ids antigos (sem rebuild frio por fileira).
    catalog.id += '-p100';
  }
}

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#241447"/><stop offset="1" stop-color="#0e0a24"/>
</linearGradient></defs>
<rect width="512" height="512" rx="96" fill="url(#g)"/>
<circle cx="256" cy="205" r="118" fill="none" stroke="#ffffff" stroke-opacity="0.25" stroke-width="6"/>
<polygon points="228,150 228,260 322,205" fill="#ffffff"/>
<text x="256" y="395" font-family="Arial, Helvetica, sans-serif" font-size="72" font-weight="bold" fill="#ffffff" text-anchor="middle" letter-spacing="6">BR</text>
<g font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="bold" text-anchor="middle">
<rect x="56" y="425" width="58" height="48" rx="10" fill="#00a651"/><text x="85" y="458" fill="#ffffff">L</text>
<rect x="124" y="425" width="58" height="48" rx="10" fill="#0095d9"/><text x="153" y="458" fill="#ffffff">10</text>
<rect x="192" y="425" width="58" height="48" rx="10" fill="#f7941e"/><text x="221" y="458" fill="#ffffff">12</text>
<rect x="260" y="425" width="58" height="48" rx="10" fill="#ed1c24"/><text x="289" y="458" fill="#ffffff">14</text>
<rect x="328" y="425" width="58" height="48" rx="10" fill="#111111" stroke="#ffffff" stroke-opacity="0.4"/><text x="357" y="458" fill="#ffffff">16</text>
<rect x="396" y="425" width="58" height="48" rx="10" fill="#111111" stroke="#ed1c24" stroke-width="3"/><text x="425" y="458" fill="#ffffff">18</text>
</g></svg>`;

class UpstreamError extends Error {}

// Versão pública para listagem na comunidade: mesmas fileiras, sem as eróticas.
const manifestPublic = {
  ...manifest,
  id: 'community.classificacao.detalhada.publico',
  catalogs: manifest.catalogs.filter(catalog => !catalog.id.includes('erotic'))
};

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

// Cache em memória das respostas JSON externas (TMDB/Cinemeta) + dedupe de
// pedidos simultâneos idênticos: corta CPU e chamadas repetidas quando o
// CDN da Vercel erra (miss) em regiões diferentes e vários catálogos pedem
// a mesma página do TMDB. Só vale para a rede real — fetch injetado (testes)
// nunca é cacheado. A chave nunca guarda a api_key.
const jsonCache = new Map();
function cacheTouch(map, key) { const v = map.get(key); if (v !== undefined) { map.delete(key); map.set(key, v); } return v; }
const jsonInFlight = new Map();
const JSON_CACHE_MAX = 400;

function jsonCacheTtl(url) {
  if (url.includes('v3-cinemeta.strem.io')) return 24 * 60 * 60 * 1000;
  if (/\/(discover|search|trending)\//.test(url)) return 6 * 60 * 60 * 1000;
  if (/\/(find|collection|keyword)(\/|\?)/.test(url) || url.includes('/search/keyword')) return 7 * 24 * 60 * 60 * 1000;
  // Detalhe de título já fica no detailCache enxuto; duplicar no
  // jsonCache estourava a memória da instância free.
  if (/\/(movie|tv)\/\d+/.test(url)) return 0;
  return 0;
}

const UPSTREAM_MAX_CONCURRENT = 24;
let upstreamActive = 0;
const upstreamWaiters = [];
function acquireUpstreamSlot() {
  if (upstreamActive < UPSTREAM_MAX_CONCURRENT) { upstreamActive++; return Promise.resolve(); }
  return new Promise(resolve => upstreamWaiters.push(resolve));
}
function releaseUpstreamSlot() {
  const next = upstreamWaiters.shift();
  if (next) next(); else upstreamActive--;
}

async function jsonFetch(url, fetchImpl = fetch, forceRefresh = false) {
  const ttl = fetchImpl === fetch ? jsonCacheTtl(String(url)) : 0;
  const cacheKey = ttl ? String(url).replace(/([?&])api_key=[^&]+/, '$1') : '';
  if (ttl) {
    const cached = cacheTouch(jsonCache, cacheKey);
    if (!forceRefresh && cached && Date.now() - cached.at < ttl) return cached.value;
    const pending = jsonInFlight.get(cacheKey);
    if (pending && !cached) return pending;
    // SWR (v4.52.0): cópia vencida mas recente serve na hora e revalida
    // em segundo plano — fileira não espera o TMDB só porque o cache
    // de 6h virou. Janela velha = 4x o TTL; depois disso, espera.
    if (!forceRefresh && cached && Date.now() - cached.at < ttl * 4) {
      if (!pending) jsonFetch(url, fetchImpl, true).catch(() => {});
      return cached.value;
    }
  }
  const request = (async () => {
    // Limite global de chamadas simultâneas ao TMDB/Cinemeta: sem CDN na
    // frente (ex.: Render free, instância única), dezenas de fileiras
    // abrindo juntas disparavam centenas de pedidos e saturavam tudo.
    await acquireUpstreamSlot();
    try {
      for (let attempt = 0; ; attempt++) {
        const response = await fetchImpl(url, { signal: AbortSignal.timeout(4500) });
        if (response.ok) return await response.json();
        // TMDB limita rajadas (429): espera curta e tenta de novo uma vez,
        // em vez de derrubar a fileira inteira com 502.
        if ((response.status === 429 || response.status >= 500) && attempt < 2) {
          const retryAfter = Math.min(Number(response.headers?.get?.('retry-after')) || (attempt + 1), 3);
          await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
          continue;
        }
        throw new UpstreamError(`Serviço externo retornou HTTP ${response.status}`);
      }
    } finally { releaseUpstreamSlot(); }
  })();
  if (ttl) {
    jsonInFlight.set(cacheKey, request);
    request.then(value => {
      if (jsonCache.size >= JSON_CACHE_MAX) jsonCache.delete(jsonCache.keys().next().value);
      jsonCache.set(cacheKey, { at: Date.now(), value });
    }).catch(() => {}).finally(() => jsonInFlight.delete(cacheKey));
  }
  return request;
}

function tmdbUrl(path, key, extra = {}) {
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  url.searchParams.set('api_key', key);
  for (const [name, value] of Object.entries(extra)) url.searchParams.set(name, value);
  return url.toString();
}

// Normaliza a faixa brasileira para o selo usado no pôster: "Livre"/"L"
// viram "L"; "12 ANOS"/"12+" viram "12". Formato desconhecido vira ''.
function normalizeCert(raw) {
  const value = String(raw || '').trim().toUpperCase();
  if (value === 'L' || value === 'LIVRE' || value === '0') return 'L';
  const match = value.match(/^(6|10|12|14|16|18)(\s*ANOS|\+)?$/);
  return match ? match[1] : '';
}

function certificate(data, type) {
  if (type === 'movie') {
    const entries = data.release_dates?.results?.find(x => x.iso_3166_1 === 'BR')?.release_dates || [];
    const raw = entries.find(x => typeof x.certification === 'string' && x.certification.trim())?.certification || '';
    return normalizeCert(raw);
  }
  return normalizeCert(data.content_ratings?.results?.find(x => x.iso_3166_1 === 'BR')?.rating || '');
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

const BAND_EMOJI = { L: '🟢', 6: '🔵', 10: '🟡', 12: '🟠', 14: '🔴', 16: '⚫', 18: '🔞' };

// Temas que pedem atenção redobrada no veredito, mesmo em faixa baixa.
const HEAVY_THEMES = ['gore (sangue e mutilação)', 'violência brutal', 'violência gráfica', 'tortura', 'estupro/violência sexual', 'violência sexual', 'abuso infantil', 'suicídio', 'autoagressão'];

// Veredito família derivado só de dados reais: faixa brasileira oficial e
// temas de conteúdo da comunidade. Não inventa cena nem motivo.
function familyVerdict(cert, themes = []) {
  const heavy = themes.filter(theme => HEAVY_THEMES.includes(theme));
  const attention = heavy.length ? ` Atenção aos temas: ${heavy.join(', ')}.` : '';
  if (cert === 'L' || cert === '6') return `👨‍👩‍👧‍👦 Veredito família: tranquilo para ver com crianças (faixa ${cert === 'L' ? 'Livre' : '6 anos'}).${attention}`;
  if (cert === '10') return `👨‍👩‍👧‍👦 Veredito família: bom para crianças maiores, acompanhadas (faixa 10 anos).${attention}`;
  if (cert === '12') return `👨‍👩‍👧‍👦 Veredito família: para pré-adolescentes em diante; crianças pequenas podem se assustar ou não entender (faixa 12 anos).${attention}`;
  if (cert === '14' || cert === '16') return `👨‍👩‍👧‍👦 Veredito família: não é para crianças — adolescentes mais velhos e adultos (faixa ${cert} anos).${attention}`;
  if (cert === '18') return `👨‍👩‍👧‍👦 Veredito família: somente adultos (faixa 18 anos).${attention}`;
  return `👨‍👩‍👧‍👦 Veredito família: sem faixa brasileira informada — confira os temas de conteúdo antes de ver com crianças.${attention}`;
}

// Onde assistir no Brasil (dados TMDB/JustWatch): streaming, grátis com
// anúncios, aluguel e compra. Pode mudar sem aviso das plataformas.
function watchProvidersBR(data) {
  const br = data['watch/providers']?.results?.BR;
  if (!br) return [];
  const names = list => [...new Set((list || []).map(p => p.provider_name).filter(Boolean))];
  const streaming = names([...(br.flatrate || []), ...(br.free || []), ...(br.ads || [])]);
  const rentBuy = names([...(br.rent || []), ...(br.buy || [])]).filter(name => !streaming.includes(name));
  const lines = [];
  if (streaming.length) lines.push(`📺 Onde assistir no Brasil (streaming): ${streaming.slice(0, 8).join(', ')}.`);
  if (rentBuy.length) lines.push(`🛒 Alugar/comprar no Brasil: ${rentBuy.slice(0, 8).join(', ')}.`);
  return lines;
}

function formatRuntime(minutes) {
  if (!minutes || minutes <= 0) return '';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours}h${rest ? String(rest).padStart(2, '0') : ''}` : `${rest} min`;
}

// Ficha rápida com dados reais do TMDB: nota, votos, duração/temporadas.
function quickFacts(data, type) {
  const parts = [];
  if (data.vote_average > 0) {
    const rating = data.vote_average.toFixed(1).replace('.', ',');
    const votes = data.vote_count ? ` (${data.vote_count.toLocaleString('pt-BR')} votos)` : '';
    parts.push(`⭐ Nota TMDB: ${rating}/10${votes}`);
  }
  if (type === 'movie' && data.runtime) parts.push(`⏱️ Duração: ${formatRuntime(data.runtime)}`);
  if (type === 'series' && data.number_of_seasons) {
    parts.push(`📺 ${data.number_of_seasons} temporada${data.number_of_seasons > 1 ? 's' : ''}${data.number_of_episodes ? ` · ${data.number_of_episodes} episódios` : ''}`);
  }
  return parts.length ? parts.join(' · ') + '.' : '';
}

// "Vale a pena?" derivado só de dados reais: nota/votos do TMDB, duração ou
// temporadas e faixa brasileira. Não é crítica nem promessa de qualidade.
function worthItVerdict(data, type, cert) {
  const rating = Number(data.vote_average) || 0;
  const votes = Number(data.vote_count) || 0;
  if (!rating || votes < 20) return '🤔 Vale a pena? Ainda sem nota suficiente no TMDB para opinar — confira a sinopse e os temas de conteúdo.';
  const ratingText = rating.toFixed(1).replace('.', ',');
  let verdict;
  if (rating >= 7.5) verdict = 'vale muito a sessão';
  else if (rating >= 7) verdict = 'vale a sessão';
  else if (rating >= 6) verdict = 'só pra quem já gosta do gênero ou do tema';
  else verdict = 'nota baixa — só por curiosidade ou se você já é fã';
  const notes = [`nota ${ratingText}/10 no TMDB`];
  if (type === 'movie' && data.runtime) {
    notes.push(`duração de ${formatRuntime(data.runtime)}`);
    if (data.runtime <= 90 && rating >= 6) verdict += ', e cabe numa sentada só';
    if (data.runtime > 150) verdict += ', mas reserve tempo: é filme longo';
  }
  if (type === 'series' && data.number_of_seasons) {
    notes.push(`${data.number_of_seasons} temporada${data.number_of_seasons > 1 ? 's' : ''}`);
    if (data.number_of_seasons === 1 && rating >= 6) verdict += ', e é maratona curta';
    if (data.number_of_seasons >= 5) verdict += ', mas é compromisso longo';
  }
  if (['L', '6', '10', '12'].includes(cert) && rating >= 7) verdict += ' em família';
  if (cert === '18') notes.push('faixa 18 anos, só adultos');
  else if (cert) notes.push(`faixa ${cert === 'L' ? 'Livre' : cert + ' anos'}`);
  return `🤔 Vale a pena? ${verdict.charAt(0).toUpperCase() + verdict.slice(1)} (pela ${notes.join(', ')}).`;
}


// Nota dos pais (v4.54.0, pick 5 do Gerson): violência, linguagem e
// sexo/nudez em 0-5, estimados da faixa BR oficial + temas TMDB +
// descritores oficiais quando existem. NÃO é cena a cena (isso só o
// Guia para Pais do IMDb, linkado logo abaixo) — dito na própria linha
// para ninguém tomar a estimativa como medição.
function parentsGuide(cert, themes = [], descriptors = []) {
  const base = { L: [0, 0, 0], 6: [1, 0, 0], 10: [1, 1, 0], 12: [2, 2, 1], 14: [3, 3, 2], 16: [4, 4, 3], 18: [5, 5, 5] }[cert] || [0, 0, 0];
  let [violence, language, sex] = base;
  const bump = (kind, level) => {
    if (kind === 'v') violence = Math.max(violence, level);
    if (kind === 'l') language = Math.max(language, level);
    if (kind === 's') sex = Math.max(sex, level);
  };
  for (const theme of themes) {
    if (['violência', 'assassinato', 'mortes violentas', 'sangue', 'crime'].includes(theme)) bump('v', 3);
    if (['violência brutal', 'violência gráfica', 'tortura', 'violência doméstica'].includes(theme)) bump('v', 4);
    if (['gore (sangue e mutilação)', 'estupro/violência sexual', 'violência sexual', 'abuso infantil'].includes(theme)) { bump('v', 5); if (theme !== 'gore (sangue e mutilação)') bump('s', 5); }
    if (theme === 'palavrões') bump('l', 3);
    if (theme === 'linguagem forte') bump('l', 4);
    if (['nudez', 'nudez feminina', 'nudez masculina', 'erotismo', 'prostituição'].includes(theme)) bump('s', 3);
    if (['sexo', 'cena de sexo', 'conteúdo sexual'].includes(theme)) bump('s', 4);
  }
  const desc = descriptors.join(' ').toLowerCase();
  if (/violência extrema|violência forte/.test(desc)) bump('v', 5);
  else if (/violência/.test(desc)) bump('v', 3);
  if (/linguagem/.test(desc)) bump('l', 3);
  if (/sexo|conteúdo sexual|nudez/.test(desc)) bump('s', 4);
  const dots = n => '●'.repeat(n) + '○'.repeat(5 - n);
  const semFaixa = cert ? '' : ' (sem faixa BR: só pelos temas)';
  return `👪 Nota dos pais (estimativa pela faixa BR + temas TMDB, não é cena a cena)${semFaixa}: Violência ${dots(violence)} ${violence}/5 · Linguagem ${dots(language)} ${language}/5 · Sexo/nudez ${dots(sex)} ${sex}/5.`;
}

function formatDateBR(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

// Sai em breve (v4.54.0, pick 7): data futura de lançamento digital/TV
// no Brasil (release_dates BR tipo 4=digital, 6=TV) ou próximo episódio
// de série. Só afirma o que a fonte traz; sem data futura, sem linha.
function upcomingBR(data, type, today = new Date().toISOString().slice(0, 10)) {
  if (type === 'movie') {
    const entries = data.release_dates?.results?.find(x => x.iso_3166_1 === 'BR')?.release_dates || [];
    const future = entries
      .filter(e => [4, 6].includes(e.type) && String(e.release_date || '').slice(0, 10) > today)
      .sort((a, b) => String(a.release_date).localeCompare(String(b.release_date)))[0];
    if (future) return `📅 Sai em breve no Brasil: ${future.type === 4 ? 'lançamento digital/streaming' : 'estreia na TV'} em ${formatDateBR(future.release_date)} (data do TMDB, pode mudar).`;
    return '';
  }
  const next = data.next_episode_to_air?.air_date;
  if (next && next > today) return `📅 Sai em breve: próximo episódio em ${formatDateBR(next)} (data do TMDB, pode mudar).`;
  if (data.first_air_date && data.first_air_date > today) return `📅 Sai em breve: estreia em ${formatDateBR(data.first_air_date)} (data do TMDB, pode mudar).`;
  return '';
}

function classificationBlock(cert, descriptors, themes, imdbId, world = [], extras = {}) {
  const lines = [];
  const band = BAND_INFO[cert];
  if (band) {
    lines.push(`${BAND_EMOJI[cert] || '🎬'} Classificação indicativa (Brasil): ${cert === 'L' ? 'Livre' : cert + ' anos'} — ${band.label}.`);
    if (descriptors.length) {
      lines.push(`Motivo oficial (descritores): ${descriptors.join(', ')}.`);
    }
    lines.push(`O que essa faixa pode conter: ${band.detail}`);
  } else {
    lines.push('🎬 Classificação indicativa (Brasil): não informada no TMDB para este título.');
  }
  if (world.length) {
    lines.push(`🌍 Classificação em outros países: ${world.join(' · ')}.`);
  }
  if (themes.length) {
    lines.push(`Temas de conteúdo (etiquetas da comunidade TMDB, não é o motivo oficial): ${themes.join(', ')}.`);
  }
  lines.push(familyVerdict(cert, themes));
  lines.push(parentsGuide(cert, themes, descriptors));
  if (extras.dubbed) lines.push(extras.dubbed);
  if (extras.upcoming) lines.push(extras.upcoming);
  if (extras.worthIt) lines.push(extras.worthIt);
  if (extras.facts) lines.push(extras.facts);
  for (const line of extras.providers || []) lines.push(line);
  lines.push(`Cenas descritas uma a uma (Guia para Pais do IMDb, em inglês): https://www.imdb.com/title/${imdbId}/parentalguide`);
  return lines.join('\n');
}

async function getMeta(type, id, key, fetchImpl = fetch) {
  if (!key) throw new Error('TMDB_API_KEY não configurada');
  const find = await jsonFetch(tmdbUrl(`/find/${id}`, key, { external_source: 'imdb_id', language: 'pt-BR' }), fetchImpl);
  const tmdbId = (type === 'movie' ? find.movie_results : find.tv_results)?.[0]?.id;
  if (!tmdbId) return null;
  const kind = type === 'movie' ? 'movie' : 'tv';
  const append = type === 'movie' ? 'release_dates,keywords,watch/providers,translations' : 'content_ratings,keywords,watch/providers,translations';
  const [data, cinemeta] = await Promise.all([
    jsonFetch(tmdbUrl(`/${kind}/${tmdbId}`, key, { language: 'pt-BR', append_to_response: append }), fetchImpl),
    jsonFetch(`https://v3-cinemeta.strem.io/meta/${type}/${id}.json`, fetchImpl).catch(() => null)
  ]);
  const base = cinemeta?.meta && typeof cinemeta.meta === 'object' ? cinemeta.meta : {};
  if (type === 'series' && !Array.isArray(base.videos)) {
    throw new UpstreamError('Episódios indisponíveis no Cinemeta');
  }
  const cert = certificate(data, type).toUpperCase();
  const block = classificationBlock(cert, officialDescriptors(data, type), contentThemes(data), id, worldRatings(data, type), {
    worthIt: worthItVerdict(data, type, cert),
    facts: quickFacts(data, type),
    providers: watchProvidersBR(data),
    dubbed: dubbedLine(data),
    upcoming: upcomingBR(data, type)
  });
  const description = [block, data.overview || base.description || ''].filter(Boolean).join('\n\n');
  const meta = {
    ...base,
    id,
    type,
    name: data.title || data.name || base.name || id,
    description,
    genres: data.genres?.map(g => g.name).filter(Boolean) || base.genres || [],
    certification: cert || undefined
  };
  if (data.poster_path) meta.poster = `https://image.tmdb.org/t/p/w342${data.poster_path}`;
  if (data.backdrop_path) meta.background = `https://image.tmdb.org/t/p/w1280${data.backdrop_path}`;
  const date = data.release_date || data.first_air_date;
  if (date) meta.releaseInfo = date.slice(0, 4);
  if (type === 'movie' && data.runtime) meta.runtime = `${data.runtime} min`;
  return meta;
}

// Cores oficiais aproximadas dos símbolos da Classificação Indicativa.
const BADGE_COLORS = {
  L: { bg: '#009444', fg: '#ffffff' },
  6: { bg: '#0072bc', fg: '#ffffff' },
  10: { bg: '#ffd200', fg: '#000000' },
  12: { bg: '#f7941e', fg: '#ffffff' },
  14: { bg: '#ed1c24', fg: '#ffffff' },
  16: { bg: '#000000', fg: '#ffffff' },
  18: { bg: '#000000', fg: '#ffffff', border: '#ed1c24' }
};

// Dígitos desenhados como vetor: o servidor não tem fontes instaladas,
// então <text> viraria quadradinhos vazios no selo.
const GLYPHS = {
  '0': '<ellipse cx="30" cy="45" rx="23" ry="39"/>',
  '1': '<path d="M18 22 L34 6 V84 M16 84 H52"/>',
  '2': '<path d="M9 26 Q9 6 30 6 Q51 6 51 26 Q51 44 9 84 H52"/>',
  '4': '<path d="M38 84 V6 L8 58 H54"/>',
  '6': '<path d="M47 18 Q30 3 18 22 Q7 40 8 61 Q9 85 30 85 Q51 85 51 64 Q51 43 30 43 Q14 43 8 58"/>',
  '8': '<ellipse cx="30" cy="26" rx="17" ry="20"/><ellipse cx="30" cy="64" rx="21" ry="21"/>',
  'L': '<path d="M15 6 V84 H50"/>',
  'D': '<path d="M15 6 V84 M15 6 H32 Q52 6 52 45 Q52 84 32 84 H15"/>',
  'U': '<path d="M12 6 V58 Q12 84 30 84 Q48 84 48 58 V6"/>',
  'B': '<path d="M15 6 V84 M15 6 H34 Q50 6 50 24 Q50 42 34 42 H15 M34 42 Q52 42 52 63 Q52 84 34 84 H15"/>'
};

function badgeSvg(cert, size = 92) {
  const color = BADGE_COLORS[cert] || BADGE_COLORS[18];
  const label = cert === 'L' ? 'L' : String(cert);
  const chars = [...label];
  const glyphW = 60;
  const glyphH = 90;
  const gap = 12;
  const totalW = chars.length * glyphW + (chars.length - 1) * gap;
  const scale = Math.min((size * 0.78) / totalW, (size * 0.78) / glyphH);
  const offsetX = (size - totalW * scale) / 2;
  const offsetY = (size - glyphH * scale) / 2;
  const glyphs = chars.map((char, i) =>
    `<g transform="translate(${offsetX + i * (glyphW + gap) * scale} ${offsetY}) scale(${scale})" fill="none" stroke="${color.fg}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[char] || ''}</g>`
  ).join('');
  const border = color.border
    ? `<rect x="3" y="3" width="${size - 6}" height="${size - 6}" rx="10" fill="none" stroke="${color.border}" stroke-width="6"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">`
    + `<rect width="${size}" height="${size}" rx="12" fill="${color.bg}"/>${border}${glyphs}</svg>`;
}

// Selo DUB: mesmo desenho vetorial do selo de idade (servidor sem fontes).
function dubBadgeSvg(width, height) {
  const label = 'DUB';
  const glyphW = 60;
  const glyphH = 90;
  const gap = 10;
  const totalW = label.length * glyphW + (label.length - 1) * gap;
  const scale = Math.min((width * 0.82) / totalW, (height * 0.72) / glyphH);
  const offsetX = (width - totalW * scale) / 2;
  const offsetY = (height - glyphH * scale) / 2;
  const glyphs = [...label].map((char, i) =>
    `<g transform="translate(${offsetX + i * (glyphW + gap) * scale} ${offsetY}) scale(${scale})" fill="none" stroke="#ffffff" stroke-width="14" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[char]}</g>`
  ).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`
    + `<rect width="${width}" height="${height}" rx="${Math.round(height / 2)}" fill="#0072bc"/>${glyphs}</svg>`;
}

async function compositePoster(imageBuffer, cert, dubbed = false) {
  const sharp = require('sharp');
  const image = sharp(imageBuffer);
  const { width = 500, height = 750 } = await image.metadata();
  const badgeSize = Math.max(44, Math.round(width * 0.22));
  const layers = [];
  if (cert) layers.push({ input: Buffer.from(badgeSvg(cert, badgeSize)), left: 10, top: Math.max(0, height - badgeSize - 10) });
  if (dubbed) {
    const dubW = Math.max(62, Math.round(width * 0.34));
    const dubH = Math.max(28, Math.round(badgeSize * 0.55));
    layers.push({ input: Buffer.from(dubBadgeSvg(dubW, dubH)), left: Math.max(0, width - dubW - 10), top: Math.max(0, height - dubH - 10) });
  }
  return image.composite(layers).jpeg({ quality: 82 }).toBuffer();
}

// Sinal de dublagem já usado nas fileiras Dublado: streaming (flatrate) no
// Brasil + tradução PT-BR cadastrada no TMDB. Título brasileiro (idioma
// original pt) não ganha DUB: o áudio dele já é o original.
// v4.54.0 (pick 4, selo mais preciso): tradução PT-BR precisa ter
// conteúdo de verdade (título/sinopse/tagline cadastrados — entrada
// vazia no TMDB não prova versão brasileira) E o título precisa estar
// em streaming no Brasil (assinatura, grátis ou com anúncios; aluguel/
// compra sozinhos não contam, porque nem sempre trazem dublagem).
// Teto honesto: o TMDB não lista faixas de áudio, então continua sendo
// sinal forte, não garantia — dito na linha de dublagem do meta.
function dubbedSignal(detail) {
  if (!detail || detail.original_language === 'pt') return false;
  const hasTranslation = (detail.translations?.translations || []).some(t =>
    t.iso_639_1 === 'pt' && t.iso_3166_1 === 'BR'
    && (t._hasData || t.data?.title || t.data?.name || t.data?.overview || t.data?.tagline));
  const br = detail['watch/providers']?.results?.BR || {};
  const hasStreamingBR = [...(br.flatrate || []), ...(br.free || []), ...(br.ads || [])].length > 0;
  return hasTranslation && hasStreamingBR;
}

function dubbedLine(detail) {
  if (detail?.original_language === 'pt') return '🔊 Áudio: original em português — por isso não leva o selo DUB.';
  if (dubbedSignal(detail)) return '🔊 Dublagem PT-BR: sinal forte (streaming no Brasil + versão PT-BR cadastrada no TMDB). O TMDB não lista faixas de áudio, então confira no player.';
  return '🔊 Dublagem PT-BR: sem confirmação no TMDB (streaming no Brasil e versão PT-BR não aparecem juntos para este título).';
}

function posterUrl(origin, cert, dubbed, posterPath) {
  if (!cert && !dubbed) return `https://image.tmdb.org/t/p/w185${posterPath}`;
  const badge = cert ? (dubbed ? `${cert}-dub` : cert) : 'dub';
  return `${origin}/poster/${badge}/w185${posterPath}`;
}

// Thumbnail de coletânea (gênero/saga) para TV, modelo limpo pedido pelo
// usuário (foto do card de coleção do cliente): imagem horizontal nítida
// do filme (backdrop), sem pôster embutido, sem borrão e sem clarear demais.
// Só os selos de idade/DUB nos cantos inferiores. O véu/texto que o cliente
// põe sobre "episódios" não é controlável pelo addon; a limpeza vem de não
// mandar overview nem data no vídeo (ver collectionVideos).
async function compositeThumbnail(posterBuffer, backdropBuffer, cert, dubbed = false) {
  const sharp = require('sharp');
  const W = 780, H = 439;
  const source = backdropBuffer || posterBuffer;
  const layers = [];
  if (cert) layers.push({ input: Buffer.from(badgeSvg(cert, 64)), left: 14, top: H - 78 });
  if (dubbed) layers.push({ input: Buffer.from(dubBadgeSvg(96, 44)), left: W - 110, top: H - 58 });
  return sharp(source)
    .resize(W, H, { fit: 'cover' })
    .modulate({ brightness: 1.04, saturation: 1.06 })
    .composite(layers)
    .jpeg({ quality: 82 }).toBuffer();
}

// URL da thumbnail horizontal a partir do meta do filme (pôster selado +
// backdrop). Sem backdrop ou sem pôster reconhecível, volta o pôster mesmo.
function collectionThumbnail(film) {
  if (film?.thumbLandscape) return film.thumbLandscape;
  const poster = film?.poster || '';
  const backdropFile = (film?.background || '').match(/\/([\w.-]+\.jpg)$/)?.[1];
  const sealed = poster.match(/^(https?:\/\/[^/]+)\/poster\/(L|6|10|12|14|16|18|dub)(?:-(dub))?\/(?:w185|w342)\/([\w.-]+\.jpg)$/);
  if (sealed && backdropFile) {
    const badge = sealed[3] ? `${sealed[2]}-dub` : sealed[2];
    return `${sealed[1]}/thumb2/${badge}/${sealed[4]}/${backdropFile}`;
  }
  return poster || undefined;
}

const keywordCache = new Map();

async function resolveKeywords(cacheKey, queries, key, fetchImpl) {
  if (keywordCache.has(cacheKey)) return keywordCache.get(cacheKey);
  const found = await Promise.all(queries.map(query =>
    jsonFetch(tmdbUrl('/search/keyword', key, { query }), fetchImpl).catch(() => null)
  ));
  const ids = [];
  found.forEach((data, index) => {
    const match = data?.results?.find(item => item.name?.toLowerCase() === queries[index]);
    if (match && !ids.includes(match.id)) ids.push(match.id);
  });
  keywordCache.set(cacheKey, ids);
  return ids;
}

// Grupos de palavras-chave das fileiras privadas 18+: o núcleo de sempre,
// os subgêneros e os temas/indústria. Grupos separados (em vez de um OR
// gigante) permitem misturar as fontes e trazer também os títulos
// desconhecidos, que a ordenação por popularidade escondia no fim.
function resolveEroticKeywordGroups(key, fetchImpl) {
  return Promise.all([
    resolveKeywords('erotic', ['erotic', 'erotica', 'softcore', 'hardcore', 'pornographic film', 'sexploitation', 'adult film', 'sex scene', 'nudity'], key, fetchImpl),
    resolveKeywords('erotic-subgenres', ['erotic thriller', 'erotic drama', 'erotic romance', 'erotic film', 'erotic horror', 'softcore pornography', 'hardcore pornography', 'pornography', 'sexploitation film'], key, fetchImpl),
    resolveKeywords('erotic-themes', ['striptease', 'stripper', 'lap dance', 'erotic dance', 'seduction', 'sexual desire', 'sexuality', 'simulated sex', 'female nudity', 'male nudity', 'voyeurism', 'fetish', 'bdsm', 'dominatrix', 'swinger', 'nudist', 'nymphomaniac', 'escort', 'call girl', 'prostitution', 'brothel', 'sex industry', 'porn industry', 'porn star'], key, fetchImpl)
  ]);
}


// Gate duro compartilhado das fileiras eróticas (v4.47.0, auditoria a
// pedido do Gerson: muito filme não condizia com a descrição da fileira).
// Sinal erótico de verdade é: flag adult do TMDB, palavra-chave de
// gênero forte (sexploitation/softcore/hardcore/pink/erotic thriller/
// erotic horror...), sexo explícito/não simulado, DOIS sinais visuais
// (nudez feminina + cena de sexo, striptease + topless...) ou um sinal
// visual somado a tema erótico. Nudez solta, "erotic" sozinho, sedução,
// sexualidade ou prostituição como tema NÃO passam: era por aí que
// mainstream leve (Psicose, O Exorcista, O Último Imperador, Twin Peaks)
// entrava nas fileiras. Teto honesto do TMDB: erótico forte/softcore de
// cinema, não pornografia explícita cadastrada como tal.
const HARD_GENRE_KW = ['sexploitation', 'sexploitation film', 'softcore',
  'softcore pornography', 'hardcore', 'hardcore pornography',
  'pornographic film', 'adult film', 'sex film', 'pink film', 'pinku eiga',
  'roman porno', 'nudie cutie', 'erotic thriller', 'erotic horror',
  'italian sex comedy', 'brazilian sexploitation', 'pornochanchada',
  'boca do lixo', 'category iii', 'destape', 'cine de ficheras',
  'nunsploitation', 'women in prison', 'rape and revenge',
  'nazisploitation', 'roughie'];
const HARD_VISUAL_KW = ['female nudity', 'male nudity', 'sex scene',
  'simulated sex', 'striptease', 'stripper', 'lap dance', 'erotic dance',
  'topless', 'bdsm', 'dominatrix', 'nymphomaniac', 'nymphomania',
  'voyeurism', 'fetish', 'unsimulated sex', 'explicit sex', 'real sex',
  'graphic sex', 'full frontal nudity', 'frontal nudity', 'explicit nudity',
  'masturbation', 'oral sex', 'orgasm', 'penetration', 'threesome',
  'bondage', 'sadomasochism', 'dominance', 'submission', 'graphic nudity',
  'strong sexual content', 'explicit sexual content', 'nude scene',
  'erotic scene'];
const HARD_MEDIUM_KW = ['erotic', 'erotica', 'erotic film', 'erotic drama',
  'erotic romance', 'seduction', 'sexual desire', 'sexuality', 'nudity',
  'sexual obsession', 'obsessive love', 'femme fatale', 'lust',
  'eroticism', 'sensuality', 'sexual tension', 'taboo', 'incest',
  'adultery', 'infidelity'];
const HARD_EXPLICIT_KW = ['unsimulated sex', 'explicit sex', 'real sex',
  'graphic sex', 'hardcore sex', 'explicit sex scene', 'unsimulated',
  'full frontal nudity', 'frontal nudity', 'male frontal nudity',
  'female frontal nudity', 'explicit nudity', 'explicit content',
  'graphic nudity', 'strong sexual content', 'explicit sexual content'];

// Mainstream famoso que vazava pelas palavras-chave fracas e não condiz
// com nenhuma fileira erótica, mesmo com nudez pontual ou tema sexual.
const EROTIC_MAINSTREAM_EXCLUDE = new Set([
  'psycho', 'the exorcist', 'fight club', 'hairspray', 'the last emperor',
  'chocolat', 'atonement', 'the english patient', 'anna karenina',
  'in the mood for love', 'shall we dance?', 'twin peaks', 'weeds',
  'american horror story', 'boardwalk empire', 'mushoku tensei: jobless reincarnation',
  'macunaíma', 'gabriela, cravo e canela', 'from dusk till dawn',
  "bram stoker's dracula", 'interview with the vampire', 'hellraiser',
  'chinatown', 'the painted veil', 'notes on a scandal', 'the kids are all right',
  'take this waltz', 'jules et jim', 'la peau douce', 'les choses de la vie',
  'la femme infidèle', 'une histoire simple', 'la femme d\'à côté',
  'vivement dimanche!', 'merci pour le chocolat', '2046', 'haru',
  'mujeres al borde de un ataque de nervios', 'hable con ella',
  'la belle noiseuse', 'straw dogs', 'deliverance', 'man bites dog',
  'martyrs', 'à l\'intérieur', 'frontière(s)', 'haute tension', 'sheitan',
  'trouble every day', 'dans ma peau', 'tetsuo: the iron man', 'audition',
  'ichi the killer', 'oldboy', 'pieta', 'mother!', 'the last temptation of christ',
  'viridiana', 'medea', 'todo modo', 'pixote, a lei do mais fraco',
  'the neon demon', 'persona', 'blow-up', 'belle de jour', 'week end',
  'teorema', 'if....', 'the killing of sister george', 'flesh',
  'fellini satyricon', 'walkabout', 'carnal knowledge', 'american beauty',
  'trainspotting', 'midsommar', 'bacurau', 'the substance', 'all of us strangers',
  'love & other drugs', 'the twilight saga: breaking dawn - part 1',
  'twilight', 'underworld', 'blade', 'van helsing', 'the lost boys',
  'fright night', 'near dark', 'let the right one in', 'only lovers left alive',
  'byzantium', 'a girl walks home alone at night', 'sinners', 'abigail',
  'renfield', 'morbius', 'dracula untold', 'hotel transylvania',
  'what we do in the shadows', 'daybreakers', 'cronos',
  'it follows', 'hostel', 'sin city', 'hollow man', 'wild at heart',
  'angel heart', 'road house', 'the human centipede 2 (full sequence)',
  '8mm', 'secretary', 'nymphomaniac: vol. i', 'nymphomaniac: vol. ii',
  'la pianiste', 'sin city: a dame to kill for', 'knock knock',
  'the boy next door', 'gabriela', 'gabriela, cravo e canela', 'dona flor e seus dois maridos',
  'faces of death', 'love at first bite', 'docteur jekyll et les femmes'
]);

function eroticTitleKey(detail, item) {
  return String(detail?.original_title || item?.original_title
    || detail?.title || item?.title || detail?.name || item?.name || '').toLowerCase();
}

async function resolveHardEroticKeywords(key, fetchImpl) {
  const [genre, visual, medium, explicit] = await Promise.all([
    resolveKeywords('hard-erotic-genre', HARD_GENRE_KW, key, fetchImpl),
    resolveKeywords('hard-erotic-visual', HARD_VISUAL_KW, key, fetchImpl),
    resolveKeywords('hard-erotic-medium', HARD_MEDIUM_KW, key, fetchImpl),
    resolveKeywords('hard-erotic-explicit', HARD_EXPLICIT_KW, key, fetchImpl)
  ]);
  return {
    genreIds: new Set(genre), visualIds: new Set(visual),
    mediumIds: new Set(medium), explicitIds: new Set(explicit),
    genre, visual, medium, explicit
  };
}

function detailKeywordIds(detail) {
  return (detail?.keywords?.keywords || detail?.keywords?.results || []).map(k => k.id);
}

function hasMaxAdultCert(detail) {
  const adultCerts = { US: ['NC-17', 'X'], GB: ['R18'], IT: ['VM18'], ES: ['X'], FR: ['18'] };
  return (detail?.release_dates?.results || []).some(entry =>
    (adultCerts[entry.iso_3166_1] || []).some(cert =>
      (entry.release_dates || []).some(release => release.certification === cert)));
}

// Conta os sinais e decide. genreIdsOverride permite a uma fileira
// tirar do passe de gênero o que não é dela (ex.: erotic thriller não
// faz sexploitation).
function hardEroticSignal(detail, item, hard, genreIdsOverride, opts) {
  if (EROTIC_MAINSTREAM_EXCLUDE.has(eroticTitleKey(detail, item))) return false;
  if (/the animation|hentai/i.test(eroticTitleKey(detail, item))) return false;
  const detailGenres = (detail?.genres || []).map(g => g.id);
  if (detailGenres.includes(16) || (item?.genre_ids || []).includes(16)) return false;
  // Fileira temática (thriller/vampiros/nichos): flag adult sozinha não
  // prova o tema — pornô genérico com gênero espúrio no TMDB vazava.
  if ((item?.adult === true || detail?.adult === true) && !opts?.noAdultAlone) return true;
  const ids = detailKeywordIds(detail);
  const genreIds = genreIdsOverride || hard.genreIds;
  if (ids.some(id => genreIds.has(id))) return true;
  if (ids.some(id => hard.explicitIds.has(id))) return true;
  const visual = ids.filter(id => hard.visualIds.has(id)).length;
  const medium = ids.filter(id => hard.mediumIds.has(id)).length;
  if (visual >= 2) return true;
  if (visual >= 1 && medium >= 1) return true;
  if (hasMaxAdultCert(detail) && (visual >= 1 || medium >= 1)) return true;
  return false;
}

// Intensidade do tema (v4.49.0, pedido do Gerson 26/12): dentro de cada
// fileira erótica, quem tem MAIS do tema vem primeiro — Cenas Explícitas
// abre pelos filmes com mais sinais de cena explícita, Polêmicos pelos
// mais polêmicos de sexo, e assim por diante. É um proxy honesto dos
// sinais que o TMDB cadastra (keywords explícitas/visuais/do gênero e do
// tema da fileira, flag adult, certificação adulta máxima, curadoria),
// não uma contagem cena a cena: keyword faltando no cadastro rebaixa o
// título mesmo ele sendo forte. Popularidade/votos só desempatam.
function eroticIntensity(detail, item, hard, theme = {}) {
  const ids = detailKeywordIds(detail);
  const count = set => set ? ids.filter(id => set.has(id)).length : 0;
  const explicit = count(hard?.explicitIds);
  const visual = count(hard?.visualIds);
  const genre = count(hard?.genreIds);
  const medium = count(hard?.mediumIds);
  const themeCount = count(theme.themeIds);
  const w = theme.weights || {};
  let score = explicit * (w.explicit ?? 34)
    + visual * (w.visual ?? 13)
    + genre * (w.genre ?? 20)
    + medium * (w.medium ?? 4)
    + themeCount * (w.theme ?? 30);
  if (item?.adult === true || detail?.adult === true) score += w.adult ?? 42;
  if (hasMaxAdultCert(detail)) score += w.maxCert ?? 26;
  if (item?._nicheCurated || item?._explicitCurated || item?._thrillerCurated
    || item?._vampireCurated || item?._intlCurated || item?._pornoCurated
    || item?._seriesCurated) score += w.curated ?? 16;
  if (theme.bonus) score += theme.bonus(detail, item, ids) || 0;
  return score;
}

// Envolve um gate: aprova igual ao gate original (nome promete, sem
// afrouxar) e carimba o score de intensidade no item pra ordenação.
function withIntensity(gate, hard, theme) {
  return (detail, item) => {
    const ok = gate(detail, item);
    if (ok && item) item._intensity = eroticIntensity(detail, item, hard, theme);
    return ok;
  };
}

// Clássicos do gênero que o usuário pediu para garantir na fileira,
// resolvidos pelo ID do IMDb para não depender de popularidade.
const EROTIC_CLASSICS = [
  'tt0068468', // Garganta Profunda (1972)
  'tt0068278', // Atrás da Porta Verde (1972)
  'tt0069965', // O Diabo na Carne de Miss Jones (1973)
  'tt0071464', // Emmanuelle (1974)
  'tt0070849', // Último Tango em Paris (1972)
  'tt0080491', // Calígula (1979)
  'tt0091635', // Nove Semanas e Meia de Amor (1986)
  'tt0103772', // Instinto Selvagem (1992)
  'tt0114436', // Showgirls (1995)
  'tt0120663', // De Olhos Bem Fechados (1999)
  'tt0077132', // O Império da Paixão (1978)
  'tt0114436', // Showgirls (1995) já acima, dedupe pelo id do meta
  'tt0367027', // Shortbus (2006)
  'tt0249380', // Baise-moi (2000)
  'tt0101026', // Ata-me (1990)
  'tt0099762'  // Henry e June (1990)
];

// Séries eróticas de verdade (sexo recorrente/explícito como marca da
// série), resolvidas por título+ano. Mainstream com nudez pontual
// (Twin Peaks, Weeds, Boardwalk) fica fora pelo gate duro.
const EROTIC_SERIES_CLASSICS = [
  ['Spartacus', 2010, 'en'], ['Californication', 2007, 'en'],
  ['True Blood', 2008, 'en'], ['Masters of Sex', 2013, 'en'],
  ['The Deuce', 2017, 'en'], ['Sex/Life', 2021, 'en'],
  ['Dark Desire', 2020, 'es'], ['Valeria', 2020, 'es'],
  ['Toy Boy', 2019, 'es'], ['Élite', 2018, 'es'],
  ['Euphoria', 2019, 'en'], ['Industry', 2020, 'en'],
  ['Hung', 2009, 'en'], ['Secret Diary of a Call Girl', 2007, 'en'],
  ['Lip Service', 2010, 'en'], ['Queer as Folk', 2000, 'en'],
  ['The L Word', 2004, 'en'], ['Tell Me You Love Me', 2007, 'en'],
  ['Satisfaction', 2014, 'en'], ['Verdades Secretas', 2015, 'pt'],
  ['O Negócio', 2013, 'pt'], ['Magnífica 70', 2015, 'pt'],
  ['A Vida Secreta dos Casais', 2017, 'pt'], ['Bruna Surfistinha', 2011, 'pt'],
  ['The Girlfriend Experience', 2016, 'en'], ['Easy', 2016, 'en'],
  ['Bonding', 2019, 'en'], ['Sex Education', 2019, 'en'],
  ['Normal People', 2020, 'en'], ['I May Destroy You', 2020, 'en'],
  ['Fleabag', 2016, 'en'], ['Harlots', 2017, 'en'],
  ['Outlander', 2014, 'en'], ['The Tudors', 2007, 'en'],
  ['Rome', 2005, 'en'], ['Game of Thrones', 2011, 'en'],
  // Segunda leva (v4.50.0): softcore de TV a cabo, séries em que sexo/
  // indústria do sexo/affair explícito é o centro, e minisséries
  // eróticas brasileiras/europeias. Mesmo critério da lista original.
  ['Red Shoe Diaries', 1992, 'en'], ['Erotic Confessions', 1994, 'en'],
  ['Beverly Hills Bordello', 1996, 'en'], ['Hot Line', 1994, 'en'],
  ['Passion Cove', 1999, 'en'], ['Hotel Erotica', 2002, 'en'],
  ['Hotel Erotica Cabo', 2006, 'en'], ['Co-Ed Confidential', 2007, 'en'],
  ['Sin City Diaries', 2007, 'en'], ['Life on Top', 2009, 'en'],
  ['Femme Fatales', 2011, 'en'], ['Chemistry', 2011, 'en'],
  ["Zane's Sex Chronicles", 2008, 'en'], ['Black Tie Nights', 2004, 'en'],
  ['The Erotic Traveler', 2007, 'en'], ['Spartacus: Gods of the Arena', 2011, 'en'],
  ['Sex and the City', 1998, 'en'], ['Girls', 2012, 'en'],
  ['Insecure', 2016, 'en'], ['Looking', 2014, 'en'],
  ['Nip/Tuck', 2003, 'en'], ['The Affair', 2014, 'en'],
  ['Shameless', 2011, 'en'], ['Big Love', 2006, 'en'],
  ['House of Lies', 2012, 'en'], ['SMILF', 2017, 'en'],
  ['Penny Dreadful', 2014, 'en'], ['Black Sails', 2014, 'en'],
  ['Banshee', 2013, 'en'], ['Power', 2014, 'en'],
  ['Camelot', 2011, 'en'], ['The Borgias', 2011, 'en'],
  ['House of the Dragon', 2022, 'en'], ['Obsession', 2023, 'en'],
  ['The White Lotus', 2021, 'en'], ['Big Little Lies', 2017, 'en'],
  ['Scenes from a Marriage', 2021, 'en'], ['Conversations with Friends', 2022, 'en'],
  ['Queer as Folk', 1999, 'en'], ['The L Word: Generation Q', 2019, 'en'],
  ['Cucumber', 2015, 'en'], ['Chewing Gum', 2015, 'en'],
  ['Satisfaction', 2007, 'en'], ['The Secret Life of Us', 2001, 'en'],
  ['Maison close', 2010, 'fr'], ['Hard', 2008, 'fr'],
  ['Xanadu', 2011, 'fr'], ['Fidelity', 2022, 'it'],
  ['Sin tetas no hay paraíso', 2008, 'es'], ['Física o química', 2008, 'es'],
  ['Intimidad', 2022, 'es'], ['Fatal Seduction', 2023, 'en'],
  ['Perfil falso', 2023, 'es'], ['Pálpito', 2022, 'es'],
  ['Sin senos no hay paraíso', 2008, 'es'], ['Sin senos sí hay paraíso', 2016, 'es'],
  ['The World of the Married', 2020, 'ko'], ['Secret Love Affair', 2014, 'ko'],
  ['The Naked Director', 2019, 'ja'], ['Mastram', 2020, 'hi'],
  ['Rasbhari', 2020, 'hi'], ['Four More Shots Please!', 2019, 'hi'],
  ['Made in Heaven', 2019, 'hi'], ['Sexify', 2021, 'pl'],
  ['Verdades Secretas II', 2021, 'pt'], ['Amores Roubados', 2014, 'pt'],
  ['Felizes para Sempre?', 2015, 'pt'], ['Hilda Furacão', 1998, 'pt'],
  ['Presença de Anita', 2001, 'pt'],
  ['Engraçadinha: Seus Amores e Seus Pecados', 1995, 'pt'],
  ['Mandrake', 2005, 'pt'], ['Alice', 2008, 'pt'],
  ['Afinal, o Que Querem as Mulheres?', 2010, 'pt']
];

async function resolveEroticSeriesClassics(key, fetchImpl, list = EROTIC_SERIES_CLASSICS) {
  const found = await Promise.all(list.map(async ([title, year, lang]) => {
    const pick = data => {
      const results = (data?.results || []).filter(item => item.poster_path
        && Math.abs(Number((item.first_air_date || '0').slice(0, 4)) - year) <= 1);
      const exact = results.filter(item =>
        (item.original_name || '').toLowerCase() === title.toLowerCase()
        || (item.name || '').toLowerCase() === title.toLowerCase());
      const pool = exact.length ? exact : results;
      return pool.find(item => item.original_language === lang) || pool[0] || null;
    };
    let match = null;
    for (const language of ['pt-BR', 'en-US']) {
      const data = await jsonFetch(tmdbUrl('/search/tv', key, {
        query: title, language, include_adult: 'true', page: '1'
      }), fetchImpl).catch(() => null);
      match = pick(data);
      if (match) break;
    }
    if (match) match._seriesCurated = true;
    return match;
  }));
  return found.filter(Boolean);
}

let eroticClassicsCache = null;

async function getEroticClassics(key, origin, fetchImpl) {
  if (eroticClassicsCache) return eroticClassicsCache;
  const found = await Promise.all(EROTIC_CLASSICS.map(async imdbId => {
    const data = await jsonFetch(tmdbUrl(`/find/${imdbId}`, key, { external_source: 'imdb_id', language: 'pt-BR' }), fetchImpl).catch(() => null);
    const item = data?.movie_results?.[0];
    if (!item?.poster_path) return null;
    const date = item.release_date || '';
    return {
      id: imdbId,
      type: 'movie',
      name: item.title || imdbId,
      poster: `${origin}/poster/18/w185${item.poster_path}`,
      posterShape: 'poster',
      releaseInfo: date ? date.slice(0, 4) : undefined,
      description: item.overview || undefined,
      _popularity: Number(item.popularity) || 0,
      _voteCount: Number(item.vote_count) || 0,
      _rating: Number(item.vote_average) || 0,
      _date: date,
      _cert: '18',
      _dubbed: false,
      _ptAudio: item.original_language === 'pt',
      _genreIds: item.genre_ids || [],
      _intensity: 70
    };
  }));
  eroticClassicsCache = found.filter(Boolean);
  return eroticClassicsCache;
}

// Cache em memória dos detalhes por título: evita repetir consultas ao TMDB
// para o mesmo filme/série entre fileiras e usuários.
const detailCache = new Map();
const DETAIL_CACHE_TTL = 24 * 60 * 60 * 1000;
// Página de 100: cache maior, mas guardando só o essencial (IMDb, faixa BR,
// sinal de dublagem) — detalhe completo com translations/providers de
// milhares de títulos estourava a memória e o cache vivia se despejando,
// então cada build frio reconsultava tudo e passava de 30s sob carga.
// Com keywords (gate erótico) guarda completo, em chave separada.
const DETAIL_CACHE_MAX = 6000;

function slimDetail(detail) {
  if (!detail) return detail;
  return {
    external_ids: { imdb_id: detail.external_ids?.imdb_id || detail.imdb_id },
    imdb_id: detail.imdb_id,
    original_language: detail.original_language,
    original_title: detail.original_title,
    original_name: detail.original_name,
    title: detail.title,
    name: detail.name,
    release_date: detail.release_date,
    first_air_date: detail.first_air_date,
    adult: detail.adult,
    genres: detail.genres,
    runtime: detail.runtime,
    vote_count: detail.vote_count,
    vote_average: detail.vote_average,
    popularity: detail.popularity,
    origin_country: detail.origin_country,
    belongs_to_collection: detail.belongs_to_collection || null,
    keywords: detail.keywords,
    release_dates: detail.release_dates,
    content_ratings: detail.content_ratings,
    translations: { translations: (detail.translations?.translations || [])
      .filter(t => t.iso_639_1 === 'pt').map(t => ({
        iso_639_1: t.iso_639_1, iso_3166_1: t.iso_3166_1,
        _hasData: Boolean(t.data?.title || t.data?.name || t.data?.overview || t.data?.tagline)
      })) },
    'watch/providers': { results: { BR: {
      flatrate: detail['watch/providers']?.results?.BR?.flatrate || [],
      free: detail['watch/providers']?.results?.BR?.free || [],
      ads: detail['watch/providers']?.results?.BR?.ads || []
    } } }
  };
}

const detailInFlight = new Map();
async function fetchDetail(kind, id, append, key, fetchImpl) {
  const withKeywords = append.includes('keywords');
  const cacheKey = `${kind}:${id}${withKeywords ? ':kw' : ''}`;
  const cached = cacheTouch(detailCache, cacheKey);
  if (cached && Date.now() - cached.at < DETAIL_CACHE_TTL) return cached.value;
  // Dedupe (v4.52.2): o mesmo título aparece em várias fileiras que a
  // home constrói em paralelo — sem isto, cada build pedia o mesmo
  // detalhe ao TMDB ao mesmo tempo e saturava a instância fria.
  if (fetchImpl === fetch && detailInFlight.has(cacheKey)) return detailInFlight.get(cacheKey);
  const request = (async () => {
    const raw = await jsonFetch(tmdbUrl(`/${kind}/${id}`, key, { append_to_response: append }), fetchImpl).catch(() => null);
    const value = slimDetail(raw);
    if (value) {
      if (detailCache.size >= DETAIL_CACHE_MAX) { let n=1500; for (const k of detailCache.keys()) { detailCache.delete(k); if (--n<=0) break; } }
      detailCache.set(cacheKey, { at: Date.now(), value });
    }
    return value;
  })();
  if (fetchImpl === fetch) {
    detailInFlight.set(cacheKey, request);
    request.finally(() => detailInFlight.delete(cacheKey)).catch(() => {});
  }
  return request;
}

async function buildMetas(type, results, key, origin, fetchImpl, fallbackCert = '', dubbedOverride, detailFilter) {
  const kind = type === 'movie' ? 'movie' : 'tv';
  const kw = detailFilter ? ',keywords' : '';
  const append = (type === 'movie' ? 'external_ids,release_dates,translations,watch/providers' : 'external_ids,content_ratings,translations,watch/providers') + kw;
  // Em lotes: coletâneas têm até 100 títulos e disparar todos de uma vez
  // fazia o TMDB derrubar parte das respostas (fileira vinha truncada).
  const details = await Promise.all(results.map(item => fetchDetail(kind, item.id, append, key, fetchImpl)));
  const metas = [];
  results.forEach((item, index) => {
    const detail = details[index];
    const imdbId = detail?.external_ids?.imdb_id || detail?.imdb_id;
    if (!imdbId) return;
    if (detailFilter && !detailFilter(detail, item)) return;
    const cert = (detail ? certificate(detail, type).toUpperCase() : '') || fallbackCert;
    const dubbed = dubbedOverride !== undefined ? dubbedOverride : dubbedSignal(detail);
    const badge = cert ? (dubbed ? `${cert}-dub` : cert) : (dubbed ? 'dub' : 'none');
    const date = item.release_date || item.first_air_date || '';
    metas.push({
      id: imdbId,
      type,
      name: item.title || item.name || imdbId,
      poster: posterUrl(origin, cert, dubbed, item.poster_path),
      posterShape: 'poster',
      background: item.backdrop_path ? `https://image.tmdb.org/t/p/w500${item.backdrop_path}` : undefined,
      thumbLandscape: item.backdrop_path ? `${origin}/thumb2/${badge}${item.poster_path}${item.backdrop_path}` : undefined,
      releaseInfo: date ? date.slice(0, 4) : undefined,
      description: item.overview || undefined,
      _popularity: Number(item.popularity) || 0,
      _voteCount: Number(item.vote_count) || 0,
      _rating: Number(item.vote_average) || 0,
      _date: date,
      _cert: '18',
      _dubbed: false,
      _ptAudio: item.original_language === 'pt',
      _genreIds: item.genre_ids || [],
      _intensity: Number(item._intensity) || 0
    });
  });
  return metas;
}

// Motor progressivo dos pools eróticos privados: antes cada fileira
// montava o acervo inteiro (centenas de páginas discover + buscas de
// clássicos) antes de servir a primeira página de 20 — frio em paralelo
// estourava 50-70s no Render free e nunca entrava no cache da Cloudflare.
// Agora as fontes são buscadas em segmentos (página 1 das fontes, depois
// página 2...; clássicos curados em blocos), os candidatos entram numa
// fila com progresso em memória e cada página varre blocos pelo gate só
// até encher. Rolagem profunda continua de onde parou até esgotar todas
// as fontes: quantidade total alcançável e filtros/gates são os mesmos,
// só a ordem vira aproximação por segmento da intercalação antiga.
function interleaveLists(lists) {
  const out = [];
  const longest = Math.max(0, ...lists.map(list => list.length));
  for (let i = 0; i < longest; i++) {
    for (const list of lists) if (list[i]) out.push(list[i]);
  }
  return out;
}

function prioritizeItems(items, isPriority, ratio = 2) {
  if (!isPriority) return items;
  const first = items.filter(isPriority);
  const rest = items.filter(item => !isPriority(item));
  if (!first.length || !rest.length) return items;
  const out = [];
  let f = 0;
  let r = 0;
  while (f < first.length || r < rest.length) {
    for (let n = 0; n < ratio && f < first.length; n++) out.push(first[f++]);
    if (r < rest.length) out.push(rest[r++]);
  }
  return out;
}

function makeProgressiveState(extra = {}) {
  return {
    ...extra,
    at: Date.now(),
    queue: [],
    seen: new Set(),
    requests: [],
    reqOffset: 0,
    classicsChunks: [],
    classicsOffset: 0,
    collected: [],
    collectedIds: new Set(),
    collectedNames: new Set(),
    scanOffset: 0,
    pendingInitialMetas: null,
    servedEnd: 0,
    lock: Promise.resolve()
  };
}

function addCollected(state, meta) {
  if (state.collectedIds.has(meta.id)) return false;
  const nameKey = `${String(meta.name || '').toLowerCase()}|${meta.releaseInfo || ''}`;
  if (meta.releaseInfo && state.collectedNames.has(nameKey)) return false;
  state.collectedIds.add(meta.id);
  state.collectedNames.add(nameKey);
  state.collected.push(meta);
  return true;
}

function progressiveDone(state) {
  return state.reqOffset >= state.requests.length
    && state.classicsOffset >= state.classicsChunks.length;
}

// Ordenação interna das fileiras eróticas (v4.47.0, pedido do Gerson):
// mais vistos primeiro = vote_count do TMDB (fama acumulada, estável),
// popularidade do momento só como desempate. Clássicos curados entram
// na mesma fila e são intercalados pelos votos deles, sem furar a fila.
function byPopularity(a, b) {
  return (Number(b.vote_count ?? b._voteCount) || 0) - (Number(a.vote_count ?? a._voteCount) || 0)
    || (Number(b.popularity ?? b._popularity) || 0) - (Number(a.popularity ?? a._popularity) || 0)
    || (a.id > b.id ? 1 : -1);
}

function slimCandidate(item) {
  const slim = {
    id: item.id, title: item.title, name: item.name,
    original_title: item.original_title, original_name: item.original_name,
    poster_path: item.poster_path, backdrop_path: item.backdrop_path,
    release_date: item.release_date, first_air_date: item.first_air_date,
    overview: item.overview, popularity: item.popularity,
    vote_count: item.vote_count, vote_average: item.vote_average,
    genre_ids: item.genre_ids, original_language: item.original_language,
    adult: item.adult, origin_country: item.origin_country
  };
  for (const key of Object.keys(item)) if (key.startsWith('_')) slim[key] = item[key];
  return slim;
}

function appendCandidates(state, items) {
  const fresh = (items || []).filter(item => item && item.poster_path && !state.seen.has(item.id));
  for (const item of fresh) state.seen.add(item.id);
  state.queue.push(...fresh.map(slimCandidate).sort(byPopularity));
  return fresh.length;
}

// Fecha a página: ordena só o trecho ainda não servido por popularidade
// (o já servido fica congelado, rolagem não duplica nem pula título) e
// tira os campos internos de ordenação antes de entregar.
function byIntensity(a, b) {
  return (Number(b._intensity) || 0) - (Number(a._intensity) || 0)
    || byPopularity(a, b);
}

function finalizeProgressivePage(state, page, end) {
  const from = Math.min(state.servedEnd, state.collected.length);
  const tail = state.collected.splice(from).sort(byIntensity);
  state.collected.push(...tail);
  state.servedEnd = Math.max(state.servedEnd, Math.min(end, state.collected.length));
  return state.collected.slice(page * PAGE_SIZE, end);
}

// Busca o próximo segmento: um bloco de clássicos curados (quando a fila
// está baixa) e/ou um lote de páginas discover. Lote de 24 pedidos casa
// com o teto global de upstream sem monopolizar a instância.
async function fetchProgressiveSegment(state, key, fetchImpl) {
  if (state.classicsOffset < state.classicsChunks.length
    && state.queue.length - state.scanOffset < 48) {
    const chunkFn = state.classicsChunks[state.classicsOffset++];
    appendCandidates(state, await chunkFn().catch(() => []));
    if (state.queue.length - state.scanOffset >= 24 || progressiveDone(state)) return;
  }
  if (state.reqOffset >= state.requests.length) return;
  const batch = state.requests.slice(state.reqOffset, state.reqOffset + 24);
  state.reqOffset += batch.length;
  const data = await Promise.all(batch.map(request =>
    jsonFetch(tmdbUrl(request.path || '/discover/movie', key,
      { ...request.params, page: String(request.page) }), fetchImpl).catch(() => null)));
  const perSource = new Map();
  data.forEach((discover, index) => {
    const request = batch[index];
    const results = (discover?.results || []).filter(item =>
      state.itemFilter ? state.itemFilter(item, request) : item.poster_path);
    if (request.tier) for (const item of results) item._intlTier = request.tier;
    if (!perSource.has(request.sourceIndex)) perSource.set(request.sourceIndex, []);
    perSource.get(request.sourceIndex).push(...results);
  });
  appendCandidates(state, interleaveLists([...perSource.values()]));
}

// Serve a página pedida varrendo candidatos em blocos de 36 pelo gate
// (buildChunk monta metas já filtradas), buscando segmentos novos só
// quando a fila acaba. Metas aprovadas ficam em memória: página seguinte
// não revarre nem reconsulta detalhe já visto. Lock por pool evita duas
// páginas simultâneas mexendo no mesmo progresso.
async function fetchProgressiveSegments(state, key, fetchImpl, count) {
  await Promise.all(Array.from({ length: count },
    () => fetchProgressiveSegment(state, key, fetchImpl)));
}

function progressivePage(state, skip, buildChunk, key, fetchImpl) {
  const run = async () => {
    if (state.pendingInitialMetas) {
      const initial = await state.pendingInitialMetas().catch(() => []);
      state.pendingInitialMetas = null;
      for (const meta of initial || []) addCollected(state, meta);
    }
    const page = Math.floor((Number(skip) || 0) / PAGE_SIZE);
    const end = (page + 1) * PAGE_SIZE;
    // Overscan de intensidade: coleta um buffer além da página antes de
    // fechar, pra página abrir pelos mais intensos do tema entre um
    // conjunto maior que 100 — sem isso, ordenar só os primeiros 100
    // aprovados (fila por popularidade) mal mudava a abertura. O buffer
    // fica coletado pra página seguinte; nada se perde nem duplica.
    const target = end + 40;
    let lastYield = null;
    while (state.collected.length < target) {
      if (state.scanOffset < state.queue.length) {
        // Varredura paralela adaptativa: gate que aprova pouco (ex.:
        // vampiros) ou salto pra página funda varre até 4 blocos de uma
        // vez; primeira página com rendimento normal varre 1 só, sem
        // gastar upstream à toa na home. Metas excedentes ficam
        // coletadas pra página seguinte, nada se perde.
        const factor = target - state.collected.length > 40 ? 4
          : (lastYield !== null && lastYield < 6 ? 3 : 1);
        // Segmentos novos podem trazer título mais popular que o resto
        // da fila: reordena o trecho não varrido antes de cortar blocos.
        const rest = state.queue.splice(state.scanOffset).sort(byPopularity);
        state.queue.push(...rest);
        const chunks = [];
        while (chunks.length < factor) {
          if (state.scanOffset < state.queue.length) {
            const chunk = state.queue.slice(state.scanOffset, state.scanOffset + 36);
            state.scanOffset += chunk.length;
            chunks.push(chunk);
          } else if (!progressiveDone(state)) {
            await fetchProgressiveSegment(state, key, fetchImpl);
            if (state.scanOffset >= state.queue.length && progressiveDone(state)) break;
          } else break;
        }
        if (!chunks.length) break;
        const built = await Promise.all(chunks.map(chunk => buildChunk(chunk)));
        let yielded = 0;
        for (const metas of built) {
          yielded += metas.length;
          for (const meta of metas) addCollected(state, meta);
        }
        lastYield = yielded / chunks.length;
      } else if (!progressiveDone(state)) {
        await fetchProgressiveSegment(state, key, fetchImpl);
      } else break;
    }
    const served = finalizeProgressivePage(state, page, end);
    if (state.scanOffset > 2000) {
      state.queue.splice(0, state.scanOffset);
      state.scanOffset = 0;
    }
    return served;
  };
  const result = state.lock.then(run, run);
  state.lock = result.catch(() => {});
  return result;
}

// Pedidos ordenados por página e depois fonte: o primeiro segmento já
// mistura as fontes (populares, bem avaliados, antigos, países...).
function sortProgressiveRequests(requests) {
  return requests.sort((a, b) => a.page - b.page || a.sourceIndex - b.sourceIndex);
}

function classicsChunkFns(list, size, resolveChunk, firstPromise) {
  const chunks = [];
  for (let i = 0; i < list.length; i += size) {
    const slice = list.slice(i, i + size);
    chunks.push(i === 0 && firstPromise ? () => firstPromise : () => resolveChunk(slice));
  }
  return chunks;
}

// Acervo das fileiras privadas 18+: várias fontes do TMDB (grupos de
// palavras-chave x ordenações) intercaladas, para conhecidos e
// desconhecidos aparecerem desde as primeiras páginas, sem duplicar.
// Fica em cache na memória por 6h; a paginação corta o acervo em blocos
// fixos maiores que 20 porque parte dos títulos cai ao montar os metas
// (sem pôster ou sem ID do IMDb) e a página precisa voltar cheia.
const eroticPoolCache = new Map();
const EROTIC_POOL_TTL = 6 * 60 * 60 * 1000;

async function collectEroticPool(type, key, origin, fetchImpl) {
  const cached = eroticPoolCache.get(type);
  if (cached && Date.now() - cached.at < EROTIC_POOL_TTL) return cached;
  const classicsPromise = type === 'movie' ? getEroticClassics(key, origin, fetchImpl) : null;
  const seriesFirstClassics = type === 'series'
    ? resolveEroticSeriesClassics(key, fetchImpl, EROTIC_SERIES_CLASSICS.slice(0, 24)) : null;
  const [hard, themeKw] = await Promise.all([
    resolveHardEroticKeywords(key, fetchImpl),
    resolveKeywords('erotic-pool-themes',
      ['prostitution', 'escort', 'call girl', 'brothel', 'sex industry',
       'porn industry', 'porn star', 'swinger', 'nudist', 'stripper',
       'striptease', 'lap dance', 'erotic dance', 'bdsm', 'dominatrix',
       'fetish', 'voyeurism', 'nymphomaniac', 'nymphomania', 'sex party',
       'orgy', 'wife swapping', 'open marriage', 'polyamory'],
      key, fetchImpl)
  ]);
  const kind = type === 'movie' ? 'movie' : 'tv';
  const dateField = type === 'movie' ? 'primary_release_date' : 'first_air_date';
  const genreKw = hard.genre.join('|');
  const visualKw = hard.visual.join('|');
  const mediumKw = hard.medium.join('|');
  const explicitKw = hard.explicit.join('|');
  const themesKw = themeKw.join('|');
  const base = {
    language: 'pt-BR', region: 'BR', include_adult: 'true', 'vote_count.gte': '0'
  };
  const sources = [];
  const add = (params, pages) => {
    if (!params.with_keywords || pages <= 0) return;
    // Série erótica é nicho pequeno: fonte funda demais só faz a
    // primeira página varrer o universo inteiro pra provar o fim.
    if (type === 'series') pages = Math.max(2, Math.ceil(pages / 3));
    sources.push({ ...params, pages });
  };
  // Mais vistos primeiro: as primeiras fontes são vote_count.desc com
  // palavra-chave forte, para a primeira página já abrir pelos títulos
  // mais conhecidos que passam no gate duro.
  if (genreKw) {
    add({ ...base, with_keywords: genreKw, sort_by: 'vote_count.desc' }, 45);
    add({ ...base, with_keywords: genreKw, sort_by: 'popularity.desc' }, 35);
    add({ ...base, with_keywords: genreKw, sort_by: 'vote_average.desc', 'vote_count.gte': '3' }, 20);
    add({ ...base, with_keywords: genreKw, sort_by: `${dateField}.asc` }, 30);
    add({ ...base, with_keywords: genreKw, sort_by: `${dateField}.desc` }, 25);
  }
  if (explicitKw) {
    add({ ...base, with_keywords: explicitKw, sort_by: 'vote_count.desc' }, 30);
    add({ ...base, with_keywords: explicitKw, sort_by: 'popularity.desc' }, 25);
    add({ ...base, with_keywords: explicitKw, sort_by: `${dateField}.asc` }, 20);
    add({ ...base, with_keywords: explicitKw, sort_by: `${dateField}.desc` }, 15);
  }
  if (visualKw && mediumKw) {
    // Visual + tema erótico (E no discover): o par que o gate exige.
    const kw = `${visualKw},${mediumKw}`;
    add({ ...base, with_keywords: kw, sort_by: 'vote_count.desc' }, 35);
    add({ ...base, with_keywords: kw, sort_by: 'popularity.desc' }, 30);
    add({ ...base, with_keywords: kw, sort_by: `${dateField}.asc` }, 20);
    add({ ...base, with_keywords: kw, sort_by: `${dateField}.desc` }, 15);
  }
  if (themesKw && mediumKw) {
    // Tema da indústria/desejo + erótico: candidato, o gate duro decide.
    const kw = `${themesKw},${mediumKw}`;
    add({ ...base, with_keywords: kw, sort_by: 'vote_count.desc' }, 25);
    add({ ...base, with_keywords: kw, sort_by: 'popularity.desc' }, 20);
    add({ ...base, with_keywords: kw, sort_by: `${dateField}.asc` }, 15);
  }
  if (themesKw && visualKw) {
    const kw = `${themesKw},${visualKw}`;
    add({ ...base, with_keywords: kw, sort_by: 'vote_count.desc' }, 20);
    add({ ...base, with_keywords: kw, sort_by: 'popularity.desc' }, 15);
  }
  if (visualKw) {
    add({ ...base, with_keywords: visualKw, sort_by: 'vote_count.desc' }, 30);
    add({ ...base, with_keywords: visualKw, sort_by: 'popularity.desc' }, 25);
    add({ ...base, with_keywords: visualKw, sort_by: `${dateField}.asc` }, 15);
  }
  const strongKw = [...hard.genre, ...hard.visual].join('|');
  if (strongKw) {
    for (const [from, to] of [[1930, 1959], [1960, 1969], [1970, 1979], [1980, 1989],
      [1990, 1999], [2000, 2009], [2010, 2019], [2020, 2026]]) {
      const decade = { ...base, with_keywords: strongKw,
        [`${dateField}.gte`]: `${from}-01-01`, [`${dateField}.lte`]: `${to}-12-31` };
      add({ ...decade, sort_by: 'vote_count.desc' }, 10);
      add({ ...decade, sort_by: `${dateField}.asc` }, 8);
      add({ ...decade, sort_by: 'popularity.desc' }, 6);
    }
    const countries = ['US', 'IT', 'FR', 'ES', 'DE', 'GB', 'JP', 'BR', 'MX', 'HK',
      'AR', 'KR', 'DK', 'SE', 'NL', 'PH', 'TR', 'GR', 'CA', 'AU', 'BE', 'PL',
      'CZ', 'HU', 'AT', 'CH', 'FI', 'NO', 'PT', 'IN', 'TH', 'ID', 'MY', 'TW',
      'IL', 'ZA', 'CO', 'PE', 'CL', 'UY', 'PR', 'DO', 'CU', 'VE', 'RU', 'UA',
      'RO', 'BG', 'HR', 'RS', 'SK', 'SI', 'IE', 'NZ', 'EG', 'NG', 'KE'];
    for (const country of countries) {
      add({ ...base, with_keywords: strongKw, with_origin_country: country, sort_by: 'vote_count.desc' }, 5);
      add({ ...base, with_keywords: strongKw, with_origin_country: country, sort_by: `${dateField}.asc` }, 4);
      add({ ...base, with_keywords: strongKw, with_origin_country: country, sort_by: 'popularity.desc' }, 3);
    }
    const languages = ['en', 'it', 'fr', 'es', 'de', 'ja', 'pt', 'ko', 'da', 'sv',
      'nl', 'tr', 'el', 'tl', 'zh', 'cn', 'pl', 'cs', 'hu', 'fi', 'no', 'th',
      'hi', 'id', 'ms', 'he', 'ar', 'ru', 'uk', 'ro', 'bg', 'hr', 'sr', 'sk',
      'sl', 'lt', 'lv', 'et', 'is', 'ca', 'gl', 'eu', 'ga', 'cy', 'fa', 'ur',
      'bn', 'ta', 'te', 'ml', 'kn', 'mr', 'pa', 'vi', 'km', 'my', 'si', 'ne'];
    for (const lang of languages) {
      add({ ...base, with_keywords: strongKw, with_original_language: lang, sort_by: 'vote_count.desc' }, 4);
      add({ ...base, with_keywords: strongKw, with_original_language: lang, sort_by: `${dateField}.asc` }, 2);
    }
  }
  const requests = [];
  sources.forEach((source, sourceIndex) => {
    const { pages, ...params } = source;
    for (let page = 1; page <= pages; page++) {
      requests.push({ path: `/discover/${kind}`, sourceIndex, page, params });
    }
  });
  const state = makeProgressiveState({
    hard,
    coreKw: strongKw,
    kind,
    fallbackNextPage: 31,
    fallbackDone: false,
    fallbackNoNew: 0,
    itemFilter: item => {
      if (!item.poster_path) return false;
      const genres = Array.isArray(item.genre_ids) ? item.genre_ids : [];
      if (genres.includes(10751) || genres.includes(99)) return false;
      if (genres.includes(16)) return false;
      if (type === 'series' && (Number(item.vote_count) || 0) < 8) return false;
      return true;
    }
  });
  if (type === 'series') {
    // Busca por título: softcore/série erótica obscura costuma anunciar
    // o tema no nome e não ter keyword cadastrada; o gate decide.
    const queries = ['sex', 'erotic', 'desire', 'lust', 'seduction', 'affair',
      'mistress', 'bordello', 'call girl', 'escort', 'striptease', 'desejo',
      'sexo', 'erótica', 'amante', 'infidelidade', 'bordel', 'prostituta'];
    queries.forEach((query, index) => {
      for (let page = 1; page <= 3; page++) {
        requests.push({
          path: '/search/tv', sourceIndex: -100 + index, page, search: true,
          params: { query, language: 'pt-BR', include_adult: 'true' }
        });
      }
    });
  }
  state.requests = sortProgressiveRequests(requests);
  if (classicsPromise) state.pendingInitialMetas = () => classicsPromise;
  if (seriesFirstClassics) {
    // Curadas entram na fila como candidatas e passam pelo mesmo
    // caminho de metas (com selo 18); o gate aceita _seriesCurated.
    state.classicsChunks = classicsChunkFns(EROTIC_SERIES_CLASSICS, 24,
      slice => resolveEroticSeriesClassics(key, fetchImpl, slice), seriesFirstClassics);
  }
  eroticPoolCache.set(type, state);
  return state;
}

function forceAdultBadge(metas) {
  // Selo sempre 18 nesta fileira, mesmo se o TMDB registrar outra faixa
  // brasileira para o título (inclusive formatos antigos como "18 ANOS"
  // ou "14 ANOS", comuns em filme brasileiro dos anos 70/80); preserva o
  // DUB quando houver.
  for (const meta of metas) {
    meta.poster = meta.poster.replace(/\/poster\/.+?(-dub)?\/(w185|w342|w500)\//, '/poster/18$1/$2/');
  }
  return metas;
}

async function getEroticCatalog(type, skip, key, origin, fetchImpl) {
  const state = await collectEroticPool(type, key, origin, fetchImpl);
  const gate = withIntensity((detail, item) => Boolean(item?._seriesCurated)
    || ((type !== 'series' || (Number(detail?.vote_count ?? item?.vote_count) || 0) >= 8)
      && hardEroticSignal(detail, item, state.hard)), state.hard,
    { weights: { explicit: 36, visual: 14, genre: 22 } });
  const metas = await progressivePage(state, skip,
    chunk => buildMetas(type, chunk, key, origin, fetchImpl, '18', undefined, gate).then(forceAdultBadge),
    key, fetchImpl);
  const page = Math.floor((Number(skip) || 0) / PAGE_SIZE);
  const end = (page + 1) * PAGE_SIZE;
  if (metas.length >= PAGE_SIZE || !progressiveDone(state) || !state.coreKw || state.fallbackDone) return metas;
  // Depois do acervo misturado, continua pelo catálogo completo forte,
  // pulando quem já apareceu, com o mesmo gate duro.
  const run = async () => {
    let batches = 0;
    while (state.collected.length < end && !state.fallbackDone && batches < 40) {
      batches++;
      const basePage = state.fallbackNextPage;
      if (basePage > 480) { state.fallbackDone = true; break; }
      state.fallbackNextPage += 3;
      const data = await Promise.all([1, 2, 3].map(offset => jsonFetch(tmdbUrl(`/discover/${state.kind}`, key, {
        language: 'pt-BR', region: 'BR', include_adult: 'true', 'vote_count.gte': '0',
        with_keywords: state.coreKw, sort_by: 'vote_count.desc', page: String(basePage + offset - 1)
      }), fetchImpl).catch(() => null)));
      const results = data.flatMap(discover => discover?.results || [])
        .filter(item => item.poster_path && !state.seen.has(item.id)
          && !(item.genre_ids || []).includes(16)
          && (type !== 'series' || (Number(item.vote_count) || 0) >= 8));
      if (!data.some(discover => (discover?.results || []).length)) { state.fallbackDone = true; break; }
      if (!results.length) {
        // Fontes ampliadas já viram essas páginas: pula fundo em vez de
        // declarar o fim do acervo (truncava Eróticos em ~2,7 mil).
        state.fallbackNoNew++;
        state.fallbackNextPage += 27;
        continue;
      }
      state.fallbackNoNew = 0;
      for (const item of results) state.seen.add(item.id);
      const built = forceAdultBadge(await buildMetas(type, results, key, origin, fetchImpl, '18', undefined, gate));
      for (const meta of built) addCollected(state, meta);
    }
    return finalizeProgressivePage(state, page, end);
  };
  const result = state.lock.then(run, run);
  state.lock = result.catch(() => {});
  return result;
}

// Pornochanchadas: comédias eróticas brasileiras da Boca do Lixo e do Rio,
// ~1968-1990. Fileira privada, só na versão completa. Critério defensável:
// brasileiro + época + comédia/erotismo — drama antigo qualquer não entra.
// Duas fontes: lista curada de clássicos do gênero (resolvida por título+ano
// no TMDB) e discover brasileiro da época com gênero comédia/romance e
// palavras-chave eróticas, intercaladas para clássicos e obscuros andarem
// juntos desde a primeira página.
const PORNOCHANCHADA_CLASSICS = [
  ['As Libertinas', 1968], ['Os Paqueras', 1969], ['Adultério à Brasileira', 1969],
  ['Memórias de um Gigolô', 1970], ['A Viúva Virgem', 1972], ['Sinal Vermelho - As Fêmeas', 1972],
  ['Como É Boa Nossa Empregada', 1973], ['A Super Fêmea', 1973], ['O Libertino', 1973],
  ['A Noite do Desejo', 1973], ['Com a Cama na Cabeça', 1973], ['Ainda Agarro Esta Vizinha', 1974],
  ['As Cangaceiras Eróticas', 1974], ['O Supermanso', 1974], ['Bacalhau', 1975],
  ['Com as Calças na Mão', 1975], ['O Sexo Mora ao Lado', 1975], ['Lilian M: Relatório Confidencial', 1975],
  ['Excitação', 1976], ['Incesto', 1976], ['Dezenove Mulheres e um Homem', 1977],
  ['As Grã-Finas e o Camelô', 1977], ['O Bem Dotado, o Homem de Itu', 1978],
  ['A Dama do Lotação', 1978], ['Ninfas Diabólicas', 1978],
  ['Histórias Que Nossas Babás Não Contavam', 1979], ['A Mulher Que Inventou o Amor', 1979],
  ['A Ilha dos Prazeres Proibidos', 1979], ['O Prisioneiro do Sexo', 1979],
  ['A Força dos Sentidos', 1979], ['Giselle', 1980], ['Ariella', 1980],
  ['Convite ao Prazer', 1980], ['Noite das Taras', 1980], ['Palácio de Vênus', 1981],
  ['O Império do Desejo', 1981], ['Eros, o Deus do Amor', 1981], ['Mulher Objeto', 1981],
  ['Coisas Eróticas', 1982], ['Amor Estranho Amor', 1982], ['A Reencarnação do Sexo', 1982],
  ['Volúpia de Mulher', 1984],
  // Segunda leva curada, de filmografias acadêmicas do gênero:
  ['Lua de Mel e Amendoim', 1971], ['O Enterro da Cafetina', 1971],
  ['Quando as Mulheres Paqueram', 1972], ['A Infidelidade ao Alcance de Todos', 1972],
  ['Karina, Objeto de Prazer', 1972], ['Os Garotos Virgens de Ipanema', 1973],
  ['Café na Cama', 1974], ['Macho e Fêmea', 1974], ['A Virgem e o Machão', 1974],
  ['Essa Gostosa Brincadeira a Dois', 1974], ['Pureza Proibida', 1974],
  ['A Ilha do Desejo', 1975], ['Um Varão Entre as Mulheres', 1975],
  ['As Secretárias Que Fazem de Tudo', 1975], ['Uma Mulata para Todos', 1975],
  ['Amadas e Violentadas', 1976], ['Possuídas pelo Pecado', 1976],
  ['As Massagistas Profissionais', 1976], ['Desquitadas em Lua de Mel', 1976],
  ['Já Não Se Faz Amor Como Antigamente', 1976], ['Gente Fina É Outra Coisa', 1977],
  ['Manicures a Domicílio', 1977], ['Escola Penal de Meninas Violentadas', 1977],
  ['Vítimas do Prazer', 1977], ['Emmanuelle Tropical', 1977],
  ['O Bom Marido', 1978], ['Os Embalos de Ipanema', 1978], ['As Taradas Atacam', 1978],
  ['Bonitas e Gostosas', 1978], ['Damas do Prazer', 1978], ['O Inseto do Amor', 1978],
  ['Mulher Mulher', 1979], ['Uma Cama para Sete Noivas', 1979], ['Amante Latino', 1979],
  ['Corpo Devasso', 1980], ['Bordel - Noites Proibidas', 1980], ['A Filha de Emmanuelle', 1980],
  ['O Gosto do Pecado', 1980], ['A Fêmea do Mar', 1980], ['Bonitinha, mas Ordinária', 1981],
  ['Bacanal', 1981], ['Delícias do Sexo', 1981], ['A Menina e o Estuprador', 1982],
  ['Perdida em Sodoma', 1982],
  // Terceira leva (v4.50.0):
  ['A Arte de Amar... Bem', 1970], ['O Donzelo', 1970],
  ['Os Maridos Traem... e as Mulheres Subtraem', 1970],
  ['Anjo Loiro', 1973], ['A Filha de Madame Betina', 1973],
  ['Toda Nudez Será Castigada', 1973], ['O Marido Virgem', 1974],
  ['As Delícias da Vida', 1974], ['O Poderoso Machão', 1974],
  ['A Noite das Fêmeas', 1976], ['As Meninas Querem... os Coroas Podem', 1976],
  ['O Mulherengo', 1976], ['As Taras de Todos Nós', 1979],
  ['A Dama da Zona', 1979], ['Os Rapazes da Difícil Vida Fácil', 1980],
  ['A Mulher Sensual', 1981], ['Fuk Fuk à Brasileira', 1986],
  ['O Dia do Gato', 1987], ['As Sete Vampiras', 1986],
  ['O Segredo da Múmia', 1982], ['O Escorpião Escarlate', 1990],
  ['Extremos do Prazer', 1984], ['Anjos do Arrabalde', 1987],
  ['Noite Vazia', 1964], ['O Corpo Ardente', 1966], ['As Amorosas', 1968],
  ['Palácio dos Anjos', 1970], ['As Deusas', 1972], ['O Anjo da Noite', 1974],
  ['O Desejo', 1975], ['Paixão e Sombras', 1977],
  ['O Casamento', 1975], ['Tudo Bem', 1978],
  ['A Estrela Sobe', 1974], ['Amor Bandido', 1979],
  ['O Beijo no Asfalto', 1981], ['Além da Paixão', 1986],
  ['Romance da Empregada', 1988],
  ['Jardim de Guerra', 1968], ['Piranhas do Asfalto', 1970],
  ['Navalha na Carne', 1970], ['Os Sete Gatinhos', 1980],
  ['Rio Babilônia', 1982],
  ['Ritual dos Sádicos', 1969], ['O Despertar da Besta', 1970],
  ['Finis Hominis', 1971], ['A Herança', 1971],
  ['Quando os Deuses Adormecem', 1972],
  ['Sexo e Sangue na Trilha do Tesouro', 1972],
  ['Inferno Carnal', 1977], ['Mundo Mercado do Sexo', 1979],
  ['Estupro', 1979], ['24 Horas de Sexo Explícito', 1985],
  ['48 Horas de Sexo Alucinante', 1987]
];

let pornochanchadaPoolCache = null;
const PORNOCHANCHADA_POOL_TTL = 6 * 60 * 60 * 1000;

async function resolvePornochanchadaClassics(key, fetchImpl, list = PORNOCHANCHADA_CLASSICS) {
  const found = await Promise.all(list.map(async ([title, year]) => {
    const data = await jsonFetch(tmdbUrl('/search/movie', key, {
      query: title, language: 'pt-BR', region: 'BR', include_adult: 'true',
      year: String(year), page: '1'
    }), fetchImpl).catch(() => null);
    const results = (data?.results || []).filter(item => item.poster_path);
    // Mesmo título pode existir em outro país/ano: exige idioma original
    // português e ano próximo do clássico procurado.
    const match = results.find(item => item.original_language === 'pt'
      && Math.abs(Number((item.release_date || '0').slice(0, 4)) - year) <= 1) || null;
    if (match) match._pornoCurated = true;
    return match;
  }));
  return found.filter(Boolean);
}

async function collectPornochanchadaPool(key, fetchImpl) {
  if (pornochanchadaPoolCache && Date.now() - pornochanchadaPoolCache.at < PORNOCHANCHADA_POOL_TTL) {
    return pornochanchadaPoolCache;
  }
  const firstClassics = resolvePornochanchadaClassics(key, fetchImpl, PORNOCHANCHADA_CLASSICS.slice(0, 24));
  const groups = await resolveEroticKeywordGroups(key, fetchImpl);
  const genreKeywords = await resolveKeywords('pornochanchada',
    ['pornochanchada', 'boca do lixo', 'sex comedy', 'erotic comedy', 'brazilian sexploitation'], key, fetchImpl);
  const hard = await resolveHardEroticKeywords(key, fetchImpl);
  const coreSub = [...(groups[0] || []), ...(groups[1] || []), ...genreKeywords];
  const themes = groups[2] || [];
  const base = {
    language: 'pt-BR', region: 'BR', include_adult: 'true', 'vote_count.gte': '0',
    with_origin_country: 'BR', with_original_language: 'pt',
    'primary_release_date.gte': '1968-01-01', 'primary_release_date.lte': '1990-12-31'
  };
  const sources = [];
  if (coreSub.length) {
    sources.push({ ...base, with_genres: '35', with_keywords: coreSub.join('|'), sort_by: 'vote_count.desc', pages: 25 });
    sources.push({ ...base, with_genres: '35', with_keywords: coreSub.join('|'), sort_by: 'popularity.desc', pages: 20 });
    sources.push({ ...base, with_genres: '35|10749', with_keywords: coreSub.join('|'), sort_by: 'vote_average.desc', 'vote_count.gte': '1', pages: 15 });
    sources.push({ ...base, with_genres: '35', with_keywords: coreSub.join('|'), sort_by: 'primary_release_date.asc', pages: 15 });
    sources.push({ ...base, with_genres: '35', with_keywords: coreSub.join('|'), sort_by: 'primary_release_date.desc', pages: 15 });
    sources.push({ ...base, with_genres: '18|10749', with_keywords: coreSub.join('|'), sort_by: 'popularity.desc', pages: 15 });
    sources.push({ ...base, with_genres: '18|10749', with_keywords: coreSub.join('|'), sort_by: 'primary_release_date.asc', pages: 15 });
  }
  if (themes.length) {
    sources.push({ ...base, with_genres: '35', with_keywords: themes.join('|'), sort_by: 'popularity.desc', pages: 20 });
    sources.push({ ...base, with_genres: '35|10749', with_keywords: themes.join('|'), sort_by: 'primary_release_date.asc', pages: 15 });
  }
  // Só faixa 18 brasileira como fonte (a 16 trazia comédia comum da
  // época); o gate ainda exige sinal erótico duro.
  sources.push({ ...base, with_genres: '35', certification_country: 'BR', certification: '18', sort_by: 'vote_count.desc', pages: 20 });
  sources.push({ ...base, with_genres: '35|10749', certification_country: 'BR', certification: '18', sort_by: 'primary_release_date.asc', pages: 15 });
  for (const [from, to] of [[1964, 1969], [1970, 1975], [1976, 1982], [1983, 1990]]) {
    sources.push({ ...base, with_genres: '35', with_keywords: coreSub.join('|'),
      'primary_release_date.gte': `${from}-01-01`, 'primary_release_date.lte': `${to}-12-31`,
      sort_by: 'vote_count.desc', pages: 12 });
    sources.push({ ...base, with_genres: '35|18|10749', with_keywords: coreSub.join('|'),
      'primary_release_date.gte': `${from}-01-01`, 'primary_release_date.lte': `${to}-12-31`,
      sort_by: 'primary_release_date.asc', pages: 10 });
  }
  if (genreKeywords.length) {
    sources.push({ ...base, with_genres: '35|18|10749', with_keywords: genreKeywords.join('|'), sort_by: 'popularity.desc', pages: 25 });
    sources.push({ ...base, with_keywords: genreKeywords.join('|'), sort_by: 'primary_release_date.asc', pages: 20 });
  }
  if (coreSub.length) {
    // Sem restrição de gênero: drama/terror erótico da Boca também é
    // pornochanchada quando o gate confirma comédia/keyword do gênero.
    sources.push({ ...base, with_keywords: coreSub.join('|'), sort_by: 'vote_count.desc', pages: 25 });
    sources.push({ ...base, with_keywords: coreSub.join('|'), sort_by: 'primary_release_date.asc', pages: 20 });
  }
  const requests = [];
  sources.forEach((source, sourceIndex) => {
    const { pages, ...params } = source;
    for (let page = 1; page <= pages; page++) requests.push({ params, sourceIndex, page });
  });
  // Busca por termo do gênero: cadastro obscuro sem keyword anuncia o
  // tema no título; época/idioma filtram, o gate decide.
  const queries = ['sexo', 'erótica', 'erótico', 'ninfas', 'taras', 'prazer',
    'desejo', 'cama', 'fêmea', 'virgem', 'pecado', 'tarada', 'gostosa',
    'libertina', 'paquera', 'empregada', 'secretária', 'massagista',
    'manicure', 'babá', 'vizinha', 'viúva', 'cangaceira', 'mulherengo'];
  queries.forEach((query, index) => {
    for (let page = 1; page <= 5; page++) {
      requests.push({
        path: '/search/movie', sourceIndex: -100 + index, page, search: true,
        params: { query, language: 'pt-BR', region: 'BR', include_adult: 'true' }
      });
    }
  });
  const state = makeProgressiveState({
    hard,
    pornoIds: new Set(genreKeywords),
    isPriority: item => Boolean(item._pornoCurated),
    itemFilter: item => {
      if (!item.poster_path || item.original_language !== 'pt') return false;
      const genres = Array.isArray(item.genre_ids) ? item.genre_ids : [];
      if (genres.includes(16) || genres.includes(10751) || genres.includes(99)) return false;
      const year = Number((item.release_date || '0').slice(0, 4));
      return year >= 1964 && year <= 1990;
    }
  });
  state.requests = sortProgressiveRequests(requests);
  state.classicsChunks = classicsChunkFns(PORNOCHANCHADA_CLASSICS, 24,
    slice => resolvePornochanchadaClassics(key, fetchImpl, slice), firstClassics);
  pornochanchadaPoolCache = state;
  return state;
}

// Gate da pornochanchada: curado, ou brasileiro da época com comédia
// (ou palavra-chave do gênero) E sinal erótico duro. Drama erótico
// brasileiro famoso (Gabriela) e comédia comum dos anos 70 ficam fora.
function isPornochanchada(detail, item, state) {
  if (EROTIC_MAINSTREAM_EXCLUDE.has(eroticTitleKey(detail, item))) return false;
  if (item?._pornoCurated) return true;
  const year = Number((item?.release_date || detail?.release_date || '0').slice(0, 4));
  if (year < 1964 || year > 1990) return false;
  if ((item?.original_language || detail?.original_language) !== 'pt') return false;
  const genres = (detail?.genres || []).map(g => g.id);
  const genreIds = genres.length ? genres : (item?.genre_ids || []);
  const ids = detailKeywordIds(detail);
  const pornoKw = ids.some(id => state.pornoIds.has(id));
  if (!genreIds.includes(35) && !pornoKw) return false;
  if (pornoKw) return true;
  if (hardEroticSignal(detail, item, state.hard)) return true;
  const certBR = (detail?.release_dates?.results || []).some(entry =>
    entry.iso_3166_1 === 'BR' && (entry.release_dates || [])
      .some(release => String(release.certification).startsWith('18')));
  const visual = ids.filter(id => state.hard.visualIds.has(id)).length;
  const medium = ids.filter(id => state.hard.mediumIds.has(id)).length;
  // Comédia brasileira da época com qualquer sinal erótico ou faixa
  // 18: o cadastro TMDB de pornochanchada obscura é pobre de keywords,
  // exigir dois sinais encolhia a fileira para menos de 100.
  return genreIds.includes(35) && (certBR || visual >= 1 || medium >= 1);
}

async function getPornochanchadaCatalog(skip, key, origin, fetchImpl) {
  const state = await collectPornochanchadaPool(key, fetchImpl);
  return progressivePage(state, skip,
    chunk => buildMetas('movie', chunk, key, origin, fetchImpl, '18', undefined,
      withIntensity((detail, item) => isPornochanchada(detail, item, state), state.hard,
        { themeIds: state.pornoIds, weights: { theme: 38, explicit: 30, visual: 14, genre: 18 } })).then(forceAdultBadge),
    key, fetchImpl);
}

// Sexploitation internacional: o equivalente estrangeiro das
// pornochanchadas no nível mais explícito que o TMDB permite — commedia
// sexy italiana, destape espanhol, cine de ficheras mexicano, confessions
// britânicas, sexploitation americano, pinku eiga, Category III de Hong
// Kong etc. Fileira privada, só na versão completa. O TMDB não cadastra
// pornografia explícita; o teto aqui é erótico forte de cinema
// (softcore/sexploitation). Para chegar nesse teto, o filtro é apertado:
// só palavras-chave fortes do gênero/visual (nada de adultério, luxúria,
// sedução ou "sex comedy" genérica, que traziam comédia leve mainstream),
// sem fonte por bilheteria, clássicos curados sem os títulos leves, e um
// gate final nos detalhes de cada título (flag adult do TMDB ou
// palavra-chave forte). Não-brasileiro
// (pornochanchada tem fileira própria), época clássica 1955-1999.
// Fontes amplas (global, por década, por país e por idioma, várias
// ordenações) intercaladas com a lista curada; títulos com flag adult e
// clássicos curados são priorizados na ordem (2 para 1), sem duplicar.
const INTL_SEX_COMEDY_CLASSICS = [
  // [título, ano, idioma original] — ordem misturada de propósito,
  // para a intercalação espalhar países e épocas.
  ['Malizia', 1973, 'it'], ['Porky\'s', 1981, 'en'], ['Bellas de noche', 1975, 'es'],
  ['Confessions of a Window Cleaner', 1974, 'en'], ['Emmanuelle', 1974, 'fr'],
  ['Faster, Pussycat! Kill! Kill!', 1965, 'en'], ['La liceale', 1975, 'it'],
  ['Mazurka på sengekanten', 1970, 'da'], ['Las ficheras', 1977, 'es'],
  ['Schulmädchen-Report: Was Eltern nicht für möglich halten', 1970, 'de'],
  ['Sex and Zen', 1991, 'cn'], ['Vixen!', 1968, 'en'], ['La poliziotta', 1974, 'it'],
  ['Los bingueros', 1979, 'es'], ['Carry On Camping', 1969, 'en'],
  ['Bilitis', 1977, 'fr'], ['Beyond the Valley of the Dolls', 1970, 'en'],
  ['Fäbodjäntan', 1978, 'sv'], ['La pulquería', 1981, 'es'],
  ['L\'insegnante', 1975, 'it'], ['Animal House', 1978, 'en'],
  ['Sex & Fury', 1973, 'ja'], ['El currante', 1983, 'es'],
  ['Confessions of a Pop Performer', 1975, 'en'], ['Supervixens', 1975, 'en'],
  ['Giovannona Coscialunga disonorata con onore', 1973, 'it'],
  ['Los caballeros de la cama redonda', 1973, 'es'], ['Blue Movie', 1971, 'nl'],
  ['Eis am Stiel', 1978, 'he'], ['Inga', 1968, 'sv'],
  ['La dottoressa del distretto militare', 1976, 'it'], ['Bachelor Party', 1984, 'en'],
  ['El día de los albañiles', 1984, 'es'], ['Adventures of a Taxi Driver', 1976, 'en'],
  ['Jeunes filles impudiques', 1973, 'fr'], ['Mondo Topless', 1966, 'en'],
  ['La professoressa di scienze naturali', 1976, 'it'], ['Tandlæge på sengekanten', 1971, 'da'],
  ['Las golfas del talón', 1982, 'es'], ['Hausfrauen-Report', 1971, 'de'],
  ['The Chinese Torture Chamber Story', 1994, 'cn'], ['Bad Girls Go to Hell', 1965, 'en'],
  ['Pierino contro tutti', 1981, 'it'], ['La escopeta nacional', 1978, 'es'],
  ['Percy', 1971, 'en'], ['Camille 2000', 1969, 'en'],
  ['Maridos en vacaciones', 1975, 'es'], ['La soldatessa alla visita militare', 1977, 'it'], ['Rektor på sengekanten', 1972, 'da'],
  ['Los verduleros', 1986, 'es'], ['Liebesgrüße aus der Lederhose', 1973, 'de'],
  ['Female Prisoner #701: Scorpion', 1972, 'ja'], ['Come Play with Me', 1977, 'en'],
  ['Il medico... la studentessa', 1976, 'it'], ['Private School', 1983, 'en'],
  ['Que vienen los socialistas', 1982, 'es'], ['Tendre et perverse Emanuelle', 1973, 'fr'],
  ['Beneath the Valley of the Ultra-Vixens', 1979, 'en'], ['Molly', 1977, 'sv'],
  ['El sexo me da risa', 1979, 'es'], ['La liceale nella classe dei ripetenti', 1978, 'it'],
  ['Carry On Abroad', 1972, 'en'], ['Score', 1974, 'en'],
  ['Drei Schwedinnen in Oberbayern', 1977, 'de'], ['La noche del hurto', 1976, 'es'],
  ['Screwballs', 1983, 'en'], ['Motorvej på sengekanten', 1972, 'da'],
  ['W la foca', 1982, 'it'], ['Todos al suelo', 1982, 'es'],
  ['Au Pair Girls', 1972, 'en'], ['The Lickerish Quartet', 1970, 'en'],
  ['Expertos en pinchazos', 1979, 'es'], ['School of the Holy Beast', 1974, 'ja'],
  ['Hot Dog... The Movie', 1984, 'en'], ['La dottoressa ci sta col colonnello', 1980, 'it'],
  ['Agítese antes de usarla', 1983, 'es'], ['Eskimo Nell', 1975, 'en'],
  ['Good Morning and... Goodbye!', 1967, 'en'], ['Hopla på sengekanten', 1976, 'da'],
  ['El liguero mágico', 1981, 'es'], ['Sunshine Reggae auf Ibiza', 1983, 'de'],
  ['Sex and Zen II', 1996, 'cn'], ['Double Agent 73', 1974, 'en'],
  ['Pierino colpisce ancora', 1982, 'it'], ['La corneta de mi general', 1989, 'es'],
  ['Confessions of a Driving Instructor', 1976, 'en'], ['Les jouisseuses', 1974, 'fr'],
  ['Muy macho', 1987, 'es'], ['La poliziotta della squadra del buon costume', 1979, 'it'],
  ['Hardbodies', 1984, 'en'], ['I Jomfruens tegn', 1973, 'da'],
  ['Cristóbal Colón, de oficio... descubridor', 1982, 'es'], ['Graf Porno bläst zum Zapfenstreich', 1974, 'de'],
  ['Hanzo the Razor: Sword of Justice', 1972, 'ja'], ['Adventures of a Plumber\'s Mate', 1978, 'en'],
  ['Il paramedico', 1982, 'it'], ['Zapped!', 1982, 'en'],
  ['Las perfumadas', 1983, 'es'], ['Carry On Girls', 1973, 'en'],
  ['Young Playthings', 1972, 'en'], ['Brigada explosiva', 1986, 'es'],
  ['La liceale seduce i professori', 1979, 'it'], ['Spring Break', 1983, 'en'],
  ['Sømænd på sengekanten', 1976, 'da'], ['El vecindario', 1981, 'es'],
  ['Keep It Up Downstairs', 1976, 'en'], ['Deadly Weapons', 1974, 'en'],
  ['La dottoressa preferisce i marinai', 1981, 'it'], ['Los matamonstruos en la mansión del terror', 1987, 'es'],
  ['My Tutor', 1983, 'en'], ['What\'s Up Nurse!', 1977, 'en'],
  ['Angel Guts: High School Coed', 1978, 'ja'], ['Duro y parejo en la casita de pecado', 1987, 'es'],
  ['La soldatessa alle grandi manovre', 1978, 'it'], ['Loose Screws', 1985, 'en'],
  ['Der må være en sengekant', 1975, 'da'], ['El ratero de la vecindad', 1982, 'es'],
  ['Intimate Games', 1976, 'en'], ['The Eternal Evil of Asia', 1995, 'cn'],
  ['L\'insegnante viene a casa', 1978, 'it'], ['Joysticks', 1983, 'en'],
  ['Las movidas del Mofles', 1987, 'es'], ['Carry On Dick', 1974, 'en'],
  ['Wet Rope Confession', 1979, 'ja'], ['Rambito y Rambón, primera misión', 1986, 'es'],
  ['La liceale al mare con l\'amica di papà', 1980, 'it'], ['Up the Creek', 1984, 'en'],
  ['I Tyrens tegn', 1974, 'da'], ['El manosanta está cargado', 1987, 'es'],
  ['The Ups and Downs of a Handyman', 1976, 'en'], ['Malibu Express', 1985, 'en'],
  ['La poliziotta a New York', 1981, 'it'], ['Los bañeros más locos del mundo', 1987, 'es'],
  ['Can You Keep It Up for a Week?', 1974, 'en'], ['Flower and Snake', 1974, 'ja'],
  ['Hard Ticket to Hawaii', 1987, 'en'], ['Pierino la peste alla riscossa!', 1982, 'it'],
  ['Bañeros II, la playa loca', 1989, 'es'], ['Confessions from a Holiday Camp', 1977, 'en'],
  ['Savage Beach', 1989, 'en'], ['La dottoressa di campagna', 1978, 'it'],
  ['Los extermineitors', 1989, 'es'], ['What\'s Up Superdoc!', 1978, 'en']
];

let intlSexComedyPoolCache = null;
const INTL_SEX_COMEDY_POOL_TTL = 6 * 60 * 60 * 1000;

// Comédia leve mainstream que estava na lista curada e saiu no aperto do
// filtro para o nível mais explícito: teen/sex comedy americana, Carry On,
// farça política espanhola e comédia familiar argentina da época.
const INTL_LIGHT_MAINSTREAM_EXCLUDE = new Set([
  "Porky's", 'Carry On Camping', 'Animal House', 'Bachelor Party',
  'Revenge of the Nerds', 'Carry On Abroad', 'Carry On Girls', 'Carry On Dick',
  'Private School', 'Zapped!', 'Spring Break', 'Hot Dog... The Movie',
  'Joysticks', 'Up the Creek', 'Screwballs', 'Loose Screws', 'Hardbodies',
  'My Tutor', 'Los bingueros', 'La escopeta nacional',
  'Cristóbal Colón, de oficio... descubridor', 'Que vienen los socialistas',
  'Brigada explosiva', 'Los extermineitors', 'Bañeros II, la playa loca',
  'Los bañeros más locos del mundo', 'El manosanta está cargado',
  'Rambito y Rambón, primera misión', 'Los matamonstruos en la mansión del terror'
]);

const INTL_CLASSICS_FILTERED = INTL_SEX_COMEDY_CLASSICS.filter(([title]) => !INTL_LIGHT_MAINSTREAM_EXCLUDE.has(title)).concat([
  // Neo-sexploitation moderno (pós-1999), mesmo nível explícito.
  ['The Love Witch', 2016, 'en'], ['Viva', 2015, 'en'],
  ['The Duke of Burgundy', 2014, 'en'], ['Knife + Heart', 2018, 'fr'],
  ['After Blue', 2021, 'fr'], ['X', 2022, 'en'], ['Pearl', 2022, 'en'],
  ['Love Lies Bleeding', 2024, 'en'], ['Challengers', 2024, 'en'],
  ['The Handmaiden', 2016, 'ko'], ['Elle', 2016, 'fr'],
  ['Raw', 2016, 'fr'], ['Titane', 2021, 'fr'], ['Benedetta', 2021, 'fr'],
  // Metzger/Borowczyk/Brass/Franco/Rollin (v4.50.0): núcleo clássico
  // do sexploitation autoral, garantido por curadoria.
  ['The Image', 1975, 'fr'], ['Maîtresse', 1976, 'fr'], ['Score', 1974, 'en'],
  ['Camille 2000', 1969, 'en'], ['The Lickerish Quartet', 1970, 'en'],
  ['Therese and Isabelle', 1968, 'en'], ['The Alley Cats', 1966, 'de'],
  ['Carmen, Baby', 1967, 'en'], ['Little Mother', 1973, 'en'],
  ['The Story of Joanna', 1975, 'en'], ['Barbara Broadcast', 1977, 'en'],
  ['La bête', 1975, 'fr'], ['Contes immoraux', 1973, 'fr'],
  ['La marge', 1976, 'fr'], ["Intérieur d'un couvent", 1978, 'fr'],
  ['Les héroïnes du mal', 1979, 'fr'], ['Ars amandi', 1983, 'fr'],
  ["Cérémonie d'amour", 1987, 'fr'],
  ['Monella', 1998, 'it'], ['Trasgredire', 2000, 'it'],
  ["Senso '45", 2002, 'it'], ['Paprika', 1991, 'it'],
  ['Fermo posta Tinto Brass', 1995, 'it'], ["L'uomo che guarda", 1994, 'it'],
  ['Miranda', 1985, 'it'], ['Salon Kitty', 1976, 'it'],
  ['Macumba sexual', 1983, 'es'], ['Gemidos de placer', 1983, 'es'],
  ['La noche de los sexos abiertos', 1983, 'es'], ['El sexo está loco', 1982, 'es'],
  ['Botas negras, látigo de cuero', 1983, 'es'],
  ['Lilian, la virgen pervertida', 1984, 'es'], ['Esclavas del crimen', 1986, 'es'],
  ['Inquisición', 1976, 'es'],
  ['Les démoniaques', 1974, 'fr'], ['La nuit des traquées', 1980, 'fr'],
  ['Fascination', 1979, 'fr'], ['Lèvres de sang', 1975, 'fr'],
  ['La vampire nue', 1970, 'fr'], ['Le frisson des vampires', 1971, 'fr'],
  ['Requiem pour un vampire', 1971, 'fr'], ['La rose de fer', 1973, 'fr'],
  ['La morte vivante', 1982, 'fr'], ['Les deux orphelines vampires', 1997, 'fr'],
  ['La fiancée de Dracula', 2002, 'fr']
]);

async function resolveIntlSexComedyClassics(key, fetchImpl, classics = INTL_CLASSICS_FILTERED) {
  const found = await Promise.all(classics.map(async ([title, year, lang]) => {
    const data = await jsonFetch(tmdbUrl('/search/movie', key, {
      query: title, language: 'pt-BR', region: 'BR', include_adult: 'true',
      year: String(year), page: '1'
    }), fetchImpl).catch(() => null);
    const results = (data?.results || []).filter(item => item.poster_path);
    // Mesmo título pode existir em outro país/ano: exige idioma original
    // do clássico procurado e ano próximo.
    const match = results.find(item => item.original_language === lang
      && Math.abs(Number((item.release_date || '0').slice(0, 4)) - year) <= 1) || null;
    // Curado e já filtrado à mão: passa no gate de explicitidade e é
    // priorizado na ordem da fileira.
    if (match) match._intlCurated = true;
    return match;
  }));
  return found.filter(Boolean);
}

// Gate final de explicitidade, aplicado nos detalhes de cada título:
// passa quem é curado, tem flag adult do TMDB ou tem palavra-chave forte
// (gênero sexploitation/softcore/hardcore/pink ou visual explícito).
// Certificação não entra no gate: faixa adulta em algum país também é
// comum em filme mainstream e vazava título fora da categoria (ex.:
// Taxi Driver). Quem só tem palavra-chave genérica ("erotic", "nudity"
// solta) e nenhum desses sinais fica fora — é onde a comédia leve caía.
function isExplicitIntl(detail, item, hard, genreIds) {
  if (EROTIC_MAINSTREAM_EXCLUDE.has(eroticTitleKey(detail, item))) return false;
  if (item?._intlCurated) return true;
  const ids = detailKeywordIds(detail);
  const hasGenreKw = ids.some(id => genreIds.has(id));
  const votes = Number(detail?.vote_count ?? item?.vote_count) || 0;
  if (votes > 2500 && item?.adult !== true && detail?.adult !== true && !hasGenreKw) return false;
  // Sexploitation de verdade: flag adult, palavra-chave do gênero, ou
  // clássico da época (<=1999) com dois sinais visuais. Explícito
  // autoral moderno (Ninfomaníaca, Secretária, 8mm) não é
  // sexploitation e tem fileira própria.
  if (item?.adult === true || detail?.adult === true) return true;
  if (hasGenreKw) return true;
  const year = Number((item?.release_date || detail?.release_date || '0').slice(0, 4));
  const visual = ids.filter(id => hard.visualIds.has(id)).length;
  return year <= 1999 && visual >= 2;
}

async function collectIntlSexComedyPool(key, fetchImpl) {
  if (intlSexComedyPoolCache && Date.now() - intlSexComedyPoolCache.at < INTL_SEX_COMEDY_POOL_TTL) {
    return intlSexComedyPoolCache;
  }
  // Só palavra-chave forte: gênero sexploitation/softcore/hardcore/pink e
  // visual explícito. O grupo genérico ("erotic", "nudity" solta) entra
  // raso só como candidato — o gate nos detalhes decide. Os grupos fracos
  // antigos (adultério, luxúria, sedução, sexualidade, prostituição,
  // "sex comedy" genérica) saíram: eram eles que traziam comédia leve.
  const firstClassics = resolveIntlSexComedyClassics(key, fetchImpl, INTL_CLASSICS_FILTERED.slice(0, 24));
  const [specific, visual, generic] = await Promise.all([
    resolveKeywords('intl-sexploitation-specific',
      // Sem "pornography" sozinha: é keyword temática (filme que mostra
      // cinema pornô entra, ex.: Taxi Driver), não de gênero explícito.
      ['sexploitation', 'sexploitation film', 'softcore', 'softcore pornography',
       'hardcore', 'hardcore pornography', 'pornographic film',
       'adult film', 'pink film', 'pinku eiga', 'roman porno', 'nudie cutie',
       'italian sex comedy', 'sex film', 'category iii', 'destape',
       'cine de ficheras', 'nunsploitation', 'women in prison',
       'rape and revenge', 'nazisploitation', 'roughie', 'mondo film'],
      key, fetchImpl),
    resolveKeywords('intl-sexploitation-visual',
      // Sem keyword temática da indústria ("porn industry", "sex
      // industry", "fetish"): ela marca filme SOBRE o tema e trazia
      // mainstream para dentro do gate.
      ['female nudity', 'male nudity', 'sex scene', 'simulated sex', 'striptease',
       'lap dance', 'erotic dance', 'topless', 'bdsm',
       'dominatrix', 'nymphomaniac', 'nymphomania', 'stripper'],
      key, fetchImpl),
    resolveKeywords('intl-sexploitation-generic',
      ['erotic', 'erotica', 'erotic film', 'nudity'],
      key, fetchImpl)
  ]);
  const strongIds = new Set([...specific, ...visual]);
  const strong = [...specific, ...visual];
  const hard = await resolveHardEroticKeywords(key, fetchImpl);
  // Erotic thriller/horror não fazem sexploitation (Instinto Selvagem
  // vazava por aí): passe de gênero só sexploitation/softcore/pink etc.
  const intlGenreIds = new Set(specific);
  const base = {
    language: 'pt-BR', region: 'BR', include_adult: 'true', 'vote_count.gte': '0',
    // Sexploitation clássico vive em comédia, drama, terror, thriller e
    // romance; ação/crime entram pela fonte específica (Category III,
    // softcore de ação). Animação/família/documentário ficam fora no filtro.
    with_genres: '35|18|27|53|10749',
    'primary_release_date.gte': '1955-01-01', 'primary_release_date.lte': '2026-12-31'
  };
  const sources = [];
  const addSource = (params, pages, tier) => { if (params.with_keywords) sources.push({ ...params, pages, tier }); };
  if (specific.length) {
    const kw = specific.join('|');
    addSource({ ...base, with_keywords: kw, sort_by: 'vote_count.desc' }, 50, 'specific');
    addSource({ ...base, with_keywords: kw, sort_by: 'popularity.desc' }, 50, 'specific');
    addSource({ ...base, with_keywords: kw, sort_by: 'vote_average.desc', 'vote_count.gte': '3' }, 25, 'specific');
    addSource({ ...base, with_keywords: kw, sort_by: 'primary_release_date.asc' }, 40, 'specific');
    addSource({ ...base, with_keywords: kw, sort_by: 'primary_release_date.desc' }, 25, 'specific');
    // Ação/crime com palavra-chave específica do gênero (Category III de
    // Hong Kong, pinku de ação, softcore de ação americano).
    addSource({ ...base, with_genres: '28|80', with_keywords: kw, sort_by: 'popularity.desc' }, 15, 'specific');
    addSource({ ...base, with_genres: '28|80', with_keywords: kw, sort_by: 'primary_release_date.asc' }, 10, 'specific');
  }
  if (visual.length) {
    const kw = visual.join('|');
    addSource({ ...base, with_keywords: kw, sort_by: 'vote_count.desc' }, 40, 'visual');
    addSource({ ...base, with_keywords: kw, sort_by: 'popularity.desc' }, 40, 'visual');
    addSource({ ...base, with_keywords: kw, sort_by: 'vote_average.desc', 'vote_count.gte': '3' }, 20, 'visual');
    addSource({ ...base, with_keywords: kw, sort_by: 'primary_release_date.asc' }, 30, 'visual');
    addSource({ ...base, with_keywords: kw, sort_by: 'primary_release_date.desc' }, 20, 'visual');
  }
  if (generic.length) {
    // Candidatos pelo termo genérico: só ficam se o gate nos detalhes
    // confirmar sinal forte (flag adult ou keyword forte).
    const kw = generic.join('|');
    addSource({ ...base, with_keywords: kw, sort_by: 'popularity.desc' }, 25, 'generic');
    addSource({ ...base, with_keywords: kw, sort_by: 'primary_release_date.asc' }, 20, 'generic');
  }
  if (strong.length) {
    const kw = strong.join('|');
    // Certificação adulta por país: NC-17/X americano, R18 britânico,
    // VM18 italiano, X espanhol. Fonte rasa, mas é o sinal mais
    // explícito que o cadastro do TMDB oferece. Faixa 18 comum fica
    // fora: é mainstream demais e vazava título fora da categoria.
    for (const [country, cert] of [['US', 'NC-17'], ['US', 'X'], ['GB', 'R18'],
      ['IT', 'VM18'], ['ES', 'X']]) {
      addSource({ ...base, with_keywords: kw, certification_country: country, certification: cert, sort_by: 'popularity.desc' }, 5, 'specific');
    }
    // Por década: aprofunda cada época além do que a ordenação global alcança.
    for (const [from, to] of [[1955, 1969], [1970, 1979], [1980, 1989], [1990, 1999], [2000, 2026]]) {
      const decade = {
        ...base, with_keywords: kw,
        'primary_release_date.gte': `${from}-01-01`, 'primary_release_date.lte': `${to}-12-31`
      };
      addSource({ ...decade, sort_by: 'popularity.desc' }, 8, 'strong');
      addSource({ ...decade, sort_by: 'primary_release_date.asc' }, 5, 'strong');
    }
    // Por país: garante variedade e obscuros locais que a fonte global
    // esconde; país de origem estrangeiro também exclui o Brasil.
    const countries = [
      ['IT', 4, 3], ['US', 4, 3], ['ES', 4, 3], ['FR', 4, 3], ['MX', 4, 3],
      ['GB', 4, 3], ['DE', 3, 2], ['JP', 3, 2], ['HK', 3, 2], ['AR', 3, 2],
      ['DK', 3, 2], ['SE', 3, 2], ['NL', 3, 2], ['PH', 3, 2], ['KR', 3, 2],
      ['GR', 2, 2], ['TR', 2, 2], ['TW', 2, 2], ['CA', 2, 2], ['AU', 2, 2]
    ];
    for (const [country, popPages, ascPages] of countries) {
      const byCountry = { ...base, with_keywords: kw, with_origin_country: country };
      addSource({ ...byCountry, sort_by: 'popularity.desc' }, popPages, 'strong');
      addSource({ ...byCountry, sort_by: 'primary_release_date.asc' }, ascPages, 'strong');
    }
    const moreCountries = ['IN', 'TH', 'ID', 'MY', 'PL', 'CZ', 'HU', 'RU', 'FI', 'NO',
      'BE', 'AT', 'CH', 'IE', 'NZ', 'ZA', 'EG', 'IL', 'VE', 'CO', 'PE', 'CL', 'UY', 'PR', 'DO', 'CU'];
    for (const country of moreCountries) {
      const byCountry = { ...base, with_keywords: kw, with_origin_country: country };
      addSource({ ...byCountry, sort_by: 'popularity.desc' }, 2, 'strong');
      addSource({ ...byCountry, sort_by: 'primary_release_date.asc' }, 1, 'strong');
    }
    // Por idioma original: alcança coproduções e cadastros sem país de
    // origem preenchido, que a fonte por país perde.
    const languages = ['it', 'es', 'fr', 'de', 'ja', 'da', 'sv', 'nl', 'ko', 'zh',
      'cn', 'tr', 'el', 'tl', 'th', 'hi', 'id', 'pl', 'cs', 'fi'];
    for (const lang of languages) {
      const byLang = { ...base, with_keywords: kw, with_original_language: lang };
      addSource({ ...byLang, sort_by: 'popularity.desc' }, 3, 'strong');
      addSource({ ...byLang, sort_by: 'primary_release_date.asc' }, 2, 'strong');
    }
  }
  const requests = [];
  sources.forEach((source, sourceIndex) => {
    const { pages, tier, ...params } = source;
    for (let page = 1; page <= pages; page++) requests.push({ params, sourceIndex, page, tier });
  });
  const state = makeProgressiveState({
    strongIds,
    isPriority: item => item.adult === true || Boolean(item._intlCurated),
    itemFilter: item => {
      if (!item.poster_path) return false;
      if (item.original_language === 'pt') return false;
      if (/^(carry on\b|porky's|american pie|animal house|revenge of the nerds|bachelor party|some like it hot)/i
        .test(item.original_title || item.title || '')) return false;
      const genres = Array.isArray(item.genre_ids) ? item.genre_ids : [];
      if (genres.includes(16) || genres.includes(10751) || genres.includes(99)) return false;
      if (genres.length && !genres.some(genre => [35, 18, 27, 53, 10749, 28, 80].includes(genre))) return false;
      const year = Number((item.release_date || '0').slice(0, 4));
      return year >= 1955 && year <= 2026;
    }
  });
  state.hard = hard;
  state.intlGenreIds = intlGenreIds;
  state.requests = sortProgressiveRequests(requests);
  state.classicsChunks = classicsChunkFns(INTL_CLASSICS_FILTERED, 24,
    slice => resolveIntlSexComedyClassics(key, fetchImpl, slice), firstClassics);
  intlSexComedyPoolCache = state;
  return state;
}

async function getIntlSexComedyCatalog(skip, key, origin, fetchImpl) {
  const state = await collectIntlSexComedyPool(key, fetchImpl);
  return progressivePage(state, skip,
    chunk => buildMetas('movie', chunk, key, origin, fetchImpl, '18', undefined,
      withIntensity((detail, item) => isExplicitIntl(detail, item, state.hard, state.intlGenreIds), state.hard,
        { themeIds: state.intlGenreIds, weights: { theme: 36, explicit: 32, visual: 14, genre: 16 } })).then(forceAdultBadge),
    key, fetchImpl);
}

// Thriller erótico: suspense/crime/noir com erotismo forte, foco na era
// de ouro do nicho (anos 80/90, do cinema mainstream ao obscuro de
// locadora/vídeo), com raízes no giallo/noir dos anos 70 e cauda até
// 2005. Fileira privada, só na versão completa. Não é cópia da
// Sexploitation Internacional (comédia/sexploitation clássico) nem da
// Eróticos geral: aqui o gate final exige gênero thriller, mistério ou
// crime nos detalhes do título E sinal erótico forte (clássico curado,
// flag adult do TMDB, palavra-chave forte do gênero/visual ou
// certificação adulta NC-17/X/R18/VM18). Comédia erótica sem suspense
// fica fora. O TMDB não cadastra pornografia explícita; o teto é erótico
// forte de cinema. Fontes amplas (palavra-chave x gênero, década, país,
// idioma, várias ordenações) intercaladas com a lista curada; curados e
// flag adult priorizados na ordem (2 para 1), sem duplicar.
const EROTIC_THRILLER_CLASSICS = [
  // [título, ano, idioma original] — ordem misturada de propósito,
  // para a intercalação espalhar países e épocas.
  ['Basic Instinct', 1992, 'en'], ['Fatal Attraction', 1987, 'en'],
  ['Body Heat', 1981, 'en'], ['Profondo rosso', 1975, 'it'],
  ['Dressed to Kill', 1980, 'en'], ['Body Double', 1984, 'en'],
  ['The Bird with the Crystal Plumage', 1970, 'it'], ['Blue Velvet', 1986, 'en'],
  ['Jade', 1995, 'en'], ['Color of Night', 1994, 'en'],
  ['Disclosure', 1994, 'en'], ['The Last Seduction', 1994, 'en'],
  ['Bound', 1996, 'en'], ['Wild Things', 1998, 'en'],
  ['Mulholland Drive', 2001, 'en'], ['Lost Highway', 1997, 'en'],
  ['Wild at Heart', 1990, 'en'], ['The Hot Spot', 1990, 'en'],
  ['After Dark, My Sweet', 1990, 'en'], ['Romeo Is Bleeding', 1993, 'en'],
  ['China Moon', 1994, 'en'], ['Malice', 1993, 'en'],
  ['Sliver', 1993, 'en'], ['Guilty as Sin', 1993, 'en'],
  ['The Temp', 1993, 'en'], ['Consenting Adults', 1992, 'en'],
  ['Final Analysis', 1992, 'en'], ['Shattered', 1991, 'en'],
  ['Deceived', 1991, 'en'], ['Whispers in the Dark', 1992, 'en'],
  ['Jennifer Eight', 1992, 'en'], ['Klute', 1971, 'en'],
  ['Night Moves', 1975, 'en'], ['Chinatown', 1974, 'en'],
  ['Torso', 1973, 'it'], ['Lo strano vizio della Signora Wardh', 1971, 'it'],
  ['Tutti i colori del buio', 1972, 'it'], ['Una lucertola con la pelle di donna', 1971, 'it'],
  ['Sette orchidee macchiate di rosso', 1972, 'it'], ['Cosa avete fatto a Solange?', 1972, 'it'],
  ['Perché quelle strane gocce di sangue sul corpo di Jennifer?', 1972, 'it'],
  ['Nude per l\'assassino', 1975, 'it'], ['La morte ha fatto l\'uovo', 1968, 'it'],
  ['Giornata nera per l\'ariete', 1971, 'it'], ['La corta notte delle bambole di vetro', 1971, 'it'],
  ['Chi l\'ha vista morire?', 1972, 'it'], ['Don\'t Look Now', 1973, 'en'],
  ['Il profumo della signora in nero', 1974, 'it'], ['Autopsy', 1975, 'it'],
  ['Gatti rossi in un labirinto di vetro', 1975, 'it'], ['Spasmo', 1974, 'it'],
  ['Le boucher', 1970, 'fr'], ['Série noire', 1979, 'fr'],
  ['Mortelle randonnée', 1983, 'fr'], ['L\'été meurtrier', 1983, 'fr'],
  ['Monsieur Hire', 1989, 'fr'], ['Nikita', 1990, 'fr'],
  ['La cérémonie', 1995, 'fr'], ['Nettoyage à sec', 1997, 'fr'],
  ['Sur mes lèvres', 2001, 'fr'], ['Swimming Pool', 2003, 'fr'],
  ['Tesis', 1996, 'es'], ['Abre los ojos', 1997, 'es'],
  ['La ardilla roja', 1993, 'es'], ['Amantes', 1991, 'es'],
  ['Matador', 1986, 'es'], ['La ley del deseo', 1987, 'es'],
  ['¡Átame!', 1989, 'es'], ['Carne trémula', 1997, 'es'],
  ['Intacto', 2001, 'es'], ['Audition', 1999, 'ja'],
  ['Ai no korīda', 1976, 'ja'], ['Ai no bōrei', 1978, 'ja'],
  ['Oldboy', 2003, 'ko'], ['Naked Killer', 1992, 'cn'],
  ['The Untold Story', 1993, 'cn'], ['Daughter of Darkness', 1993, 'cn'],
  ['Red to Kill', 1994, 'cn'], ['Poison Ivy', 1992, 'en'],
  ['The Crush', 1993, 'en'], ['Boxing Helena', 1993, 'en'],
  ['Animal Instincts', 1992, 'en'], ['Mirror Images', 1992, 'en'],
  ['Night Eyes', 1990, 'en'], ['Dangerous Touch', 1994, 'en'],
  ['Secret Games', 1992, 'en'], ['Wild Cactus', 1993, 'en'],
  ['Body Chemistry', 1990, 'en'], ['Inner Sanctum', 1991, 'en'],
  ['Scorned', 1994, 'en'], ['Sexual Response', 1992, 'en'],
  ['The Other Woman', 1992, 'en'], ['Victim of Desire', 1995, 'en'],
  ['Friend of the Family', 1995, 'en'], ['The Maddening', 1995, 'en'],
  ['Female Perversions', 1996, 'en'], ['Delta of Venus', 1995, 'en'],
  ['Two Moon Junction', 1988, 'en'], ['Wild Orchid', 1989, 'en'],
  ['Zandalee', 1991, 'en'], ['Original Sin', 2001, 'en'],
  ['Femme Fatale', 2002, 'en'], ['In the Cut', 2003, 'en'],
  ['Unfaithful', 2002, 'en'], ['The Cooler', 2003, 'en'],
  ['Palmetto', 1998, 'en'], ['U Turn', 1997, 'en'],
  ['Red Rock West', 1993, 'en'], ['The Getaway', 1994, 'en'],
  ['True Romance', 1993, 'en'], ['Natural Born Killers', 1994, 'en'],
  ['Kalifornia', 1993, 'en'], ['A Perfect World', 1993, 'en'],
  ['Sea of Love', 1989, 'en'], ['The Big Easy', 1986, 'en'],
  ['Angel Heart', 1987, 'en'], ['No Way Out', 1987, 'en'],
  ['Someone to Watch Over Me', 1987, 'en'], ['Black Widow', 1987, 'en'],
  ['The Bedroom Window', 1987, 'en'], ['Crimes of Passion', 1984, 'en'],
  ['Thief of Hearts', 1984, 'en'], ['Tightrope', 1984, 'en'],
  ['Cat People', 1982, 'en'], ['The Postman Always Rings Twice', 1981, 'en'],
  ['Cutter\'s Way', 1981, 'en'], ['Eyewitness', 1981, 'en'],
  ['American Gigolo', 1980, 'en'], ['Cruising', 1980, 'en'],
  ['Hardcore', 1979, 'en'], ['The Late Show', 1977, 'en'],
  ['Farewell, My Lovely', 1975, 'en'], ['The Long Goodbye', 1973, 'en'],
  ['The Friends of Eddie Coyle', 1973, 'en'], ['Charley Varrick', 1973, 'en']
];

// Neo-noir/crime famoso com sexo pontual que estava na curadoria e não
// é thriller erótico: sai da lista (o gate duro também barra).
const THRILLER_LIGHT_EXCLUDE = new Set([
  'Klute', 'Chinatown', 'Night Moves', 'Jennifer Eight', 'Shattered',
  'Deceived', 'Final Analysis', 'Consenting Adults', 'The Temp', 'Malice',
  'Guilty as Sin', 'A Perfect World', 'The Friends of Eddie Coyle',
  'Charley Varrick', 'The Long Goodbye', 'Farewell, My Lovely',
  'The Late Show', 'Eyewitness', "Cutter's Way", 'Nikita', 'La cérémonie',
  'Tesis', 'Abre los ojos', 'Intacto', 'Audition', 'Oldboy',
  'True Romance', 'Natural Born Killers', 'Kalifornia', 'The Getaway',
  'U Turn', 'Red Rock West', 'Palmetto', 'The Cooler', 'Sea of Love',
  'The Big Easy', 'No Way Out', 'Someone to Watch Over Me',
  'The Bedroom Window', 'Tightrope', 'Thief of Hearts', 'Le boucher',
  'Série noire', 'Mortelle randonnée', 'Monsieur Hire', 'Nettoyage à sec',
  'Sur mes lèvres', 'Swimming Pool', 'La ardilla roja', 'Mulholland Drive',
  'Lost Highway', 'Wild at Heart', 'After Dark, My Sweet', 'Romeo Is Bleeding',
  'China Moon', 'Whispers in the Dark', 'The Crush', 'Poison Ivy',
  'Boxing Helena', 'Female Perversions', 'Black Widow', 'The Hot Spot'
]);
const EROTIC_THRILLER_FILTERED = EROTIC_THRILLER_CLASSICS
  .filter(([title]) => !THRILLER_LIGHT_EXCLUDE.has(title)).concat([
    // Thriller erótico moderno, mesmo critério.
    ['Gone Girl', 2014, 'en'], ['The Girl on the Train', 2016, 'en'],
    ['Deep Water', 2022, 'en'], ['Fair Play', 2023, 'en'],
    ['Sanctuary', 2023, 'en'], ['Saltburn', 2023, 'en'],
    ['Babygirl', 2024, 'en'], ['The Handmaiden', 2016, 'ko'],
    ['Elle', 2016, 'fr'], ['Knife + Heart', 2018, 'fr'],
    ['Love Lies Bleeding', 2024, 'en'], ['Challengers', 2024, 'en'],
    ['Looking for Mr. Goodbar', 1977, 'en'], ['The Fan', 1981, 'en'],
    ['Still of the Night', 1982, 'en'], ['The Morning After', 1986, 'en'],
    ['Masquerade', 1988, 'en'], ['D.O.A.', 1988, 'en'],
    ['The Presidio', 1988, 'en'], ['Physical Evidence', 1989, 'en'],
    ['Impulse', 1990, 'en'], ['Love Crimes', 1992, 'en'],
    ['Bitter Moon', 1992, 'fr'], ['The Advocate', 1993, 'fr'],
    ['Dream Lover', 1993, 'en'], ['Playmaker', 1994, 'en'],
    ['Illegal in Blue', 1995, 'en'], ['Head Above Water', 1996, 'en'],
    ['The Rich Man\'s Wife', 1996, 'en'], ['Diabolique', 1996, 'en'],
    ['The Last Time I Committed Suicide', 1997, 'en'], ['This World, Then the Fireworks', 1997, 'en'],
    ['Wild Things 2', 2004, 'en'], ['Where the Truth Lies', 2005, 'en'],
    ['Basic Instinct 2', 2006, 'en'], ['The Black Dahlia', 2006, 'en'],
    ['Chloe', 2009, 'en'], ['The Housemaid', 2010, 'ko'],
    ['The Skin I Live In', 2011, 'es'], ['Stoker', 2013, 'en'],
    ['The Double', 2013, 'en'], ['The Guest', 2014, 'en'],
    // Giallo erótico e thriller erótico moderno (v4.50.0):
    ['La ragazza che sapeva troppo', 1963, 'it'],
    ["Sei donne per l'assassino", 1964, 'it'],
    ['Una lucertola con la pelle di donna', 1971, 'it'],
    ['La tarantola dal ventre nero', 1971, 'it'],
    ["Giornata nera per l'ariete", 1971, 'it'],
    ['La corta notte delle bambole di vetro', 1971, 'it'],
    ["Chi l'ha vista morire?", 1972, 'it'],
    ['Cosa avete fatto a Solange?', 1972, 'it'],
    ['Quattro mosche di velluto grigio', 1971, 'it'],
    ['Il gatto a nove code', 1971, 'it'], ['Tenebre', 1982, 'it'],
    ['Opera', 1987, 'it'], ['Non ho sonno', 2000, 'it'],
    ['La sindrome di Stendhal', 1996, 'it'],
    ['Lo squartatore di New York', 1982, 'it'], ['Murderock', 1984, 'it'],
    ['Body Puzzle', 1992, 'it'], ['Un delitto poco comune', 1988, 'it'],
    ['La casa con la scala nel buio', 1983, 'it'],
    ['Assassinio al cimitero etrusco', 1982, 'it'],
    ["L'assassino ha riservato nove poltrone", 1974, 'it'],
    ['La polizia chiede aiuto', 1974, 'it'], ['Cani arrabbiati', 1974, 'it'],
    ['La settima donna', 1978, 'it'],
    ["L'ultimo treno della notte", 1975, 'it'],
    ['La casa sperduta nel parco', 1980, 'it'],
    ['The Girl with the Dragon Tattoo', 2011, 'en'],
    ['Män som hatar kvinnor', 2009, 'sv'],
    ['Flickan som lekte med elden', 2009, 'sv'],
    ['Luftslottet som sprängdes', 2009, 'sv'], ['Hodejegerne', 2011, 'no'],
    ['Kvinden i buret', 2013, 'da'], ['Fasandræberne', 2014, 'da'],
    ['Flaskepost fra P', 2016, 'da'], ['Journal 64', 2018, 'da'],
    ['Thelma', 2017, 'no'], ['El cuerpo', 2012, 'es'],
    ['Demonlover', 2002, 'fr'], ['Boarding Gate', 2007, 'fr'],
    ['Carlos', 2010, 'fr'], ['Personal Shopper', 2016, 'en'],
    ['Black Swan', 2010, 'en'], ['Enemy', 2013, 'en'],
    ['Chugyeokja', 2008, 'ko'], ['Angmareul boatda', 2010, 'ko'],
    ['Heojil kyolshim', 2022, 'ko'], ['Tsumetai nettaigyo', 2010, 'ja'],
    ['Koi no tsumi', 2011, 'ja'], ['Ai naki mori de sakebe', 2019, 'ja'],
    ['Kurīpī', 2016, 'ja']
  ]);

let eroticThrillerPoolCache = null;
const EROTIC_THRILLER_POOL_TTL = 6 * 60 * 60 * 1000;
// Thriller, mistério e crime: o esqueleto de suspense da categoria.
const THRILLER_GENRES = [53, 9648, 80];

async function resolveEroticThrillerClassics(key, fetchImpl, list = EROTIC_THRILLER_CLASSICS) {
  const found = await Promise.all(list.map(async ([title, year, lang]) => {
    const data = await jsonFetch(tmdbUrl('/search/movie', key, {
      query: title, language: 'pt-BR', region: 'BR', include_adult: 'true',
      year: String(year), page: '1'
    }), fetchImpl).catch(() => null);
    const results = (data?.results || []).filter(item => item.poster_path);
    // Mesmo título pode existir em outro país/ano: exige idioma original
    // do clássico procurado e ano próximo.
    const match = results.find(item => item.original_language === lang
      && Math.abs(Number((item.release_date || '0').slice(0, 4)) - year) <= 1) || null;
    // Curado e já filtrado à mão: passa no gate e é priorizado na ordem.
    if (match) match._thrillerCurated = true;
    return match;
  }));
  return found.filter(Boolean);
}

// Gate final da categoria, aplicado nos detalhes de cada título: precisa
// ser suspense de verdade (gênero thriller/mistério/crime) E ter sinal
// erótico forte (curado, flag adult, palavra-chave forte ou certificação
// adulta NC-17/X/R18/VM18). É isso que separa a fileira da Sexploitation
// Internacional (comédia/sexploitation sem suspense cai aqui) e da
// Eróticos geral (drama/romance erótico sem crime/suspense também cai).
function isEroticThriller(detail, item, hard) {
  if (EROTIC_MAINSTREAM_EXCLUDE.has(eroticTitleKey(detail, item))) return false;
  if (item?._thrillerCurated) return true;
  const genreIds = (detail?.genres || []).map(genre => genre.id);
  const itemGenres = Array.isArray(item?.genre_ids) ? item.genre_ids : [];
  const genres = genreIds.length ? genreIds : itemGenres;
  if (!genres.some(genre => THRILLER_GENRES.includes(genre))) return false;
  if ((Number(detail?.vote_count ?? item?.vote_count) || 0) < 15) return false;
  // Suspense + sinal erótico DURO. Keyword média sozinha (erotic,
  // femme fatale, neo-noir) não passa mais: era o vazamento do
  // neo-noir famoso sem erotismo central.
  return hardEroticSignal(detail, item, hard, undefined, { noAdultAlone: true });
}

async function collectEroticThrillerPool(key, fetchImpl) {
  if (eroticThrillerPoolCache && Date.now() - eroticThrillerPoolCache.at < EROTIC_THRILLER_POOL_TTL) {
    return eroticThrillerPoolCache;
  }
  const firstClassics = resolveEroticThrillerClassics(key, fetchImpl, EROTIC_THRILLER_FILTERED.slice(0, 24));
  const [eroticThriller, strong, visual, noir, generic, nudityOnly] = await Promise.all([
    resolveKeywords('thriller-erotic-specific', ['erotic thriller'], key, fetchImpl),
    resolveKeywords('thriller-erotic-strong',
      ['sexploitation', 'sexploitation film', 'softcore', 'softcore pornography',
       'hardcore', 'hardcore pornography', 'pornographic film', 'adult film',
       'pink film', 'pinku eiga', 'roman porno', 'erotic horror', 'sex film'],
      key, fetchImpl),
    resolveKeywords('thriller-erotic-visual',
      ['female nudity', 'male nudity', 'sex scene', 'simulated sex', 'striptease',
       'lap dance', 'erotic dance', 'topless', 'bdsm', 'dominatrix',
       'nymphomaniac', 'nymphomania', 'stripper'],
      key, fetchImpl),
    // Candidatos noir/obsessão: só ficam se o gate confirmar sinal forte.
    resolveKeywords('thriller-erotic-noir',
      ['femme fatale', 'neo-noir', 'film noir', 'sexual obsession',
       'obsessive love', 'erotic mystery', 'erotic drama'],
      key, fetchImpl),
    resolveKeywords('thriller-erotic-generic',
      ['erotic', 'erotica', 'erotic film'],
      key, fetchImpl),
    // "nudity" sozinha é só candidata: suspense mainstream com nudez
    // pontual não é thriller erótico sem outro sinal forte.
    resolveKeywords('thriller-erotic-nudity', ['nudity'], key, fetchImpl)
  ]);
  const strongIds = new Set([...eroticThriller, ...strong, ...visual]);
  const mediumIds = new Set([...noir, ...generic.filter(id => !strongIds.has(id))]);
  const base = {
    language: 'pt-BR', region: 'BR', include_adult: 'true', 'vote_count.gte': '0',
    'primary_release_date.gte': '1955-01-01', 'primary_release_date.lte': '2026-12-31'
  };
  const sources = [];
  const addSource = (params, pages) => { if (params.with_keywords) sources.push({ ...params, pages }); };
  // Palavra-chave x gênero de suspense: cada gênero separado, porque no
  // discover gênero com vírgula é E e com barra é OU — separar garante
  // fontes fundas de thriller, de mistério e de crime.
  const groupSources = (ids, popPages, votePages, ascPages, descPages) => {
    if (!ids.length) return;
    const kw = ids.join('|');
    for (const genre of THRILLER_GENRES) {
      const byGenre = { ...base, with_keywords: kw, with_genres: String(genre) };
      addSource({ ...byGenre, sort_by: 'vote_count.desc' }, popPages);
      addSource({ ...byGenre, sort_by: 'popularity.desc' }, popPages);
      if (votePages) addSource({ ...byGenre, sort_by: 'vote_average.desc', 'vote_count.gte': '3' }, votePages);
      if (ascPages) addSource({ ...byGenre, sort_by: 'primary_release_date.asc' }, ascPages);
      if (descPages) addSource({ ...byGenre, sort_by: 'primary_release_date.desc' }, descPages);
    }
  };
  groupSources(eroticThriller, 25, 10, 15, 10);
  groupSources(strong, 20, 5, 10, 5);
  groupSources(visual, 30, 5, 15, 5);
  groupSources(noir, 15, 5, 8, 5);
  groupSources(generic, 12, 0, 8, 0);
  groupSources(nudityOnly, 5, 0, 3, 0);
  const strongKw = [...eroticThriller, ...strong, ...visual].join('|');
  if (strongKw) {
    const thrillerGenres = THRILLER_GENRES.join('|');
    // Certificação adulta por país com palavra-chave forte e suspense.
    for (const [country, cert] of [['US', 'NC-17'], ['US', 'X'], ['GB', 'R18'],
      ['IT', 'VM18'], ['ES', 'X']]) {
      addSource({ ...base, with_keywords: strongKw, with_genres: thrillerGenres,
        certification_country: country, certification: cert, sort_by: 'popularity.desc' }, 3);
    }
    // Por década: aprofunda cada época além da ordenação global, com
    // peso nos anos 80/90, a era de ouro do thriller erótico.
    for (const [from, to, popPages, ascPages] of [[1955, 1979, 8, 5], [1980, 1989, 10, 6],
      [1990, 1999, 10, 6], [2000, 2009, 8, 5], [2010, 2026, 8, 5]]) {
      const decade = {
        ...base, with_keywords: strongKw, with_genres: thrillerGenres,
        'primary_release_date.gte': `${from}-01-01`, 'primary_release_date.lte': `${to}-12-31`
      };
      addSource({ ...decade, sort_by: 'popularity.desc' }, popPages);
      addSource({ ...decade, sort_by: 'primary_release_date.asc' }, ascPages);
    }
    // Por país: variedade e obscuros locais (giallo italiano, noir
    // francês/espanhol, Category III, pinku de suspense etc.).
    const countries = [
      ['US', 4, 3], ['IT', 4, 3], ['FR', 4, 3], ['ES', 4, 3], ['GB', 3, 2],
      ['DE', 3, 2], ['JP', 3, 2], ['HK', 3, 2], ['MX', 3, 2], ['BR', 3, 2],
      ['KR', 3, 2], ['AR', 2, 2], ['CA', 2, 2], ['AU', 2, 2], ['NL', 2, 2],
      ['DK', 2, 2], ['SE', 2, 2], ['PH', 2, 2], ['TR', 2, 2], ['GR', 2, 2],
      ['TW', 2, 2], ['IN', 2, 1], ['TH', 2, 1], ['PL', 2, 1],
      ['BE', 2, 1], ['AT', 2, 1], ['CH', 2, 1], ['FI', 2, 1], ['NO', 2, 1],
      ['PT', 2, 1], ['CZ', 2, 1], ['HU', 2, 1], ['IE', 2, 1], ['NZ', 2, 1],
      ['CO', 2, 1], ['PE', 2, 1], ['CL', 2, 1], ['UY', 2, 1], ['ZA', 2, 1],
      ['IL', 2, 1], ['ID', 2, 1], ['MY', 2, 1], ['RU', 2, 1], ['UA', 2, 1],
      ['RO', 2, 1], ['BG', 2, 1], ['HR', 2, 1], ['RS', 2, 1]
    ];
    for (const [country, popPages, ascPages] of countries) {
      const byCountry = { ...base, with_keywords: strongKw, with_genres: thrillerGenres, with_origin_country: country };
      addSource({ ...byCountry, sort_by: 'popularity.desc' }, popPages);
      addSource({ ...byCountry, sort_by: 'primary_release_date.asc' }, ascPages);
    }
    // Por idioma original: alcança coproduções e cadastros sem país de
    // origem preenchido, que a fonte por país perde.
    const languages = ['en', 'it', 'fr', 'es', 'de', 'ja', 'ko', 'zh', 'cn',
      'pt', 'da', 'sv', 'nl', 'tr', 'el', 'tl', 'pl', 'cs', 'hu', 'fi', 'no',
      'th', 'hi', 'id', 'he', 'ar', 'ru', 'uk', 'ro', 'bg', 'hr', 'sr'];
    for (const lang of languages) {
      const byLang = { ...base, with_keywords: strongKw, with_genres: thrillerGenres, with_original_language: lang };
      addSource({ ...byLang, sort_by: 'popularity.desc' }, 2);
      addSource({ ...byLang, sort_by: 'primary_release_date.asc' }, 1);
    }
  }
  const requests = [];
  sources.forEach((source, sourceIndex) => {
    const { pages, ...params } = source;
    for (let page = 1; page <= pages; page++) requests.push({ params, sourceIndex, page });
  });
  const hard = await resolveHardEroticKeywords(key, fetchImpl);
  const state = makeProgressiveState({
    hard,
    strongIds,
    mediumIds,
    isPriority: item => item.adult === true || Boolean(item._thrillerCurated),
    itemFilter: item => {
      if (!item.poster_path) return false;
      const genres = Array.isArray(item.genre_ids) ? item.genre_ids : [];
      if (genres.includes(10751) || genres.includes(99)) return false;
      if (genres.includes(16)) return false;
      if (genres.length && !genres.some(genre => THRILLER_GENRES.includes(genre))) return false;
      if ((Number(item.vote_count) || 0) < 15) return false;
      const year = Number((item.release_date || '0').slice(0, 4));
      return year >= 1955 && year <= 2026;
    }
  });
  state.requests = sortProgressiveRequests(requests);
  state.classicsChunks = classicsChunkFns(EROTIC_THRILLER_FILTERED, 24,
    slice => resolveEroticThrillerClassics(key, fetchImpl, slice), firstClassics);
  eroticThrillerPoolCache = state;
  return state;
}

async function getEroticThrillerCatalog(skip, key, origin, fetchImpl) {
  const state = await collectEroticThrillerPool(key, fetchImpl);
  return progressivePage(state, skip,
    chunk => buildMetas('movie', chunk, key, origin, fetchImpl, '18', undefined,
      withIntensity((detail, item) => isEroticThriller(detail, item, state.hard), state.hard,
        { weights: { explicit: 30, visual: 15, genre: 26, medium: 7 },
          bonus: (detail, item) => {
            const genres = (detail?.genres || []).map(g => g.id);
            const g = genres.length ? genres : (item?.genre_ids || []);
            return g.filter(id => THRILLER_GENRES.includes(id)).length * 9;
          } })).then(forceAdultBadge),
    key, fetchImpl);
}

// Vampiros eróticos: terror gótico de vampiro/Drácula/Nosferatu com
// erotismo forte, dos clássicos da Hammer e do euro-horror aos obscuros
// e modernos adultos. Fileira privada, só na versão completa. Gate final
// exige sinal de vampiro (palavra-chave ou título Drácula/Nosferatu/
// vampiro) E sinal erótico (curado, flag adult, palavra-chave forte,
// certificação adulta, ou palavra-chave erótica média somada a terror/
// thriller). Filme de vampiro comum sem erotismo fica fora, assim como
// terror erótico sem vampiro/gótico. TMDB não cadastra pornografia
// explícita; teto é erótico forte de cinema.
const EROTIC_VAMPIRE_CLASSICS = [
  ['Et mourir de plaisir', 1960, 'fr'], ['L\'amante del vampiro', 1960, 'it'], ['La vampire nue', 1970, 'fr'],
  ['The Vampire Lovers', 1970, 'en'],
  ['Vampyros Lesbos', 1971, 'de'], ['Lust for a Vampire', 1971, 'en'],
  ['Twins of Evil', 1971, 'en'], ['Countess Dracula', 1971, 'en'],
  ['Daughters of Darkness', 1971, 'fr'], ['La noche de Walpurgis', 1971, 'es'],
  ['La saga de los Drácula', 1972, 'es'], ['La novia ensangrentada', 1972, 'es'],
  ['Ceremonia sangrienta', 1973, 'es'], ['El gran amor del conde Drácula', 1973, 'es'],
  ['Vampire Circus', 1972, 'en'], ['Vampyres', 1974, 'en'], ['La comtesse noire', 1973, 'fr'],
  ['Les avaleuses', 1973, 'fr'], ['Dracula\'s Virgin Lovers', 1973, 'en'],
  ['Blood for Dracula', 1974, 'en'], ['El espanto surge de la tumba', 1973, 'es'],
  ['The Hunger', 1983, 'en'], ['Bordello of Blood', 1996, 'en'],
  ['The Velvet Vampire', 1971, 'en'], ['Count Dracula', 1970, 'en'],
  ['Dracula, Prisoner of Frankenstein', 1972, 'es'], ['Vampire Ecstasy', 1973, 'de'],
  ['The Devil\'s Nightmare', 1971, 'fr'], ['A Virgin Among the Living Dead', 1973, 'fr'],
  ['The Bare Breasted Countess', 1973, 'fr'], ['Vampires', 1979, 'fr'], ['Erzsébet Báthory', 1974, 'fr'],
  ['Lèvres de sang', 1975, 'fr'], ['Fascination', 1979, 'fr'],
  ['Requiem for a Vampire', 1971, 'fr'], ['Le frisson des vampires', 1971, 'fr'], ['Lips of Blood', 1975, 'fr'],
  ['Alucarda', 1977, 'es'], ['Lemora: A Child\'s Tale of the Supernatural', 1973, 'en'],
  ['Martin', 1977, 'en'], ['Subspecies', 1991, 'en'],
  ['Bloodstone: Subspecies II', 1993, 'en'], ['Bloodlust: Subspecies III', 1994, 'en'],
  ['Vampire Journals', 1997, 'en'], ['Embrace of the Vampire', 1995, 'en'],
  ['Queen of the Damned', 2002, 'en'],
  ['Bakjwi', 2009, 'ko'], ['Kiss of the Damned', 2012, 'en'],
  ['The Addiction', 1995, 'en'], ['Nadja', 1994, 'en'], ['Habit', 1995, 'en'],
  // Segunda leva (v4.50.0):
  ['Taste the Blood of Dracula', 1970, 'en'], ['Scars of Dracula', 1970, 'en'],
  ['Dracula A.D. 1972', 1972, 'en'], ['The Satanic Rites of Dracula', 1973, 'en'],
  ['The Legend of the 7 Golden Vampires', 1974, 'en'],
  ["L'ultima preda del vampiro", 1960, 'it'],
  ['La strage dei vampiri', 1962, 'it'], ["La cripta e l'incubo", 1964, 'it'],
  ["Il plenilunio delle vergini", 1973, 'it'],
  ['La sanguisuga conduce la danza', 1975, 'it'],
  ['Nosferatu a Venezia', 1988, 'it'], ['Dracula 3D', 2012, 'it'],
  ['La hija de Drácula', 1972, 'es'], ['Jonathan', 1970, 'de'],
  ['Les deux orphelines vampires', 1997, 'fr'],
  ['La fiancée de Dracula', 2002, 'fr'], ['La morte vivante', 1982, 'fr'],
  ['Santo contra las mujeres vampiro', 1962, 'es'],
  ['La venganza de las mujeres vampiro', 1970, 'es'],
  ['El vampiro y el sexo', 1969, 'es'], ['El imperio de Drácula', 1967, 'es'],
  ['La invasión de los vampiros', 1963, 'es'],
  ['Placer sangriento', 1967, 'es'], ['Sangre de vírgenes', 1967, 'es'],
  ['As Sete Vampiras', 1986, 'pt'],
  ['Vamp', 1986, 'en'], ['Embrace the Darkness', 1999, 'en'],
  ['Embrace the Darkness II', 2002, 'en'],
  ["Countess Dracula's Orgy of Blood", 2004, 'en'],
  ['Blood Scarab', 2008, 'en'], ['The Moth Diaries', 2011, 'en'],
  ['Subspecies 4: Bloodstorm', 1998, 'en'],
  ['Subspecies V: Blood Rise', 2023, 'en'],
  ['Carmilla', 2019, 'en'], ['The Carmilla Movie', 2017, 'en'],
  ['Vampire Girl vs. Frankenstein Girl', 2009, 'ja'],
  ['Bandh Darwaza', 1990, 'hi'], ['Veerana', 1988, 'hi'],
  ["Drakula İstanbul'da", 1953, 'tr'], ['Karanlık Sular', 1993, 'tr'],
  ['Upír z Feratu', 1982, 'cs'], ['Frostbiten', 2006, 'sv'],
  ['La orgía de los muertos', 1973, 'es'],
  ['La rebelión de las muertas', 1973, 'es'], ['Inquisición', 1976, 'es']
];

let eroticVampirePoolCache = null;
const EROTIC_VAMPIRE_POOL_TTL = 6 * 60 * 60 * 1000;

async function resolveEroticVampireClassics(key, fetchImpl, list = EROTIC_VAMPIRE_CLASSICS) {
  const found = await Promise.all(list.map(async ([title, year, lang]) => {
    const data = await jsonFetch(tmdbUrl('/search/movie', key, {
      query: title, language: 'pt-BR', region: 'BR', include_adult: 'true',
      year: String(year), page: '1'
    }), fetchImpl).catch(() => null);
    const results = (data?.results || []).filter(item => item.poster_path);
    const match = results.find(item => item.original_language === lang
      && Math.abs(Number((item.release_date || '0').slice(0, 4)) - year) <= 1)
      || results.find(item => Math.abs(Number((item.release_date || '0').slice(0, 4)) - year) <= 1) || null;
    if (match) match._vampireCurated = true;
    return match;
  }));
  return found.filter(Boolean);
}

function isEroticVampire(detail, item, vampireIds, hard) {
  if (EROTIC_MAINSTREAM_EXCLUDE.has(eroticTitleKey(detail, item))) return false;
  const earlyTitle = `${detail?.title || item?.title || ''} ${detail?.original_title || item?.original_title || ''}`.toLowerCase();
  if (/bloodrayne|flesh for frankenstein|carne per frankenstein|carne para frankenstein|love at first bite|desejos à primeira mordida|docteur jekyll/.test(earlyTitle)) return false;
  if (item?._vampireCurated) return true;
  const keywords = detailKeywordIds(detail);
  const titleText = `${detail?.title || item?.title || ''} ${detail?.original_title || item?.original_title || ''}`.toLowerCase();
  const vampireByTitle = /(dracula|drácula|nosferatu|vampir|vampyr|karnstein|countess dracula|condesa drácula)/.test(titleText);
  const vampireSignal = vampireByTitle || keywords.some(id => vampireIds.has(id));
  if (!vampireSignal) return false;
  if ((Number(detail?.vote_count ?? item?.vote_count) || 0) < 8) return false;
  // Vampiro + sinal erótico DURO: "erotic" solto e nudez pontual de
  // gótico mainstream não passam mais.
  return hardEroticSignal(detail, item, hard, undefined, { noAdultAlone: true });
}

async function collectEroticVampirePool(key, fetchImpl) {
  if (eroticVampirePoolCache && Date.now() - eroticVampirePoolCache.at < EROTIC_VAMPIRE_POOL_TTL) {
    return eroticVampirePoolCache;
  }
  const firstClassics = resolveEroticVampireClassics(key, fetchImpl, EROTIC_VAMPIRE_CLASSICS.slice(0, 24));
  const [vampire, gothic, strong, visual, medium] = await Promise.all([
    resolveKeywords('vampire-erotic-vampire',
      ['vampire', 'dracula', 'nosferatu', 'female vampire', 'lesbian vampire',
       'vampire hunter', 'vampirism', 'count dracula', 'vampire bite', 'bloodsucking',
       'carmilla', 'bathory', 'elizabeth bathory', 'countess bathory',
       'blood drinking', 'bloodsucker', 'vampire lesbian', 'erotic vampire'],
      key, fetchImpl),
    resolveKeywords('vampire-erotic-gothic',
      ['gothic horror', 'gothic', 'undead', 'bloodlust', 'vampire sex',
       'hammer horror', 'euro horror', 'lesbian horror', 'gothic romance'],
      key, fetchImpl),
    resolveKeywords('vampire-erotic-strong',
      ['erotic horror', 'sexploitation', 'sexploitation film', 'softcore',
       'softcore pornography', 'hardcore', 'hardcore pornography',
       'pornographic film', 'adult film', 'pink film', 'pinku eiga',
       'roman porno', 'sex film', 'erotic thriller'],
      key, fetchImpl),
    resolveKeywords('vampire-erotic-visual',
      ['female nudity', 'male nudity', 'sex scene', 'simulated sex',
       'striptease', 'erotic dance', 'topless', 'bdsm', 'fetish'],
      key, fetchImpl),
    resolveKeywords('vampire-erotic-medium',
      ['erotic', 'erotica', 'erotic film', 'erotic drama', 'erotic romance',
       'seduction', 'sexuality', 'sexual desire', 'nudity', 'lesbianism',
       'nymphomaniac', 'voyeurism'],
      key, fetchImpl)
  ]);
  const vampireIds = new Set([...vampire, ...gothic]);
  const strongIds = new Set([...strong, ...visual]);
  const mediumIds = new Set(medium.filter(id => !strongIds.has(id)));
  const vampKw = [...vampireIds].join('|');
  const strongKw = [...strongIds].join('|');
  const mediumKw = [...mediumIds].join('|');
  const base = {
    language: 'pt-BR', region: 'BR', include_adult: 'true', 'vote_count.gte': '0',
    'primary_release_date.gte': '1931-01-01', 'primary_release_date.lte': '2026-12-31'
  };
  const sources = [];
  const addSource = (params, pages) => { if (params.with_keywords) sources.push({ ...params, pages }); };
  const combo = (eroticKw, pop, vote, asc, desc) => {
    if (!vampKw || !eroticKw) return;
    const kw = `${vampKw},${eroticKw}`;
    addSource({ ...base, with_keywords: kw, sort_by: 'vote_count.desc' }, pop);
    addSource({ ...base, with_keywords: kw, sort_by: 'popularity.desc' }, pop);
    if (vote) addSource({ ...base, with_keywords: kw, sort_by: 'vote_average.desc', 'vote_count.gte': '3' }, vote);
    if (asc) addSource({ ...base, with_keywords: kw, sort_by: 'primary_release_date.asc' }, asc);
    if (desc) addSource({ ...base, with_keywords: kw, sort_by: 'primary_release_date.desc' }, desc);
    // Terror gótico é o esqueleto clássico do nicho.
    addSource({ ...base, with_keywords: kw, with_genres: '27', sort_by: 'popularity.desc' }, pop);
    addSource({ ...base, with_keywords: kw, with_genres: '27', sort_by: 'primary_release_date.asc' }, asc);
  };
  combo(strongKw, 15, 6, 10, 6);
  combo(mediumKw, 15, 6, 10, 6);
  if (vampKw) {
    // Vampiro + terror sem keyword erótica na fonte: o gate nos detalhes
    // decide (adult/keyword forte/certificação adulta).
    addSource({ ...base, with_keywords: vampKw, with_genres: '27', sort_by: 'popularity.desc' }, 12);
    addSource({ ...base, with_keywords: vampKw, with_genres: '27', sort_by: 'primary_release_date.asc' }, 12);
    addSource({ ...base, with_keywords: vampKw, sort_by: 'popularity.desc' }, 12);
    addSource({ ...base, with_keywords: vampKw, sort_by: 'primary_release_date.asc' }, 12);
    addSource({ ...base, with_keywords: vampKw, sort_by: 'vote_count.desc' }, 10);
    addSource({ ...base, with_keywords: vampKw, sort_by: 'vote_average.desc', 'vote_count.gte': '3' }, 15);
    for (const [country, cert] of [['US', 'NC-17'], ['US', 'X'], ['GB', 'R18'], ['IT', 'VM18'], ['ES', 'X']]) {
      addSource({ ...base, with_keywords: vampKw, certification_country: country,
        certification: cert, sort_by: 'popularity.desc' }, 3);
    }
  }
  const allEroticKw = [...strongIds, ...mediumIds].join('|');
  if (vampKw && allEroticKw) {
    const kw = `${vampKw},${allEroticKw}`;
    for (const [from, to, pop, asc] of [[1931, 1969, 6, 5], [1970, 1979, 8, 6],
      [1980, 1989, 8, 6], [1990, 1999, 8, 6], [2000, 2026, 6, 4]]) {
      const decade = { ...base, with_keywords: kw,
        'primary_release_date.gte': `${from}-01-01`, 'primary_release_date.lte': `${to}-12-31` };
      addSource({ ...decade, sort_by: 'popularity.desc' }, pop);
      addSource({ ...decade, sort_by: 'primary_release_date.asc' }, asc);
    }
    const countries = ['US', 'GB', 'IT', 'FR', 'ES', 'DE', 'MX', 'JP', 'HK',
      'BR', 'AR', 'CA', 'AU', 'KR', 'PH', 'TR', 'DK', 'SE', 'NL', 'BE', 'AT',
      'CH', 'FI', 'NO', 'PL', 'CZ', 'HU', 'GR', 'PT', 'IE', 'NZ', 'IN', 'TH',
      'ID', 'TW', 'IL', 'ZA', 'CO', 'PE', 'CL', 'UY', 'PR', 'DO', 'CU', 'VE',
      'RU', 'UA', 'RO', 'BG', 'HR', 'RS', 'SK', 'SI', 'EG'];
    for (const country of countries) {
      const byCountry = { ...base, with_keywords: kw, with_origin_country: country };
      addSource({ ...byCountry, sort_by: 'popularity.desc' }, 3);
      addSource({ ...byCountry, sort_by: 'primary_release_date.asc' }, 2);
    }
    const languages = ['en', 'it', 'fr', 'es', 'de', 'ja', 'pt', 'ko', 'zh', 'da',
      'sv', 'nl', 'tr', 'fa', 'cs', 'pl', 'hu', 'el', 'hi', 'th', 'id', 'tl',
      'he', 'ar', 'ru', 'uk', 'ro', 'bg', 'hr', 'sr', 'fi', 'no', 'sk', 'sl'];
    for (const lang of languages) {
      const byLang = { ...base, with_keywords: kw, with_original_language: lang };
      addSource({ ...byLang, sort_by: 'popularity.desc' }, 2);
      addSource({ ...byLang, sort_by: 'primary_release_date.asc' }, 1);
    }
  }
  if (strongKw) {
    addSource({ ...base, with_keywords: strongKw, with_genres: '27', sort_by: 'popularity.desc' }, 20);
    addSource({ ...base, with_keywords: strongKw, with_genres: '27', sort_by: 'primary_release_date.asc' }, 20);
  }
  const requests = [];
  sources.forEach((source, sourceIndex) => {
    const { pages, ...params } = source;
    for (let page = 1; page <= pages; page++) requests.push({ params, sourceIndex, page });
  });
  // Buscas por título (Drácula/vampiro/Nosferatu...) entram como fontes
  // próprias no mesmo fluxo progressivo, antes das fontes discover.
  const searchQueries = ['dracula', 'vampire', 'vampiro', 'nosferatu', 'vampyros',
    'countess', 'karnstein', 'carmilla', 'bathory', 'báthory', 'vampira',
    'vampiras', 'drácula', 'lesbian vampire', 'vampire lovers', 'condesa'];
  searchQueries.forEach((query, index) => {
    for (let page = 1; page <= 4; page++) {
      requests.push({
        path: '/search/movie', sourceIndex: -100 + index, page, search: true,
        params: { query, language: 'pt-BR', region: 'BR', include_adult: 'true' }
      });
    }
  });
  const hard = await resolveHardEroticKeywords(key, fetchImpl);
  const state = makeProgressiveState({
    vampireIds,
    hard,
    strongIds,
    mediumIds,
    priorityRatio: 3,
    isPriority: item => item.adult === true || Boolean(item._vampireCurated),
    itemFilter: (item, request) => {
      if (!item.poster_path) return false;
      if ((Number(item.vote_count) || 0) < 8) return false;
      const genres = Array.isArray(item.genre_ids) ? item.genre_ids : [];
      if (genres.includes(10751) || genres.includes(99) || genres.includes(16)) return false;
      const year = Number((item.release_date || '0').slice(0, 4));
      return year >= 1931 && year <= 2026;
    }
  });
  state.requests = sortProgressiveRequests(requests);
  state.classicsChunks = classicsChunkFns(EROTIC_VAMPIRE_CLASSICS, 24,
    slice => resolveEroticVampireClassics(key, fetchImpl, slice), firstClassics);
  eroticVampirePoolCache = state;
  return state;
}

async function getEroticVampireCatalog(skip, key, origin, fetchImpl) {
  const state = await collectEroticVampirePool(key, fetchImpl);
  return progressivePage(state, skip,
    chunk => buildMetas('movie', chunk, key, origin, fetchImpl, '18', undefined,
      withIntensity((detail, item) => isEroticVampire(detail, item, state.vampireIds, state.hard), state.hard,
        { themeIds: state.vampireIds, weights: { theme: 24, explicit: 32, visual: 15, genre: 18 } })).then(forceAdultBadge),
    key, fetchImpl);
}

// Cenas explícitas: cinema NÃO pornográfico (mainstream/autoral) conhecido
// por cenas explícitas — sexo não simulado ou quase, nudez frontal, cenas
// que geraram polêmica/censura, NC-17/X por conteúdo sexual. Fileira
// privada, só na versão completa. O TMDB não marca "cena explícita" de
// forma completa, então o critério é curadoria ampla de títulos conhecidos
// pelo conceito + sinais do TMDB (palavra-chave de sexo não simulado/
// explícito, certificação adulta, flag adult com drama/romance e votos).
// Pornografia/sexploitation genérico (já coberto nas outras fileiras) e
// erótico leve sem cena explícita conhecida ficam fora pelo gate.
const EXPLICIT_SCENES_CLASSICS = [
  ['Ekstase', 1933, 'cs'], ['Et Dieu... créa la femme', 1956, 'fr'],
  ['Suna no onna', 1964, 'ja'], ['Tystnaden', 1963, 'sv'], ['Persona', 1966, 'sv'],
  ['Blow-Up', 1966, 'en'], ['Belle de Jour', 1967, 'fr'], ['Week End', 1967, 'fr'],
  ['Jag är nyfiken – en film i gult', 1967, 'sv'], ['Teorema', 1968, 'it'],
  ['If....', 1968, 'en'], ['The Killing of Sister George', 1968, 'en'], ['Flesh', 1968, 'en'],
  ['Midnight Cowboy', 1969, 'en'], ['Women in Love', 1969, 'en'], ['La caduta degli dei', 1969, 'it'],
  ['Fellini Satyricon', 1969, 'it'], ['Beyond the Valley of the Dolls', 1970, 'en'],
  ['Performance', 1970, 'en'], ['Zabriskie Point', 1970, 'en'], ['Walkabout', 1971, 'en'],
  ['The Devils', 1971, 'en'], ['A Clockwork Orange', 1971, 'en'], ['Carnal Knowledge', 1971, 'en'],
  ['WR: Misterije organizma', 1971, 'sr'], ['Pink Flamingos', 1972, 'en'],
  ['Ultimo tango a Parigi', 1972, 'it'], ["Don't Look Now", 1973, 'en'],
  ['La grande abbuffata', 1973, 'it'], ['Il portiere di notte', 1974, 'it'],
  ['Sweet Movie', 1974, 'en'], ['Salò, or the 120 Days of Sodom', 1975, 'it'],
  ['Dona Flor e Seus Dois Maridos', 1976, 'pt'], ['Ai no korīda', 1976, 'ja'],
  ['Novecento', 1976, 'it'], ['La Dernière Femme', 1976, 'fr'], ['A Dama do Lotação', 1978, 'pt'],
  ['Ai no bōrei', 1978, 'ja'], ['Die Blechtrommel', 1979, 'de'], ['Caligula', 1979, 'en'],
  ['Eu Te Amo', 1981, 'pt'], ['Possession', 1981, 'en'],
  ['The Postman Always Rings Twice', 1981, 'en'], ['Body Heat', 1981, 'en'],
  ['Cat People', 1982, 'en'], ['The Hunger', 1983, 'en'], ['Body Double', 1984, 'en'],
  ['Blue Velvet', 1986, 'en'], ['37°2 le matin', 1986, 'fr'], ['9½ Weeks', 1986, 'en'],
  ['Angel Heart', 1987, 'en'], ['Fatal Attraction', 1987, 'en'],
  ['The Unbearable Lightness of Being', 1988, 'en'],
  ['The Cook, the Thief, His Wife & Her Lover', 1989, 'en'], ['¡Átame!', 1989, 'es'],
  ['Henry & June', 1990, 'en'], ['Wild at Heart', 1990, 'en'],
  ["L'Amant", 1992, 'fr'], ['Damage', 1992, 'en'], ['Jamón Jamón', 1992, 'es'],
  ['Bad Lieutenant', 1992, 'en'], ['Basic Instinct', 1992, 'en'], ['The Piano', 1993, 'en'],
  ['Short Cuts', 1993, 'en'], ['Showgirls', 1995, 'en'], ['Trainspotting', 1996, 'en'],
  ['Breaking the Waves', 1996, 'en'], ['The Pillow Book', 1996, 'en'], ['Crash', 1996, 'en'],
  ['Boogie Nights', 1997, 'en'], ['Idioterne', 1998, 'da'], ['Romance', 1999, 'fr'],
  ['Pola X', 1999, 'fr'], ['Eyes Wide Shut', 1999, 'en'], ['Baise-moi', 2000, 'fr'],
  ['American Psycho', 2000, 'en'], ['Requiem for a Dream', 2000, 'en'],
  ['Intimacy', 2001, 'en'], ['La Pianiste', 2001, 'fr'], ['Lucía y el sexo', 2001, 'es'],
  ['Y tu mamá también', 2001, 'es'], ['Madame Satã', 2002, 'pt'], ['Irréversible', 2002, 'fr'],
  ['Secretary', 2002, 'en'], ['Unfaithful', 2002, 'en'], ['Ken Park', 2002, 'en'],
  ['The Brown Bunny', 2003, 'en'], ['The Dreamers', 2003, 'en'], ['9 Songs', 2004, 'en'],
  ['Ma mère', 2004, 'fr'], ["Anatomie de l'enfer", 2004, 'fr'], ['Gegen die Wand', 2004, 'de'],
  ['Batalla en el cielo', 2005, 'es'], ['Baixio das Bestas', 2006, 'pt'],
  ['Shortbus', 2006, 'en'], ['Destricted', 2006, 'en'], ['Se, jie', 2007, 'zh'],
  ['Import/Export', 2007, 'de'], ['Antichrist', 2009, 'en'], ['Enter the Void', 2009, 'en'],
  ['Blue Valentine', 2010, 'en'], ['Hanyo', 2010, 'ko'], ['Shame', 2011, 'en'],
  ['Febre do Rato', 2011, 'pt'], ['Klip', 2012, 'sr'], ['Paradies: Liebe', 2012, 'de'],
  ['Tatuagem', 2013, 'pt'], ["L'Inconnu du lac", 2013, 'fr'],
  ['Nymphomaniac: Vol. I', 2013, 'en'], ['Nymphomaniac: Vol. II', 2013, 'en'],
  ["La Vie d'Adèle", 2013, 'fr'], ['Plemya', 2014, 'uk'], ['Love', 2015, 'fr'],
  ['Boi Neon', 2015, 'pt'], ['Agassi', 2016, 'ko'],
  ['Mektoub, My Love: Canto Uno', 2017, 'fr'], ['Climax', 2018, 'fr'],
  ['Beoning', 2018, 'ko'], ['Midsommar', 2019, 'en'], ['Bacurau', 2019, 'pt'],
  ['Divino Amor', 2019, 'pt'], ['Titane', 2021, 'fr'], ['Benedetta', 2021, 'fr'],
  ['Crimes of the Future', 2022, 'en'], ['Blonde', 2022, 'en'], ['Passages', 2023, 'en'],
  ['Poor Things', 2023, 'en'], ['Saltburn', 2023, 'en'], ['All of Us Strangers', 2023, 'en'],
  ['Anora', 2024, 'en'], ['Babygirl', 2024, 'en'], ['Queer', 2024, 'en'],
  ['The Substance', 2024, 'en'], ['Fatal Attraction', 1987, 'en'],
  ['Disclosure', 1994, 'en'], ['Color of Night', 1994, 'en'], ['Jade', 1995, 'en'],
  ['Wild Things', 1998, 'en'], ['American Beauty', 1999, 'en'],
  ['The Center of the World', 2001, 'en'], ['Maîtresse', 1976, 'fr'],
  ['The Wolf of Wall Street', 2013, 'en'], ['Fifty Shades of Grey', 2015, 'en'],
  ['365 Days', 2020, 'pl'], ['Chloe', 2009, 'en'], ['Love & Other Drugs', 2010, 'en']
];


// Curadoria podada na auditoria v4.47.0: famoso com nudez pontual,
// sexo simulado comum ou só polêmica de tema não é "cena explícita".
const EXPLICIT_LIGHT_EXCLUDE = new Set([
  'Persona', 'Blow-Up', 'Belle de Jour', 'Week End', 'Teorema', 'If....',
  'The Killing of Sister George', 'Flesh', 'Midnight Cowboy', 'Women in Love',
  'Fellini Satyricon', 'Performance', 'Walkabout', 'A Clockwork Orange',
  'Carnal Knowledge', 'The Postman Always Rings Twice', 'Body Heat',
  'Cat People', 'The Hunger', 'Body Double', 'Blue Velvet', '37°2 le matin',
  '9½ Weeks', 'Angel Heart', 'Fatal Attraction', 'The Unbearable Lightness of Being',
  'The Cook, the Thief, His Wife & Her Lover', '¡Átame!', 'Wild at Heart',
  "L'Amant", 'Damage', 'Jamón Jamón', 'Bad Lieutenant', 'Basic Instinct',
  'The Piano', 'Short Cuts', 'Trainspotting', 'Breaking the Waves',
  'The Pillow Book', 'Crash', 'Boogie Nights', 'Eyes Wide Shut',
  'American Psycho', 'Requiem for a Dream', 'Secretary', 'Unfaithful',
  'The Dreamers', 'Gegen die Wand', 'Se, jie', 'Antichrist', 'Enter the Void',
  'Blue Valentine', 'Hanyo', 'Shame', "L'Inconnu du lac", 'Plemya',
  'Agassi', 'Climax', 'Beoning', 'Midsommar', 'Bacurau', 'Titane',
  'Benedetta', 'Crimes of the Future', 'Blonde', 'Saltburn',
  'All of Us Strangers', 'Babygirl', 'The Substance', 'Disclosure',
  'Color of Night', 'Jade', 'Wild Things', 'American Beauty',
  'The Center of the World', 'The Wolf of Wall Street', 'Fifty Shades of Grey',
  '365 Days', 'Chloe', 'Love & Other Drugs', 'Dona Flor e Seus Dois Maridos',
  'Novecento', 'Possession'
]);
const EXPLICIT_SCENES_FILTERED = EXPLICIT_SCENES_CLASSICS
  .filter(([title]) => !EXPLICIT_LIGHT_EXCLUDE.has(title)).concat([
    // Explícito gráfico/não simulado conhecido, para repor acervo sem
    // baixar o nível.
    ['The Image', 1975, 'fr'], ['Maîtresse', 1976, 'fr'],
    ['Behind the Green Door', 1972, 'en'], ['Deep Throat', 1972, 'en'],
    ['The Devil in Miss Jones', 1973, 'en'], ['Opening of Misty Beethoven', 1976, 'en'],
    ['Visitor Q', 2001, 'ja'], ['Ichi the Killer', 2001, 'ja'],
    ['Moebius', 2013, 'ko'], ['The Isle', 2000, 'ko'],
    ['Samaritan Girl', 2004, 'ko'], ['Bad Guy', 2001, 'ko'],
    ['Address Unknown', 2001, 'ko'], ['Oasis', 2002, 'ko'],
    ['Amarelo Manga', 2002, 'pt'], ['O Cheiro do Ralo', 2006, 'pt'],
    ['Falsa Loura', 2007, 'pt'], ['Cidade Baixa', 2005, 'pt'],
    ['Bruna Surfistinha', 2011, 'pt'], ['Paraísos Artificiais', 2012, 'pt'],
    ['Praia do Futuro', 2014, 'pt'], ['Contra Todos', 2004, 'pt'],
    ['Elle', 2016, 'fr'], ['Raw', 2016, 'fr'],
    ['Knife + Heart', 2018, 'fr'], ['After Blue', 2021, 'fr'],
    ['Lux Æterna', 2019, 'fr'], ['The Love Witch', 2016, 'en'],
    ['The Duke of Burgundy', 2014, 'en'], ['Viva', 2015, 'en'],
    ['X', 2022, 'en'], ['Pearl', 2022, 'en'],
    ['Love Lies Bleeding', 2024, 'en'], ['Challengers', 2024, 'en'],
    ['Sanctuary', 2023, 'en'], ['Fair Play', 2023, 'en'],
    ['Deep Water', 2022, 'en'], ['Portrait of a Lady on Fire', 2019, 'fr'],
    ['Ammonite', 2020, 'en'], ['The Handmaiden', 2016, 'ko'],
    ['La piel que habito', 2011, 'es'], ['Diario de una ninfómana', 2008, 'es'],
    ['Bitter Moon', 1992, 'fr'], ['Sex, Lies, and Videotape', 1989, 'en'],
    ['Young Adam', 2003, 'en'], ['Nine Songs', 2004, 'en'],
    ['The Brown Bunny', 2003, 'en'], ['Ken Park', 2002, 'en'],
    ['Q', 2011, 'fr'], ['Jeune et jolie', 2013, 'fr'],
    ['Une nouvelle amie', 2014, 'fr'], ['L\'inconnu du lac', 2013, 'fr'],
    ['Tangerine', 2015, 'en'], ['The Diary of a Teenage Girl', 2015, 'en'],
    ['Blue Is the Warmest Colour', 2013, 'fr'], ['Nymphomaniac: Vol. I', 2013, 'en'],
    ['Nymphomaniac: Vol. II', 2013, 'en'], ['Love', 2015, 'fr'],
    ['Mektoub, My Love: Canto Uno', 2017, 'fr'], ['Divino Amor', 2019, 'pt'],
    ['Passages', 2023, 'en'], ['Poor Things', 2023, 'en'],
    ['Anora', 2024, 'en'], ['Queer', 2024, 'en'],
    // Explícito autoral garantido (v4.50.0): sexo não simulado/gráfico
    // ou cena explícita famosa, mesmo critério da auditoria dura.
    ['Jag är nyfiken – en film i blått', 1968, 'sv'],
    ['Les Amants', 1958, 'fr'], ['Trash', 1970, 'en'], ['Heat', 1972, 'en'],
    ['Chelsea Girls', 1966, 'en'], ['Multiple Maniacs', 1970, 'en'],
    ['Female Trouble', 1974, 'en'], ['Desperate Living', 1977, 'en'],
    ['Pecker', 1998, 'en'], ['A Dirty Shame', 2004, 'en'],
    ['Score', 1974, 'en'], ['The Story of Joanna', 1975, 'en'],
    ['Barbara Broadcast', 1977, 'en'], ['Camille 2000', 1969, 'en'],
    ['The Lickerish Quartet', 1970, 'en'], ['Therese and Isabelle', 1968, 'en'],
    ['La bête', 1975, 'fr'], ['Contes immoraux', 1973, 'fr'],
    ['La marge', 1976, 'fr'], ["Intérieur d'un couvent", 1978, 'fr'],
    ['Les héroïnes du mal', 1979, 'fr'], ['Ars amandi', 1983, 'fr'],
    ["Cérémonie d'amour", 1987, 'fr'],
    ['Glissements progressifs du plaisir', 1974, 'fr'],
    ["L'Eden et après", 1970, 'fr'], ['La belle captive', 1983, 'fr'],
    ['Monella', 1998, 'it'], ['Trasgredire', 2000, 'it'],
    ["Senso '45", 2002, 'it'], ['Paprika', 1991, 'it'],
    ['Fermo posta Tinto Brass', 1995, 'it'], ["L'uomo che guarda", 1994, 'it'],
    ['Miranda', 1985, 'it'], ['Salon Kitty', 1976, 'it'],
    ['La chiave', 1983, 'it'], ['Così fan tutte', 1992, 'it'],
    ['Identificazione di una donna', 1982, 'it'], ['La luna', 1979, 'it'],
    ['Non ti muovere', 2004, 'it'],
    ['Macumba sexual', 1983, 'es'], ['Gemidos de placer', 1983, 'es'],
    ['La noche de los sexos abiertos', 1983, 'es'],
    ['Botas negras, látigo de cuero', 1983, 'es'],
    ['Lilian, la virgen pervertida', 1984, 'es'],
    ['La mala educación', 2004, 'es'], ['Castillos de cartón', 2009, 'es'],
    ['Mentiras y gordas', 2009, 'es'], ['Habitación en Roma', 2010, 'es'],
    ['El sexo de los ángeles', 2012, 'es'], ['10.000 km', 2014, 'es'],
    ['Choses secrètes', 2002, 'fr'], ['Une vraie jeune fille', 1976, 'fr'],
    ['Parfait amour!', 1996, 'fr'], ['Une vieille maîtresse', 2007, 'fr'],
    ['Une fille facile', 2019, 'fr'], ['Passion simple', 2020, 'fr'],
    ['Avec amour et acharnement', 2022, 'fr'],
    ["L'Apollonide", 2011, 'fr'], ['Saint Laurent', 2014, 'fr'],
    ['Demonlover', 2002, 'fr'], ['Boarding Gate', 2007, 'fr'],
    ['La vie de Jésus', 1997, 'fr'], ["L'humanité", 1999, 'fr'],
    ['Twentynine Palms', 2003, 'fr'], ['Flandres', 2006, 'fr'],
    ['Sombre', 1998, 'fr'], ['La vie nouvelle', 2002, 'fr'],
    ['Malgré la nuit', 2015, 'fr'], ['Seul contre tous', 1998, 'fr'],
    ['Le pornographe', 2001, 'fr'], ['Tiresia', 2003, 'fr'],
    ['Blue Velvet', 1986, 'en'], ['Mulholland Drive', 2001, 'en'],
    ['Lost Highway', 1997, 'en'], ['Inland Empire', 2006, 'en'],
    ['Twin Peaks: Fire Walk with Me', 1992, 'en'], ['Eraserhead', 1977, 'en'],
    ['Videodrome', 1983, 'en'], ['Dead Ringers', 1988, 'en'],
    ['Naked Lunch', 1991, 'en'], ['A History of Violence', 2005, 'en'],
    ['Eastern Promises', 2007, 'en'], ['A Dangerous Method', 2011, 'en'],
    ['Cosmopolis', 2012, 'en'], ['Maps to the Stars', 2014, 'en'],
    ['Shivers', 1975, 'en'], ['Rabid', 1977, 'en'], ['The Fly', 1986, 'en'],
    ["The Draughtsman's Contract", 1982, 'en'],
    ['A Zed & Two Noughts', 1985, 'en'], ['Drowning by Numbers', 1988, 'en'],
    ["Prospero's Books", 1991, 'en'], ['The Baby of Mâcon', 1993, 'en'],
    ['The Pillow Book', 1996, 'en'], ['8½ Women', 1999, 'en'],
    ['Goltzius and the Pelican Company', 2012, 'en'],
    ['Eisenstein in Guanajuato', 2015, 'en'],
    ['Sebastiane', 1976, 'en'], ['Jubilee', 1978, 'en'],
    ['Caravaggio', 1986, 'en'], ['Edward II', 1991, 'en'],
    ['Lisztomania', 1975, 'en'], ['Valentino', 1977, 'en'],
    ['Altered States', 1980, 'en'], ['Crimes of Passion', 1984, 'en'],
    ['Gothic', 1986, 'en'], ['The Lair of the White Worm', 1988, 'en'],
    ['The Rainbow', 1989, 'en'], ['Whore', 1991, 'en'],
    ['The Man Who Fell to Earth', 1976, 'en'], ['Bad Timing', 1980, 'en'],
    ['Eureka', 1983, 'en'], ['Castaway', 1986, 'en'], ['Track 29', 1988, 'en'],
    ['Turks fruit', 1973, 'nl'], ['Spetters', 1980, 'nl'],
    ['De vierde man', 1983, 'nl'], ['Blue Movie', 1971, 'nl'],
    ['Wat zien ik', 1971, 'nl'], ['Keetje Tippel', 1975, 'nl'],
    ['Zwartboek', 2006, 'nl'], ['Koirat eivät käytä housuja', 2019, 'fi'],
    ['Hundstage', 2001, 'de'], ['Paradies: Glaube', 2012, 'de'],
    ['Idioterne', 1998, 'da'], ['Dronningen', 2019, 'da'],
    ['Ett hål i mitt hjärta', 2004, 'sv'], ['Gräns', 2018, 'sv'],
    ['Thelma', 2017, 'no'], ['Verdens verste menneske', 2021, 'no'],
    ['Babardeală cu bucluc sau porno balamuc', 2021, 'ro'],
    ['Srpski film', 2010, 'sr'], ['Kynodontas', 2009, 'el'],
    ['Attenberg', 2010, 'el'], ['Suntan', 2016, 'el'],
    ['Anayurt Oteli', 1987, 'tr'], ['Masumiyet', 1997, 'tr'],
    ['İklimler', 2006, 'tr'], ['Holy Spider', 2022, 'fa'],
    ['Bandit Queen', 1994, 'hi'], ['Fire', 1996, 'hi'],
    ['Lipstick Under My Burkha', 2016, 'hi'], ['Aligarh', 2015, 'hi'],
    ['Masaan', 2015, 'hi'],
    ['Sud pralad', 2004, 'th'], ['Blissfully Yours', 2002, 'th'],
    ['Serbis', 2008, 'tl'], ['Kinatay', 2009, 'tl'],
    ['Scorpio Nights', 1985, 'tl'], ['Silip', 1985, 'tl'],
    ['Boatman', 1984, 'tl'], ['Virgin People', 1984, 'tl'],
    ['Marlina Si Pembunuh dalam Empat Babak', 2017, 'id'],
    ['Xích lô', 1995, 'vi'],
    ['Bakjwi', 2009, 'ko'], ['Sigani', 2006, 'ko'], ['Sum', 2007, 'ko'],
    ['In gan si gan geu ri go in gan', 2018, 'ko'],
    ['A Snake of June', 2002, 'ja'], ['Tokyo Fist', 1995, 'ja'],
    ['Gozu', 2003, 'ja'], ['Dead or Alive', 1999, 'ja'],
    ['Ai no mukidashi', 2008, 'ja'], ['Tsumetai nettaigyo', 2010, 'ja'],
    ['Koi no tsumi', 2011, 'ja'], ['Antiporno', 2016, 'ja'],
    ['Kūki Ningyō', 2009, 'ja'], ['Drive My Car', 2021, 'ja'],
    ['Chun gwong cha sit', 1997, 'cn'], ['Yihe Yuan', 2006, 'zh'],
    ['Chun feng chen zui de ye wan', 2009, 'zh'],
    ["Nuits d'ivresse printanière", 2009, 'zh'],
    ['Suzhou He', 2000, 'zh'], ['Dong', 1998, 'zh'],
    ['Ni na bian ji dian', 2001, 'zh'], ['Tian bian yi duo yun', 2005, 'zh'],
    ['Ai qing wan sui', 1994, 'zh'], ['Ri zi', 2020, 'zh'],
    ['Jiao you', 2013, 'zh'], ['Vulgaria', 2012, 'cn'],
    ['Due West: Our Sex Journey', 2012, 'cn'],
    ['Skoonheid', 2011, 'af'], ['Inxeba', 2017, 'xh'], ['Moffie', 2019, 'en'],
    ['Año bisiesto', 2010, 'es'], ['Nuestro tiempo', 2018, 'es'],
    ['Heli', 2013, 'es'], ['Los bastardos', 2008, 'es'],
    ['El crimen del Padre Amaro', 2002, 'es'],
    ['XXY', 2007, 'es'], ['Las mil y una', 2020, 'es'],
    ['La niña santa', 2004, 'es'], ['Gloria', 2013, 'es'],
    ['Ema', 2019, 'es'], ['Tony Manero', 2008, 'es'],
    ['Post Mortem', 2010, 'es'],
    ['Pantaleón y las visitadoras', 1999, 'es'],
    ['No se lo digas a nadie', 1998, 'es'], ['Retablo', 2017, 'es'],
    ['Rosario Tijeras', 2005, 'es'], ['Tierra en la lengua', 2014, 'es'],
    ['Anhell69', 2022, 'es'],
    ['Era Uma Vez Eu, Verônica', 2012, 'pt'], ['Aquarius', 2016, 'pt'],
    ['Baby', 2024, 'pt'], ['Estômago', 2007, 'pt'],
    ['O Lobo Atrás da Porta', 2013, 'pt'], ['Bingo: O Rei das Manhãs', 2017, 'pt'],
    ['Sócrates', 2018, 'pt'],
    ['Bully', 2001, 'en'], ['Spring Breakers', 2012, 'en'],
    ['The Doom Generation', 1995, 'en'], ['Nowhere', 1997, 'en'],
    ['Kaboom', 2010, 'en'], ['Mysterious Skin', 2004, 'en'],
    ['Mala Noche', 1986, 'en'], ['My Own Private Idaho', 1991, 'en'],
    ['Poison', 1991, 'en'], ['Velvet Goldmine', 1998, 'en'],
    ['Carol', 2015, 'en'], ['May December', 2023, 'en'],
    ['The Master', 2012, 'en'], ['Inherent Vice', 2014, 'en'],
    ['Black Swan', 2010, 'en'], ['Enemy', 2013, 'en'],
    ['Blood for Dracula', 1974, 'en'], ['Flesh for Frankenstein', 1973, 'en']
  ]);

// Clássicos que a busca do TMDB não retorna (flag adult some da busca
// mesmo com include_adult): resolvidos pelo ID do IMDb via /find.
const EXPLICIT_IMDB_CLASSICS = [
  'tt0114436', // Showgirls (1995)
  'tt0070849', // Último Tango em Paris (1972)
  'tt0069089', // Pink Flamingos (1972)
  'tt0367027', // Shortbus (2006)
  'tt0066993', // Os Demônios (1971)
  'tt0066214', // Performance (1970)
  'tt0066601', // Zabriskie Point (1970)
  'tt0249380', // Baise-moi (2000)
  'tt0099762', // Henry e June (1990)
  'tt0077132'  // O Império da Paixão (1978)
];

let explicitScenesPoolCache = null;
const EXPLICIT_SCENES_POOL_TTL = 6 * 60 * 60 * 1000;

async function resolveExplicitScenesClassics(key, fetchImpl, list = EXPLICIT_SCENES_FILTERED) {
  // Bloco progressivo de clássicos; teto global de upstream segura a rajada.
  const found = [];
  for (let i = 0; i < list.length; i += 24) {
    const batch = list.slice(i, i + 24);
    found.push(...await Promise.all(batch.map(async ([title, year, lang]) => {
      // Sem filtro de ano na busca: o ano primário do TMDB diverge do ano
      // conhecido em clássicos (Salò, Laranja Mecânica, Shortbus) e o filtro
      // exato derrubava o título. Idioma + ano próximo (±2) desambigua.
      const pick = data => {
        const results = (data?.results || []).filter(item => item.poster_path
          && !(item.genre_ids || []).includes(99) && !(item.genre_ids || []).includes(16)
          && Math.abs(Number((item.release_date || '0').slice(0, 4)) - year) <= 3);
        const byLang = results.filter(item => item.original_language === lang);
        const pool = byLang.length ? byLang : results;
        pool.sort((a, b) => Math.abs(Number((a.release_date || '0').slice(0, 4)) - year)
          - Math.abs(Number((b.release_date || '0').slice(0, 4)) - year)
          || (b.vote_count || 0) - (a.vote_count || 0) || a.id - b.id);
        return pool[0] || null;
      };
      // Tentativas: pt-BR, en-US, com ano e página 2 — parte dos clássicos
      // só aparece numa dessas buscas do TMDB.
      const attempts = [
        { query: title, language: 'pt-BR', region: 'BR', include_adult: 'true', page: '1' },
        { query: title, language: 'en-US', include_adult: 'true', page: '1' },
        { query: title, language: 'en-US', include_adult: 'true', year: String(year), page: '1' },
        { query: title, language: 'pt-BR', region: 'BR', include_adult: 'true', page: '2' }
      ];
      let match = null;
      for (const params of attempts) {
        const data = await jsonFetch(tmdbUrl('/search/movie', key, params), fetchImpl).catch(() => null);
        match = pick(data);
        if (match) break;
      }
      if (match) match._explicitCurated = true;
      return match;
    })));
  }
  // Conhecidos primeiro: curados por votos (estável entre instâncias,
  // ao contrário da popularidade, que mudava a paginação a cada build).
  return found.filter(Boolean).sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0) || a.id - b.id);
}

function isExplicitScenes(detail, item, hard, excludedIds) {
  if (EROTIC_MAINSTREAM_EXCLUDE.has(eroticTitleKey(detail, item))) return false;
  if (item?._explicitCurated) return true;
  const titleText = `${detail?.title || item?.title || ''}`.toLowerCase();
  const year = Number((item?.release_date || detail?.release_date || '0').slice(0, 4));
  if (titleText === 'kids' && year === 1995) return false;
  const ids = detailKeywordIds(detail);
  // Sexploitation/softcore/pornô genérico já tem fileira própria.
  if (ids.some(id => excludedIds.has(id))) return false;
  const genres = (detail?.genres || []).map(g => g.id);
  const genreIds = genres.length ? genres : (item?.genre_ids || []);
  if (genreIds.includes(35) || genreIds.includes(27) || genreIds.includes(16)
    || genreIds.includes(10751) || genreIds.includes(99)) return false;
  if (detail?.runtime && detail.runtime < 60) return false;
  const votes = Number(detail?.vote_count ?? item?.vote_count) || 0;
  const hasExplicitKw = ids.some(id => hard.explicitIds.has(id));
  const visual = ids.filter(id => hard.visualIds.has(id)).length;
  const isAdult = item?.adult === true || detail?.adult === true;
  // Só cena explícita de verdade: palavra-chave de sexo não simulado/
  // explícito/gráfico, ou certificação adulta máxima com dois sinais
  // visuais. Visual + tema erótico (o caminho antigo) era o vazamento
  // do mainstream com cena de sexo comum.
  if (hasExplicitKw && !isAdult && votes >= 20) return true;
  if (hasExplicitKw && isAdult && votes >= 100) return true;
  if (hasMaxAdultCert(detail) && visual >= 2 && votes >= 30) return true;
  return false;
}

async function resolveExplicitImdbClassics(key, fetchImpl) {
  return (await Promise.all(EXPLICIT_IMDB_CLASSICS.map(async imdbId => {
    const find = () => jsonFetch(tmdbUrl(`/find/${imdbId}`, key,
      { external_source: 'imdb_id', language: 'pt-BR' }), fetchImpl).catch(() => null);
    const data = await find() || await find();
    const item = data?.movie_results?.[0];
    if (!item?.poster_path) return null;
    item._explicitCurated = true;
    item._imdbId = imdbId;
    return item;
  }))).filter(Boolean);
}

async function collectExplicitScenesPool(key, origin, fetchImpl) {
  if (explicitScenesPoolCache && Date.now() - explicitScenesPoolCache.at < EXPLICIT_SCENES_POOL_TTL) {
    return explicitScenesPoolCache;
  }
  const imdbPromise = resolveExplicitImdbClassics(key, fetchImpl);
  const firstClassics = resolveExplicitScenesClassics(key, fetchImpl, EXPLICIT_SCENES_FILTERED.slice(0, 24));
  const [explicit, visual, erotic, excluded] = await Promise.all([
    resolveKeywords('explicit-scenes-explicit',
      ['unsimulated sex', 'explicit sex', 'real sex', 'hardcore sex', 'explicit sex scene',
       'unsimulated', 'explicit nudity', 'full frontal nudity', 'frontal nudity',
       'male frontal nudity', 'female frontal nudity', 'graphic sex', 'explicit content'],
      key, fetchImpl),
    resolveKeywords('explicit-scenes-visual',
      ['female nudity', 'male nudity', 'sex scene', 'nudity', 'topless'],
      key, fetchImpl),
    resolveKeywords('explicit-scenes-erotic',
      ['erotic drama', 'erotic romance', 'erotic', 'erotic film', 'erotica'],
      key, fetchImpl),
    resolveKeywords('explicit-scenes-excluded',
      ['sexploitation', 'sexploitation film', 'softcore', 'softcore pornography',
       'pornographic film', 'pornography', 'pink film', 'pinku eiga', 'roman porno',
       'adult film', 'sex comedy', 'erotic comedy', 'nudie cutie', 'hardcore',
       'porn star', 'sex industry', 'porn industry', 'erotic thriller',
       'erotic horror', 'adult entertainment'],
      key, fetchImpl)
  ]);
  const explicitIds = new Set(explicit);
  const visualIds = new Set(visual.filter(id => !explicitIds.has(id)));
  const eroticIds = new Set(erotic);
  const excludedIds = new Set(excluded);
  const hard = await resolveHardEroticKeywords(key, fetchImpl);
  const explicitKw = [...explicitIds].join('|');
  const visualKw = [...visualIds].join('|');
  const eroticKw = [...eroticIds].join('|');
  const withoutKw = [...excludedIds].join('|');
  const base = {
    language: 'pt-BR', region: 'BR', include_adult: 'true', 'vote_count.gte': '0',
    'primary_release_date.gte': '1930-01-01', 'primary_release_date.lte': '2026-12-31'
  };
  if (withoutKw) base.without_keywords = withoutKw;
  const sources = [];
  const addSource = params => sources.push(params);
  if (explicitKw) {
    addSource({ ...base, with_keywords: explicitKw, sort_by: 'vote_count.desc', pages: 30 });
    addSource({ ...base, with_keywords: explicitKw, sort_by: 'popularity.desc', pages: 25 });
    addSource({ ...base, with_keywords: explicitKw, sort_by: 'vote_average.desc', 'vote_count.gte': '10', pages: 10 });
    addSource({ ...base, with_keywords: explicitKw, sort_by: 'primary_release_date.asc', pages: 15 });
    addSource({ ...base, with_keywords: explicitKw, sort_by: 'primary_release_date.desc', pages: 12 });
    addSource({ ...base, with_keywords: explicitKw, with_genres: '18|10749', sort_by: 'popularity.desc', pages: 12 });
    addSource({ ...base, with_keywords: explicitKw, with_genres: '18|10749|53|80|36|14|878', sort_by: 'vote_count.desc', pages: 12 });
    for (const [from, to] of [[1930, 1959], [1960, 1969], [1970, 1979], [1980, 1989],
      [1990, 1999], [2000, 2009], [2010, 2019], [2020, 2026]]) {
      const decade = { ...base, with_keywords: explicitKw,
        'primary_release_date.gte': `${from}-01-01`, 'primary_release_date.lte': `${to}-12-31` };
      addSource({ ...decade, sort_by: 'popularity.desc', pages: 5 });
      addSource({ ...decade, sort_by: 'primary_release_date.asc', pages: 4 });
      addSource({ ...decade, sort_by: 'vote_count.desc', pages: 4 });
    }
    const countries = ['US', 'GB', 'FR', 'IT', 'ES', 'DE', 'BR', 'MX', 'JP', 'KR',
      'AR', 'CA', 'AU', 'DK', 'SE', 'NL', 'BE', 'PL', 'CZ', 'HU', 'AT', 'CH',
      'FI', 'NO', 'PT', 'IE', 'NZ', 'IN', 'TH', 'ID', 'MY', 'PH', 'TW', 'HK',
      'IL', 'ZA', 'CO', 'PE', 'CL', 'UY', 'PR', 'DO', 'CU', 'VE', 'RU', 'UA',
      'RO', 'BG', 'HR', 'RS', 'SK', 'SI', 'GR', 'TR', 'EG', 'NG', 'KE', 'IR'];
    for (const country of countries) {
      addSource({ ...base, with_keywords: explicitKw, with_origin_country: country, sort_by: 'popularity.desc', pages: 2 });
      addSource({ ...base, with_keywords: explicitKw, with_origin_country: country, sort_by: 'primary_release_date.asc', pages: 1 });
    }
    const languages = ['en', 'fr', 'it', 'es', 'de', 'pt', 'ja', 'ko', 'da', 'sv',
      'nl', 'pl', 'cs', 'zh', 'cn', 'sr', 'uk', 'hu', 'fi', 'no', 'th', 'hi',
      'id', 'tl', 'he', 'ar', 'ru', 'ro', 'bg', 'hr', 'el', 'tr', 'fa', 'vi',
      'af', 'xh', 'ca', 'sk', 'sl', 'lt', 'lv', 'et', 'is'];
    for (const lang of languages) {
      addSource({ ...base, with_keywords: explicitKw, with_original_language: lang, sort_by: 'popularity.desc', pages: 2 });
      addSource({ ...base, with_keywords: explicitKw, with_original_language: lang, sort_by: 'primary_release_date.asc', pages: 1 });
    }
  }
  // Certificação adulta (NC-17/X/R18/VM18): cinema que a censura marcou.
  for (const [country, cert] of [['US', 'NC-17'], ['US', 'X'], ['GB', 'R18'],
    ['IT', 'VM18'], ['ES', 'X'], ['FR', '18']]) {
    const certBase = { ...base, certification_country: country, certification: cert,
      with_genres: '18|10749|53|80|36' };
    if (explicitKw) {
      addSource({ ...certBase, with_keywords: explicitKw, sort_by: 'popularity.desc', pages: 10 });
      addSource({ ...certBase, with_keywords: explicitKw, sort_by: 'primary_release_date.asc', pages: 8 });
      addSource({ ...certBase, with_keywords: explicitKw, sort_by: 'vote_count.desc', pages: 8 });
    }
    if (visualKw) {
      // maxCert + dois visuais é o outro caminho do gate: cert E visual.
      addSource({ ...certBase, with_keywords: visualKw, sort_by: 'popularity.desc', pages: 8 });
      addSource({ ...certBase, with_keywords: visualKw, sort_by: 'vote_count.desc', pages: 8 });
    }
  }
  const requests = [];
  sources.forEach((source, sourceIndex) => {
    const { pages, ...params } = source;
    for (let page = 1; page <= pages; page++) requests.push({ params, sourceIndex, page });
  });
  const state = makeProgressiveState({
    hard,
    explicitIds,
    visualIds,
    eroticIds,
    excludedIds,
    isPriority: item => Boolean(item._explicitCurated),
    itemFilter: item => {
      if (!item.poster_path) return false;
      if ((Number(item.vote_count) || 0) < 20) return false;
      const genres = Array.isArray(item.genre_ids) ? item.genre_ids : [];
      if (genres.includes(16) || genres.includes(10751) || genres.includes(99)) return false;
      const year = Number((item.release_date || '0').slice(0, 4));
      return year >= 1930 && year <= 2026;
    }
  });
  state.requests = sortProgressiveRequests(requests);
  state.classicsChunks = classicsChunkFns(EXPLICIT_SCENES_FILTERED, 24,
    slice => resolveExplicitScenesClassics(key, fetchImpl, slice), firstClassics);
  // Clássicos via IMDb entram como metas garantidas no início (com DUB
  // quando o detalhe responde; direto do /find quando não).
  state.pendingInitialMetas = async () => {
    const imdbClassics = await imdbPromise;
    for (const item of imdbClassics) state.seen.add(item.id);
    for (const item of imdbClassics) item._intensity = 110;
    const imdbMetas = forceAdultBadge(await buildMetas('movie', imdbClassics, key, origin, fetchImpl, '18'));
    const imdbMetaIds = new Set(imdbMetas.map(meta => meta.id));
    for (const item of imdbClassics) {
      if (imdbMetaIds.has(item._imdbId)) continue;
      imdbMetas.push({
        id: item._imdbId, type: 'movie', name: item.title || item._imdbId,
        poster: `${origin}/poster/18/w185${item.poster_path}`, posterShape: 'poster',
        releaseInfo: item.release_date ? item.release_date.slice(0, 4) : undefined,
        description: item.overview || undefined,
        _popularity: Number(item.popularity) || 0,
        _voteCount: Number(item.vote_count) || 0,
        _intensity: 110
      });
    }
    return imdbMetas;
  };
  explicitScenesPoolCache = state;
  return state;
}

async function getExplicitScenesCatalog(skip, key, origin, fetchImpl) {
  const state = await collectExplicitScenesPool(key, origin, fetchImpl);
  return progressivePage(state, skip,
    chunk => buildMetas('movie', chunk, key, origin, fetchImpl, '18', undefined,
      withIntensity((detail, item) => isExplicitScenes(detail, item, state.hard, state.excludedIds), state.hard,
        { themeIds: state.explicitIds, weights: { theme: 22, explicit: 44, visual: 16, genre: 8, adult: 48, maxCert: 34 } })).then(forceAdultBadge),
    key, fetchImpl);
}

// Nichos eróticos privados novos (só versão completa): Cinema Erótico
// Europeu, Amantes e Infidelidade e Polêmicos de Sexo. Mesmo motor
// progressivo dos outros pools: clássicos curados em blocos + fontes
// discover em segmentos, gate por detalhe, página servida sem montar o
// acervo inteiro. Teto TMDB: erótico forte/softcore, não pornografia
// explícita. IDs contêm "erotic" para o público excluir e dar 404.
const NICHE_STRONG_KW = ['sexploitation', 'sexploitation film', 'softcore', 'softcore pornography',
  'hardcore', 'hardcore pornography', 'pornographic film', 'adult film', 'sex film',
  'erotic thriller', 'erotic horror', 'pink film', 'pinku eiga', 'roman porno',
  'category iii', 'destape', 'cine de ficheras', 'nunsploitation',
  'women in prison', 'rape and revenge', 'nazisploitation', 'roughie'];
const NICHE_VISUAL_KW = ['female nudity', 'male nudity', 'sex scene', 'simulated sex',
  'striptease', 'lap dance', 'erotic dance', 'topless', 'bdsm', 'dominatrix',
  'nymphomaniac', 'nymphomania', 'stripper', 'voyeurism', 'fetish',
  'masturbation', 'oral sex', 'orgasm', 'penetration', 'threesome',
  'bondage', 'sadomasochism', 'graphic nudity', 'strong sexual content'];
const NICHE_MEDIUM_KW = ['erotic', 'erotica', 'erotic film', 'erotic drama', 'erotic romance',
  'seduction', 'sexual desire', 'sexuality', 'nudity', 'lust', 'eroticism',
  'sensuality', 'sexual tension', 'taboo', 'incest', 'adultery', 'infidelity'];

async function resolveNicheClassics(key, fetchImpl, list) {
  const found = await Promise.all(list.map(async ([title, year, lang]) => {
    const data = await jsonFetch(tmdbUrl('/search/movie', key, {
      query: title, language: 'pt-BR', region: 'BR', include_adult: 'true',
      year: String(year), page: '1'
    }), fetchImpl).catch(() => null);
    const results = (data?.results || []).filter(item => item.poster_path);
    const nearYear = item => Math.abs(Number((item.release_date || '0').slice(0, 4)) - year) <= 1;
    const match = results.find(item => item.original_language === lang && nearYear(item))
      || results.find(item => nearYear(item)
        && (item.original_title || '').toLowerCase() === title.toLowerCase()) || null;
    if (match) match._nicheCurated = true;
    return match;
  }));
  return found.filter(Boolean);
}

function nicheKeywordIds(detail) {
  return (detail?.keywords?.keywords || detail?.keywords?.results || []).map(k => k.id);
}

function hasAdultCert(detail) {
  const adultCerts = { US: ['NC-17', 'X'], GB: ['R18'], IT: ['VM18'], ES: ['X'], FR: ['18'] };
  return (detail?.release_dates?.results || []).some(entry =>
    (adultCerts[entry.iso_3166_1] || []).some(cert =>
      (entry.release_dates || []).some(release => release.certification === cert)));
}

function nicheEroticSignal(detail, item, state) {
  if (EROTIC_MAINSTREAM_EXCLUDE.has(eroticTitleKey(detail, item))) return false;
  if (item?._nicheCurated) return true;
  // Mesmo gate duro das outras fileiras: tema/medium sozinho não passa.
  return hardEroticSignal(detail, item, state.hard, undefined, { noAdultAlone: true });
}

const nichePoolCaches = new Map();

async function collectNichePool(config, key, fetchImpl) {
  const cached = nichePoolCaches.get(config.id);
  if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) return cached;
  const classics = config.classics.filter(([title]) =>
    !(config.excludeTitles || new Set()).has(title));
  const firstClassics = resolveNicheClassics(key, fetchImpl, classics.slice(0, 24));
  const [strong, visual, medium, explicit, theme] = await Promise.all([
    resolveKeywords('niche-strong', NICHE_STRONG_KW, key, fetchImpl),
    resolveKeywords('niche-visual', NICHE_VISUAL_KW, key, fetchImpl),
    resolveKeywords('niche-medium', NICHE_MEDIUM_KW, key, fetchImpl),
    resolveKeywords('niche-explicit', HARD_EXPLICIT_KW, key, fetchImpl),
    config.themeKeywords
      ? resolveKeywords(config.id + '-theme', config.themeKeywords, key, fetchImpl)
      : Promise.resolve([])
  ]);
  const base = {
    language: 'pt-BR', region: 'BR', include_adult: 'true', 'vote_count.gte': '0',
    'primary_release_date.gte': '1950-01-01'
  };
  const sources = [];
  const add = (params, pages) => { if (pages > 0) sources.push({ ...params, pages }); };
  config.buildSources({ add, base, strong, visual, medium, theme, explicit });
  const requests = [];
  sources.forEach((source, sourceIndex) => {
    const { pages, ...params } = source;
    for (let page = 1; page <= pages; page++) requests.push({ params, sourceIndex, page });
  });
  const hard = await resolveHardEroticKeywords(key, fetchImpl);
  const state = makeProgressiveState({
    hard,
    strongIds: new Set(strong), visualIds: new Set(visual),
    mediumIds: new Set(medium), themeIds: new Set(theme),
    isPriority: item => item.adult === true || Boolean(item._nicheCurated),
    itemFilter: item => {
      if (!item.poster_path) return false;
      if ((Number(item.vote_count) || 0) < (config.minVotes || 0)) return false;
      const genres = Array.isArray(item.genre_ids) ? item.genre_ids : [];
      if (genres.includes(10751) || genres.includes(99) || genres.includes(16)) return false;
      return config.itemFilter ? config.itemFilter(item) : true;
    }
  });
  state.requests = sortProgressiveRequests(requests);
  state.classicsChunks = classicsChunkFns(classics, 24,
    slice => resolveNicheClassics(key, fetchImpl, slice), firstClassics);
  nichePoolCaches.set(config.id, state);
  return state;
}

async function getNicheCatalog(config, skip, key, origin, fetchImpl) {
  const state = await collectNichePool(config, key, fetchImpl);
  return progressivePage(state, skip,
    chunk => buildMetas('movie', chunk, key, origin, fetchImpl, '18', undefined,
      withIntensity((detail, item) => (Boolean(item?._nicheCurated)
        || (Number(detail?.vote_count ?? item?.vote_count) || 0) >= (config.minVotes || 0))
        && config.gate(detail, item, state), state.hard,
        { themeIds: state.themeIds, weights: config.intensityWeights
          || { theme: 34, explicit: 32, visual: 14, genre: 18 } })).then(forceAdultBadge),
    key, fetchImpl);
}

function nicheGroupSources(add, base, ids, variants) {
  if (!ids.length) return;
  const kw = ids.join('|');
  for (const [extra, popPages, ascPages, votePages] of variants) {
    add({ ...base, ...extra, with_keywords: kw, sort_by: 'vote_count.desc' }, popPages);
    add({ ...base, ...extra, with_keywords: kw, sort_by: 'popularity.desc' }, popPages);
    if (ascPages) add({ ...base, ...extra, with_keywords: kw, sort_by: 'primary_release_date.asc' }, ascPages);
    if (votePages) add({ ...base, ...extra, with_keywords: kw, sort_by: 'vote_average.desc', 'vote_count.gte': '3' }, votePages);
  }
}

// 2) Cinema Erótico Europeu: Itália, França e Espanha — giallo, comédia
// erótica italiana, cinema de arte francês e o destape espanhol.
const EUROPEAN_EROTIC_CLASSICS = [
  ['Malizia', 1973, 'it'], ['La chiave', 1983, 'it'], ['Così fan tutte', 1992, 'it'],
  ['Grazie zia', 1968, 'it'], ['La cugina', 1974, 'it'], ['Peccati in famiglia', 1975, 'it'],
  ['L\'insegnante', 1975, 'it'], ['La liceale', 1975, 'it'], ['Giovannona Coscialunga disonorata con onore', 1973, 'it'],
  ['Quel gran pezzo della Ubalda tutta nuda e tutta calda', 1972, 'it'],
  ['Decameron proibitissimo', 1972, 'it'], ['I racconti di Canterbury', 1972, 'it'],
  ['Il fiore delle Mille e una notte', 1974, 'it'], ['Salò o le 120 giornate di Sodoma', 1975, 'it'],
  ['Ultimo tango a Parigi', 1972, 'it'], ['Novecento', 1976, 'it'],
  ['La luna', 1979, 'it'], ['La tragedia di un uomo ridicolo', 1981, 'it'],
  ['Identificazione di una donna', 1982, 'it'], ['L\'ultimo imperatore', 1987, 'en'],
  ['Histoire d\'O', 1975, 'fr'], ['Emmanuelle', 1974, 'fr'], ['Emmanuelle 2', 1975, 'fr'],
  ['Goodbye Emmanuelle', 1977, 'fr'], ['Bilitis', 1977, 'fr'], ['Madame Claude', 1977, 'fr'],
  ['La femme publique', 1984, 'fr'], ['Tenue de soirée', 1986, 'fr'],
  ['La belle noiseuse', 1991, 'fr'], ['L\'amant', 1992, 'fr'], ['Romance', 1999, 'fr'],
  ['Baise-moi', 2000, 'fr'], ['Intimité', 2001, 'fr'], ['Choses secrètes', 2002, 'fr'],
  ['Anatomie de l\'enfer', 2004, 'fr'], ['La vie d\'Adèle', 2013, 'fr'], ['Love', 2015, 'fr'],
  ['El último tango en Madrid', 1975, 'es'], ['La trastienda', 1975, 'es'],
  ['Las delicias de los verdes años', 1976, 'es'], ['El erótico enmascarado', 1980, 'es'],
  ['Pepi, Luci, Bom y otras chicas del montón', 1980, 'es'], ['Laberinto de pasiones', 1982, 'es'],
  ['Entre tinieblas', 1983, 'es'], ['¿Qué he hecho yo para merecer esto?', 1984, 'es'],
  ['Matador', 1986, 'es'], ['La ley del deseo', 1987, 'es'], ['Mujeres al borde de un ataque de nervios', 1988, 'es'],
  ['¡Átame!', 1989, 'es'], ['Amantes', 1991, 'es'], ['Jamón jamón', 1992, 'es'],
  ['Huevos de oro', 1993, 'es'], ['La teta y la luna', 1994, 'es'], ['Boca a boca', 1995, 'es'],
  ['Carne trémula', 1997, 'es'], ['Lucía y el sexo', 2001, 'es'], ['Hable con ella', 2002, 'es'],
  ['La mala educación', 2004, 'es'], ['Diario de una ninfómana', 2008, 'es']
];

const EUROPEAN_EROTIC_CONFIG = {
  id: 'european-erotic',
  intensityWeights: { theme: 0, explicit: 38, visual: 15, genre: 22, adult: 44 },
  classics: EUROPEAN_EROTIC_CLASSICS.concat([
    ['Schulmädchen-Report: Was Eltern nicht für möglich halten', 1970, 'de'],
    ['Hausfrauen-Report', 1971, 'de'], ['Liebesgrüße aus der Lederhose', 1973, 'de'],
    ['Graf Porno bläst zum Zapfenstreich', 1974, 'de'], ['Inga', 1968, 'sv'],
    ['Fäbodjäntan', 1978, 'sv'], ['Molly', 1977, 'sv'],
    ['Mazurka på sengekanten', 1970, 'da'], ['Tandlæge på sengekanten', 1971, 'da'],
    ['Rektor på sengekanten', 1972, 'da'], ['Motorvej på sengekanten', 1972, 'da'],
    ['Sømænd på sengekanten', 1976, 'da'], ['Hopla på sengekanten', 1976, 'da'],
    ['Der må være en sengekant', 1975, 'da'], ['I Jomfruens tegn', 1973, 'da'],
    ['I Tyrens tegn', 1974, 'da'], ['Blue Movie', 1971, 'nl'],
    ['Turks fruit', 1973, 'nl'], ['Spetters', 1980, 'nl'],
    ['De vierde man', 1983, 'nl'], ['The Duke of Burgundy', 2014, 'en'],
    ['Knife + Heart', 2018, 'fr'], ['After Blue', 2021, 'fr'],
    ['Elle', 2016, 'fr'], ['Raw', 2016, 'fr'], ['Titane', 2021, 'fr'],
    ['Benedetta', 2021, 'fr'], ['Portrait de la jeune fille en feu', 2019, 'fr'],
    ['Jeune et jolie', 2013, 'fr'], ['Q', 2011, 'fr'],
    ['La piel que habito', 2011, 'es'], ['Diario de una ninfómana', 2008, 'es'],
    ['Castillos de cartón', 2009, 'es'], ['Mentiras y gordas', 2009, 'es'],
    ['Habitación en Roma', 2010, 'es'], ['La voz dormida', 2011, 'es'],
    // Autoral erótico europeu garantido (v4.50.0):
    ['La bête', 1975, 'fr'], ['Contes immoraux', 1973, 'fr'],
    ['La marge', 1976, 'fr'], ["Intérieur d'un couvent", 1978, 'fr'],
    ['Les héroïnes du mal', 1979, 'fr'], ['Ars amandi', 1983, 'fr'],
    ["Cérémonie d'amour", 1987, 'fr'],
    ['Glissements progressifs du plaisir', 1974, 'fr'],
    ["L'Eden et après", 1970, 'fr'], ['La belle captive', 1983, 'fr'],
    ['Choses secrètes', 2002, 'fr'], ['Une vraie jeune fille', 1976, 'fr'],
    ['Parfait amour!', 1996, 'fr'], ['Une vieille maîtresse', 2007, 'fr'],
    ['Une fille facile', 2019, 'fr'], ['Passion simple', 2020, 'fr'],
    ['Avec amour et acharnement', 2022, 'fr'],
    ["L'Apollonide", 2011, 'fr'], ['Saint Laurent', 2014, 'fr'],
    ['Demonlover', 2002, 'fr'], ['Boarding Gate', 2007, 'fr'],
    ['La vie de Jésus', 1997, 'fr'], ["L'humanité", 1999, 'fr'],
    ['Twentynine Palms', 2003, 'fr'], ['Flandres', 2006, 'fr'],
    ['Sombre', 1998, 'fr'], ['La vie nouvelle', 2002, 'fr'],
    ['Malgré la nuit', 2015, 'fr'], ['Seul contre tous', 1998, 'fr'],
    ['Le pornographe', 2001, 'fr'], ['Tiresia', 2003, 'fr'],
    ['Les démoniaques', 1974, 'fr'], ['La nuit des traquées', 1980, 'fr'],
    ['Fascination', 1979, 'fr'], ['Lèvres de sang', 1975, 'fr'],
    ['La vampire nue', 1970, 'fr'], ['Le frisson des vampires', 1971, 'fr'],
    ['Requiem pour un vampire', 1971, 'fr'], ['La rose de fer', 1973, 'fr'],
    ['La morte vivante', 1982, 'fr'],
    ['Monella', 1998, 'it'], ['Trasgredire', 2000, 'it'],
    ["Senso '45", 2002, 'it'], ['Paprika', 1991, 'it'],
    ['Fermo posta Tinto Brass', 1995, 'it'], ["L'uomo che guarda", 1994, 'it'],
    ['Miranda', 1985, 'it'], ['Salon Kitty', 1976, 'it'],
    ['Identificazione di una donna', 1982, 'it'], ['La luna', 1979, 'it'],
    ['Non ti muovere', 2004, 'it'],
    ['Macumba sexual', 1983, 'es'], ['Gemidos de placer', 1983, 'es'],
    ['La noche de los sexos abiertos', 1983, 'es'],
    ['Botas negras, látigo de cuero', 1983, 'es'],
    ['Lilian, la virgen pervertida', 1984, 'es'],
    ['La mala educación', 2004, 'es'], ['El sexo de los ángeles', 2012, 'es'],
    ['10.000 km', 2014, 'es'],
    ['Wat zien ik', 1971, 'nl'], ['Keetje Tippel', 1975, 'nl'],
    ['Zwartboek', 2006, 'nl'], ['Koirat eivät käytä housuja', 2019, 'fi'],
    ['Hundstage', 2001, 'de'], ['Paradies: Glaube', 2012, 'de'],
    ['Import/Export', 2007, 'de'], ['Gegen die Wand', 2004, 'de'],
    ['Die Blechtrommel', 1979, 'de'],
    ['Idioterne', 1998, 'da'], ['Dronningen', 2019, 'da'],
    ['Ett hål i mitt hjärta', 2004, 'sv'], ['Gräns', 2018, 'sv'],
    ['Thelma', 2017, 'no'], ['Verdens verste menneske', 2021, 'no'],
    ['Babardeală cu bucluc sau porno balamuc', 2021, 'ro'],
    ['Klip', 2012, 'sr'], ['Plemya', 2014, 'uk'],
    ['Kynodontas', 2009, 'el'], ['Attenberg', 2010, 'el'], ['Suntan', 2016, 'el'],
    ['O Fantasma', 2000, 'pt'], ['A Comédia de Deus', 1995, 'pt'],
    ['Morrer Como um Homem', 2009, 'pt'],
    ['Recordações da Casa Amarela', 1989, 'pt'],
    ["The Draughtsman's Contract", 1982, 'en'],
    ['A Zed & Two Noughts', 1985, 'en'], ['Drowning by Numbers', 1988, 'en'],
    ["Prospero's Books", 1991, 'en'], ['The Baby of Mâcon', 1993, 'en'],
    ['The Pillow Book', 1996, 'en'], ['8½ Women', 1999, 'en'],
    ['Sebastiane', 1976, 'en'], ['Jubilee', 1978, 'en'],
    ['Caravaggio', 1986, 'en'], ['Edward II', 1991, 'en'],
    ['Lisztomania', 1975, 'en'], ['Valentino', 1977, 'en'],
    ['Gothic', 1986, 'en'], ['The Lair of the White Worm', 1988, 'en'],
    ['The Rainbow', 1989, 'en'],
    ['The Man Who Fell to Earth', 1976, 'en'], ['Bad Timing', 1980, 'en'],
    ['Eureka', 1983, 'en'], ['Castaway', 1986, 'en'], ['Track 29', 1988, 'en'],
    ['37°2 le matin', 1986, 'fr'], ['Damage', 1992, 'en'],
    ['Trainspotting', 1996, 'en'], ['Breaking the Waves', 1996, 'en'],
    ['Pola X', 1999, 'fr'], ['La pianiste', 2001, 'fr'],
    ['Irréversible', 2002, 'fr'], ['The Dreamers', 2003, 'en'],
    ['9 Songs', 2004, 'en'], ['Ma mère', 2004, 'fr'],
    ['Antichrist', 2009, 'en'], ['Enter the Void', 2009, 'en'],
    ['Shame', 2011, 'en'], ["L'Inconnu du lac", 2013, 'fr'],
    ['Nymphomaniac: Vol. I', 2013, 'en'], ['Nymphomaniac: Vol. II', 2013, 'en'],
    ['Mektoub, My Love: Canto Uno', 2017, 'fr'], ['Climax', 2018, 'fr'],
    ['Passages', 2023, 'en'], ['Poor Things', 2023, 'en'],
    ['Saltburn', 2023, 'en'], ['All of Us Strangers', 2023, 'en']
  ]),
  excludeTitles: new Set([
    "L'ultimo imperatore", 'La belle noiseuse', 'Mujeres al borde de un ataque de nervios',
    'Hable con ella', 'La mala educación', 'El último tango en Madrid',
    '¿Qué he hecho yo para merecer esto?', 'Boca a boca', 'La teta y la luna',
    'Huevos de oro', 'Entre tinieblas', 'Laberinto de pasiones',
    'Pepi, Luci, Bom y otras chicas del montón', 'Tenue de soirée',
    'La femme publique', 'Novecento', 'La tragedia di un uomo ridicolo',
    'Identificazione di una donna', 'I racconti di Canterbury'
  ]),
  itemFilter: item => ['it', 'fr', 'es', 'de', 'da', 'sv', 'nl', 'pl', 'cs', 'hu', 'el',
      'pt', 'fi', 'no', 'ro', 'bg', 'hr', 'sr', 'sk', 'sl', 'lt', 'lv', 'et', 'is',
      'uk', 'ru', 'ca', 'gl', 'eu', 'ga', 'cy', 'en'].includes(item.original_language),
  gate(detail, item, state) {
    if (item?._nicheCurated) return !EROTIC_MAINSTREAM_EXCLUDE.has(eroticTitleKey(detail, item));
    const origins = detail?.origin_country || [];
    const european = origins.some(c => ['IT', 'FR', 'ES', 'DE', 'DK', 'SE', 'NL', 'BE', 'PL', 'CZ', 'HU', 'GR',
        'AT', 'CH', 'FI', 'NO', 'PT', 'IE', 'GB', 'RO', 'BG', 'HR', 'RS', 'SK', 'SI',
        'LT', 'LV', 'EE', 'IS', 'LU', 'MT', 'CY', 'AL', 'MK', 'BA', 'ME', 'UA', 'RU'].includes(c))
      || ['it', 'fr', 'es', 'de', 'da', 'sv', 'nl', 'pl', 'cs', 'hu', 'el', 'pt', 'fi',
        'no', 'ro', 'bg', 'hr', 'sr', 'sk', 'sl', 'lt', 'lv', 'et', 'is', 'uk', 'ru',
        'ca', 'gl', 'eu', 'ga', 'cy'].includes(item?.original_language || detail?.original_language);
    return european && nicheEroticSignal(detail, item, state);
  },
  buildSources({ add, base, strong, visual, medium, explicit }) {
    const countries = ['IT', 'FR', 'ES', 'DE', 'DK', 'SE', 'NL', 'GB'].map(c => [{ with_origin_country: c }, 12, 7, 4]);
    const moreCountries = ['BE', 'PL', 'CZ', 'HU', 'GR', 'AT', 'CH', 'FI', 'NO', 'PT',
      'IE', 'RO', 'BG', 'HR', 'RS', 'SK', 'SI', 'LT', 'LV', 'EE', 'IS', 'UA', 'RU']
      .map(c => [{ with_origin_country: c }, 4, 3, 0]);
    const languages = ['it', 'fr', 'es', 'de', 'da', 'sv', 'nl', 'pl', 'cs', 'hu', 'el',
      'pt', 'fi', 'no', 'ro', 'bg', 'hr', 'sr', 'sk', 'sl', 'uk', 'ru', 'ca']
      .map(l => [{ with_original_language: l }, 5, 3, 0]);
    nicheGroupSources(add, base, strong, [...countries, ...moreCountries, ...languages]);
    nicheGroupSources(add, base, visual, [...countries, ...moreCountries]);
    nicheGroupSources(add, base, explicit || [], countries);
    nicheGroupSources(add, base, medium, countries.map(([e]) => [e, 8, 5, 4]));
    for (const [from, to] of [[1950, 1959], [1960, 1969], [1970, 1979], [1980, 1989],
      [1990, 1999], [2000, 2009], [2010, 2026]]) {
      nicheGroupSources(add, base, [...strong, ...visual], [[{
        with_origin_country: 'IT|FR|ES|DE|DK|SE|NL|GB|BE|PL|CZ|HU|GR|AT|CH|FI|NO|PT',
        'primary_release_date.gte': `${from}-01-01`, 'primary_release_date.lte': `${to}-12-31`
      }, 8, 5, 0]]);
    }
  }
};

// 4) Amantes e Infidelidade: traição, desejo proibido e triângulo
// amoroso com sinal erótico — drama de adultério sem sexo fica fora.
const AFFAIR_CLASSICS = [
  ['Unfaithful', 2002, 'en'], ['Fatal Attraction', 1987, 'en'], ['Eyes Wide Shut', 1999, 'en'],
  ['Indecent Proposal', 1993, 'en'], ['Damage', 1992, 'en'], ['The English Patient', 1996, 'en'],
  ['Closer', 2004, 'en'], ['Little Children', 2006, 'en'], ['Match Point', 2005, 'en'],
  ['Anna Karenina', 2012, 'en'], ['Madame Bovary', 2014, 'en'], ['The Painted Veil', 2006, 'en'],
  ['Atonement', 2007, 'en'], ['The Reader', 2008, 'en'], ['Chocolat', 2000, 'en'],
  ['Body Heat', 1981, 'en'], ['The Postman Always Rings Twice', 1981, 'en'],
  ['Double Indemnity', 1944, 'en'], ['The Last Seduction', 1994, 'en'],
  ['Wild Things', 1998, 'en'], ['Original Sin', 2001, 'en'], ['In the Cut', 2003, 'en'],
  ['We Don\'t Live Here Anymore', 2004, 'en'], ['The Door in the Floor', 2004, 'en'],
  ['Notes on a Scandal', 2006, 'en'], ['Chloe', 2009, 'en'], ['The Kids Are All Right', 2010, 'en'],
  ['Take This Waltz', 2011, 'en'], ['Passion', 2012, 'en'], ['Adore', 2013, 'en'],
  ['The Affair', 2014, 'en'], ['Fifty Shades of Grey', 2015, 'en'],
  ['Jules et Jim', 1962, 'fr'], ['La peau douce', 1964, 'fr'], ['Belle de jour', 1967, 'fr'],
  ['Les choses de la vie', 1970, 'fr'], ['La femme infidèle', 1969, 'fr'],
  ['Une histoire simple', 1978, 'fr'], ['La femme d\'à côté', 1981, 'fr'],
  ['Vivement dimanche!', 1983, 'fr'], ['Merci pour le chocolat', 2000, 'fr'],
  ['Swimming Pool', 2003, 'fr'], ['Partir', 2009, 'fr'], ['Une liaison pornographique', 1999, 'fr'],
  ['In the Mood for Love', 2000, 'cn'], ['2046', 2004, 'cn'], ['Lust, Caution', 2007, 'cn'],
  ['Ai no korīda', 1976, 'ja'], ['Haru', 1996, 'ja'], ['Shall We Dance?', 1996, 'ja'],
  ['Amantes', 1991, 'es'], ['Carne trémula', 1997, 'es'], ['Lucía y el sexo', 2001, 'es'],
  ['Malizia', 1973, 'it'], ['La chiave', 1983, 'it'], ['Io ballo da sola', 1996, 'it'],
  ['Dona Flor e Seus Dois Maridos', 1976, 'pt'], ['Eu Sei que Vou Te Amar', 1986, 'pt'],
  ['A Dama do Lotação', 1978, 'pt'], ['Romance', 2008, 'pt']
];

const AFFAIR_CONFIG = {
  id: 'affair-erotic',
  intensityWeights: { theme: 36, explicit: 30, visual: 14, genre: 14 },
  minVotes: 15,
  classics: AFFAIR_CLASSICS.concat([
    ['Sex, Lies, and Videotape', 1989, 'en'], ['Henry & June', 1990, 'en'],
    ["L'Amant", 1992, 'fr'], ['Bitter Moon', 1992, 'fr'],
    ['Young Adam', 2003, 'en'], ['Intimacy', 2001, 'en'],
    ['Nine Songs', 2004, 'en'], ['Closer', 2004, 'en'],
    ['Shame', 2011, 'en'], ['Nymphomaniac: Vol. I', 2013, 'en'],
    ['Love', 2015, 'fr'], ['The Handmaiden', 2016, 'ko'],
    ['Portrait de la jeune fille en feu', 2019, 'fr'], ['Ammonite', 2020, 'en'],
    ['Benedetta', 2021, 'fr'], ['Fair Play', 2023, 'en'],
    ['Deep Water', 2022, 'en'], ['Sanctuary', 2023, 'en'],
    ['Babygirl', 2024, 'en'], ['Passages', 2023, 'en'],
    ['Amarelo Manga', 2002, 'pt'], ['Baixio das Bestas', 2006, 'pt'],
    ['Falsa Loura', 2007, 'pt'], ['O Cheiro do Ralo', 2006, 'pt'],
    ['Cidade Baixa', 2005, 'pt'], ['Bruna Surfistinha', 2011, 'pt'],
    ['Paraísos Artificiais', 2012, 'pt'], ['Praia do Futuro', 2014, 'pt'],
    ['Tatuagem', 2013, 'pt'], ['Madame Satã', 2002, 'pt'],
    ['Eu Te Amo', 1981, 'pt'], ['A Dama do Lotação', 1978, 'pt'],
    ['Dona Flor e Seus Dois Maridos', 1976, 'pt'], ['Malizia', 1973, 'it'],
    ['La chiave', 1983, 'it'], ['Amantes', 1991, 'es'],
    ['Carne trémula', 1997, 'es'], ['Lucía y el sexo', 2001, 'es'],
    ['Ai no korīda', 1976, 'ja'], ['Se, jie', 2007, 'zh'],
    ['Une liaison pornographique', 1999, 'fr'], ['Partir', 2009, 'fr'],
    // Affair com erotismo garantido (v4.50.0):
    ['Blame It on Rio', 1984, 'en'], ['Class', 1983, 'en'],
    ['Cousins', 1989, 'en'], ['Enemies, a Love Story', 1989, 'en'],
    ['The Piano', 1993, 'en'], ['The End of the Affair', 1999, 'en'],
    ['The Girl on the Train', 2016, 'en'], ['Gone Girl', 2014, 'en'],
    ['Challengers', 2024, 'en'], ['Love Lies Bleeding', 2024, 'en'],
    ['La pianiste', 2001, 'fr'], ['Choses secrètes', 2002, 'fr'],
    ['Une nouvelle amie', 2014, 'fr'], ["La vie d'Adèle", 2013, 'fr'],
    ['Passion simple', 2020, 'fr'], ['Avec amour et acharnement', 2022, 'fr'],
    ["L'été dernier", 2023, 'fr'], ['Simple comme Sylvain', 2023, 'fr'],
    ['La cugina', 1974, 'it'], ['Grazie zia', 1968, 'it'],
    ['Peccati in famiglia', 1975, 'it'],
    ['Identificazione di una donna', 1982, 'it'],
    ['Le fate ignoranti', 2001, 'it'], ['La finestra di fronte', 2003, 'it'],
    ['Non ti muovere', 2004, 'it'], ['Ricordati di me', 2003, 'it'],
    ['Manuale d\'amore', 2005, 'it'],
    ['La mala educación', 2004, 'es'], ['Castillos de cartón', 2009, 'es'],
    ['Habitación en Roma', 2010, 'es'], ['El sexo de los ángeles', 2012, 'es'],
    ['Stockholm', 2013, 'es'], ['10.000 km', 2014, 'es'],
    ['Los abrazos rotos', 2009, 'es'],
    ['Y tu mamá también', 2001, 'es'], ['Batalla en el cielo', 2005, 'es'],
    ['Luz silenciosa', 2007, 'es'], ['Año bisiesto', 2010, 'es'],
    ['Nuestro tiempo', 2018, 'es'], ['El crimen del Padre Amaro', 2002, 'es'],
    ['Las mil y una', 2020, 'es'], ['Gloria', 2013, 'es'],
    ['Ema', 2019, 'es'], ['Pantaleón y las visitadoras', 1999, 'es'],
    ['No se lo digas a nadie', 1998, 'es'], ['Retablo', 2017, 'es'],
    ['Rosario Tijeras', 2005, 'es'],
    ['Chun gwong cha sit', 1997, 'cn'], ['Yihe Yuan', 2006, 'zh'],
    ['Chun feng chen zui de ye wan', 2009, 'zh'], ['Suzhou He', 2000, 'zh'],
    ['Ai qing wan sui', 1994, 'zh'], ['Tian bian yi duo yun', 2005, 'zh'],
    ['Drive My Car', 2021, 'ja'], ['Koi no tsumi', 2011, 'ja'],
    ['Tsumetai nettaigyo', 2010, 'ja'], ['Bakjwi', 2009, 'ko'],
    ['Sigani', 2006, 'ko'], ['Sum', 2007, 'ko'],
    ['Fire', 1996, 'hi'], ['Lipstick Under My Burkha', 2016, 'hi'],
    ['Masaan', 2015, 'hi'], ['Skoonheid', 2011, 'af'],
    ['Era Uma Vez Eu, Verônica', 2012, 'pt'], ['Estômago', 2007, 'pt'],
    ['O Lobo Atrás da Porta', 2013, 'pt']
  ]),
  excludeTitles: new Set([
    'The English Patient', 'Anna Karenina', 'The Painted Veil', 'Atonement',
    'Chocolat', 'Double Indemnity', 'Notes on a Scandal', 'The Kids Are All Right',
    'Take This Waltz', 'Jules et Jim', 'La peau douce', 'Belle de jour',
    'Les choses de la vie', 'La femme infidèle', 'Une histoire simple',
    'La femme d\'à côté', 'Vivement dimanche!', 'Merci pour le chocolat',
    'Swimming Pool', 'In the Mood for Love', '2046', 'Haru',
    'Shall We Dance?', 'Io ballo da sola', 'Eu Sei que Vou Te Amar',
    'Romance', 'The Affair', 'Madame Bovary', 'We Don\'t Live Here Anymore',
    'The Door in the Floor', 'Little Children', 'Match Point'
  ]),
  themeKeywords: ['adultery', 'infidelity', 'extramarital affair',
    'cheating', 'mistress', 'marital infidelity',
    'unfaithful wife', 'unfaithful husband', 'secret affair',
    'adulterous', 'cuckold', 'ménage à trois', 'threesome',
    'affair', 'love affair', 'extramarital', 'cheating wife',
    'cheating husband', 'swinger', 'open marriage', 'polyamory',
    'forbidden love', 'wife swapping',
    'partner swapping', 'sex party', 'orgy'],
  gate(detail, item, state) {
    if (item?._nicheCurated) return !EROTIC_MAINSTREAM_EXCLUDE.has(eroticTitleKey(detail, item));
    const ids = nicheKeywordIds(detail);
    const themed = ids.some(id => state.themeIds.has(id));
    // Adultério + sinal erótico DURO: drama de traição sem sexo fora.
    return themed && nicheEroticSignal(detail, item, state);
  },
  buildSources({ add, base, strong, visual, medium, theme, explicit }) {
    nicheGroupSources(add, base, theme, [[{}, 18, 10, 6]]);
    for (const genre of [18, 10749, 53, 35, 80]) {
      nicheGroupSources(add, base, theme, [[{ with_genres: String(genre) }, 10, 6, 4]]);
    }
    for (const [from, to] of [[1950, 1959], [1960, 1969], [1970, 1979], [1980, 1989],
      [1990, 1999], [2000, 2009], [2010, 2026]]) {
      nicheGroupSources(add, base, theme, [[{
        'primary_release_date.gte': `${from}-01-01`, 'primary_release_date.lte': `${to}-12-31`
      }, 7, 4, 0]]);
    }
    const countries = ['US', 'FR', 'IT', 'ES', 'BR', 'GB', 'DE', 'JP', 'KR', 'MX',
      'AR', 'CA', 'AU', 'DK', 'SE', 'NL', 'BE', 'PL', 'CZ', 'HU', 'AT', 'CH',
      'FI', 'NO', 'PT', 'HK', 'TW', 'IN', 'TH', 'PH', 'TR', 'GR', 'CO', 'PE',
      'CL', 'UY', 'ZA', 'IL', 'RU', 'UA', 'RO', 'HR', 'RS'];
    for (const country of countries) {
      nicheGroupSources(add, base, theme, [[{ with_origin_country: country }, 4, 2, 0]]);
    }
    const languages = ['en', 'fr', 'it', 'es', 'de', 'pt', 'ja', 'ko', 'da', 'sv',
      'nl', 'zh', 'cn', 'pl', 'cs', 'hu', 'fi', 'no', 'th', 'hi', 'tl', 'tr',
      'el', 'ru', 'uk', 'ro', 'hr', 'sr', 'he', 'ar', 'fa'];
    for (const lang of languages) {
      nicheGroupSources(add, base, theme, [[{ with_original_language: lang }, 3, 2, 0]]);
    }
    // Tema E sinal erótico no discover: mesmo gate, candidato certeiro.
    const themeKw = theme.join('|');
    if (themeKw) {
      for (const ids of [strong, visual, explicit || [], medium]) {
        if (ids.length) nicheGroupSources(add, base,
          [`${themeKw},${ids.join('|')}`], [[{}, 20, 10, 6]]);
      }
    }
  }
};

// Polêmicos de Sexo: filmes famosos por escândalo sexual, banimento,
// censura ou processo na época. Curadoria ampla de clássicos da polêmica
// + fontes de controvérsia/certificação adulta com sinal erótico forte.
const CONTROVERSIAL_SEX_CLASSICS = [
  ['Deep Throat', 1972, 'en'], ['Behind the Green Door', 1972, 'en'],
  ['The Devil in Miss Jones', 1973, 'en'], ['Ultimo tango a Parigi', 1972, 'it'],
  ['Salò o le 120 giornate di Sodoma', 1975, 'it'], ['Ai no korīda', 1976, 'ja'],
  ['Caligula', 1979, 'en'], ['Emmanuelle', 1974, 'fr'], ['Histoire d\'O', 1975, 'fr'],
  ['I Am Curious (Yellow)', 1967, 'sv'], ['Blow-Up', 1966, 'en'], ['Midnight Cowboy', 1969, 'en'],
  ['A Clockwork Orange', 1971, 'en'], ['Straw Dogs', 1971, 'en'], ['Deliverance', 1972, 'en'],
  ['The Exorcist', 1973, 'en'], ['Pink Flamingos', 1972, 'en'], ['Female Trouble', 1974, 'en'],
  ['Desperate Living', 1977, 'en'], ['Polyester', 1981, 'en'], ['Hairspray', 1988, 'en'],
  ['La grande bouffe', 1973, 'fr'], ['Les valseuses', 1974, 'fr'], ['Préparez vos mouchoirs', 1978, 'fr'],
  ['Bilitis', 1977, 'fr'], ['Madame Claude', 1977, 'fr'], ['La luna', 1979, 'it'],
  ['Cruising', 1980, 'en'], ['Dressed to Kill', 1980, 'en'], ['Body Double', 1984, 'en'],
  ['Crimes of Passion', 1984, 'en'], ['Angel Heart', 1987, 'en'], ['Henry: Portrait of a Serial Killer', 1986, 'en'],
  ['The Cook, the Thief, His Wife & Her Lover', 1989, 'en'], ['Wild at Heart', 1990, 'en'],
  ['Basic Instinct', 1992, 'en'], ['Boxing Helena', 1993, 'en'], ['Bad Lieutenant', 1992, 'en'],
  ['Man Bites Dog', 1992, 'fr'], ['Romance', 1999, 'fr'], ['Baise-moi', 2000, 'fr'],
  ['Intimité', 2001, 'fr'], ['Irréversible', 2002, 'fr'], ['Anatomie de l\'enfer', 2004, 'fr'],
  ['Crash', 1996, 'en'], ['Kids', 1995, 'en'], ['Showgirls', 1995, 'en'],
  ['Striptease', 1996, 'en'], ['Lolita', 1997, 'en'], ['Lolita', 1962, 'en'],
  ['Eyes Wide Shut', 1999, 'en'], ['Fight Club', 1999, 'en'], ['American Beauty', 1999, 'en'],
  ['Ken Park', 2002, 'en'], ['9 Songs', 2004, 'en'], ['Shortbus', 2006, 'en'],
  ['Destricted', 2006, 'en'], ['Antichrist', 2009, 'en'], ['Nymphomaniac: Vol. I', 2013, 'en'],
  ['Nymphomaniac: Vol. II', 2013, 'en'], ['La vie d\'Adèle', 2013, 'fr'], ['Love', 2015, 'fr'],
  ['Fifty Shades of Grey', 2015, 'en'], ['The Neon Demon', 2016, 'en'],
  ['Mektoub, My Love: Intermezzo', 2019, 'fr'], ['Blonde', 2022, 'en'],
  ['Poor Things', 2023, 'en'], ['Saltburn', 2023, 'en'], ['Babygirl', 2024, 'en'],
  ['Anora', 2024, 'en'], ['The Substance', 2024, 'en'],
  ['A Serbian Film', 2010, 'sr'], ['Martyrs', 2008, 'fr'], ['À l\'intérieur', 2007, 'fr'],
  ['Frontière(s)', 2007, 'fr'], ['Haute Tension', 2003, 'fr'], ['Sheitan', 2006, 'fr'],
  ['Trouble Every Day', 2001, 'fr'], ['Dans ma peau', 2002, 'fr'],
  ['Tetsuo: The Iron Man', 1989, 'ja'], ['Audition', 1999, 'ja'], ['Visitor Q', 2001, 'ja'],
  ['Ichi the Killer', 2001, 'ja'], ['Oldboy', 2003, 'ko'], ['The Handmaiden', 2016, 'ko'],
  ['Moebius', 2013, 'ko'], ['Pieta', 2012, 'ko'], ['Mother!', 2017, 'en'],
  ['The Last Temptation of Christ', 1988, 'en'], ['Je vous salue, Marie', 1985, 'fr'],
  ['Viridiana', 1961, 'es'], ['Belle de jour', 1967, 'fr'], ['Teorema', 1968, 'it'],
  ['Porcile', 1969, 'it'], ['Medea', 1969, 'it'], ['Il Decameron', 1971, 'it'],
  ['I racconti di Canterbury', 1972, 'it'], ['Il fiore delle Mille e una notte', 1974, 'it'],
  ['Todo modo', 1976, 'it'], ['La chiave', 1983, 'it'], ['Così fan tutte', 1992, 'it'],
  ['Pepi, Luci, Bom y otras chicas del montón', 1980, 'es'], ['Laberinto de pasiones', 1982, 'es'],
  ['Entre tinieblas', 1983, 'es'], ['Matador', 1986, 'es'], ['La ley del deseo', 1987, 'es'],
  ['¡Átame!', 1989, 'es'], ['Jamón jamón', 1992, 'es'], ['Huevos de oro', 1993, 'es'],
  ['Carne trémula', 1997, 'es'], ['Lucía y el sexo', 2001, 'es'], ['Hable con ella', 2002, 'es'],
  ['Diario de una ninfómana', 2008, 'es'], ['La piel que habito', 2011, 'es'],
  ['Dona Flor e Seus Dois Maridos', 1976, 'pt'], ['A Dama do Lotação', 1978, 'pt'],
  ['Pixote, a Lei do Mais Fraco', 1980, 'pt'], ['Eu Sei que Vou Te Amar', 1986, 'pt'],
  ['Amarelo Manga', 2002, 'pt'], ['Baixio das Bestas', 2006, 'pt'],
  ['O Cheiro do Ralo', 2006, 'pt'], ['Falsa Loura', 2007, 'pt']
];

const CONTROVERSIAL_SEX_CONFIG = {
  id: 'controversial-sex',
  intensityWeights: { theme: 42, explicit: 30, visual: 13, genre: 14, maxCert: 36 },
  minVotes: 25,
  classics: CONTROVERSIAL_SEX_CLASSICS.concat([
    ['The Devils', 1971, 'en'], ['WR: Misterije organizma', 1971, 'sr'],
    ['Sweet Movie', 1974, 'en'], ['Ai no bōrei', 1978, 'ja'],
    ['Maîtresse', 1976, 'fr'], ['The Image', 1975, 'fr'],
    ['Opening of Misty Beethoven', 1976, 'en'], ['Insatiable', 1980, 'en'],
    ['Debbie Does Dallas', 1978, 'en'], ['Behind the Green Door', 1972, 'en'],
    ['Deep Throat', 1972, 'en'], ['The Devil in Miss Jones', 1973, 'en'],
    ['Visitor Q', 2001, 'ja'], ['Moebius', 2013, 'ko'],
    ['The Handmaiden', 2016, 'ko'], ['Elle', 2016, 'fr'],
    ['Raw', 2016, 'fr'], ['Titane', 2021, 'fr'], ['Benedetta', 2021, 'fr'],
    ['Knife + Heart', 2018, 'fr'], ['After Blue', 2021, 'fr'],
    ['X', 2022, 'en'], ['Pearl', 2022, 'en'],
    ['Love Lies Bleeding', 2024, 'en'], ['Challengers', 2024, 'en'],
    ['The Love Witch', 2016, 'en'], ['The Duke of Burgundy', 2014, 'en'],
    ['Viva', 2015, 'en'], ['Q', 2011, 'fr'], ['Jeune et jolie', 2013, 'fr'],
    ['Blue Is the Warmest Colour', 2013, 'fr'], ['Nymphomaniac: Vol. I', 2013, 'en'],
    ['Nymphomaniac: Vol. II', 2013, 'en'], ['Love', 2015, 'fr'],
    ['Mektoub, My Love: Intermezzo', 2019, 'fr'], ['Blonde', 2022, 'en'],
    ['Poor Things', 2023, 'en'], ['Saltburn', 2023, 'en'],
    ['Babygirl', 2024, 'en'], ['Anora', 2024, 'en'],
    ['A Serbian Film', 2010, 'sr'], ['Ken Park', 2002, 'en'],
    ['9 Songs', 2004, 'en'], ['Shortbus', 2006, 'en'],
    ['Destricted', 2006, 'en'], ['Antichrist', 2009, 'en'],
    ['Crash', 1996, 'en'], ['Kids', 1995, 'en'], ['Showgirls', 1995, 'en'],
    ['Lolita', 1997, 'en'], ['Lolita', 1962, 'en'],
    ['Eyes Wide Shut', 1999, 'en'], ['Fifty Shades of Grey', 2015, 'en'],
    // Escândalo sexual/banimento/censura garantidos (v4.50.0):
    ['Ekstase', 1933, 'cs'], ['Baby Doll', 1956, 'en'],
    ['Et Dieu... créa la femme', 1956, 'fr'], ['Les Amants', 1958, 'fr'],
    ['Barbarella', 1968, 'en'], ['Myra Breckinridge', 1970, 'en'],
    ['Il portiere di notte', 1974, 'it'], ['La Dernière Femme', 1976, 'fr'],
    ['Die Blechtrommel', 1979, 'de'], ['Possession', 1981, 'en'],
    ['Blue Velvet', 1986, 'en'], ['Henry & June', 1990, 'en'],
    ['Damage', 1992, 'en'], ['Breaking the Waves', 1996, 'en'],
    ['The Pillow Book', 1996, 'en'], ['Idioterne', 1998, 'da'],
    ['Pola X', 1999, 'fr'], ['American Psycho', 2000, 'en'],
    ['Requiem for a Dream', 2000, 'en'], ['La Pianiste', 2001, 'fr'],
    ['Y tu mamá también', 2001, 'es'], ['The Brown Bunny', 2003, 'en'],
    ['The Dreamers', 2003, 'en'], ['Ma mère', 2004, 'fr'],
    ['Batalla en el cielo', 2005, 'es'], ['Se, jie', 2007, 'zh'],
    ['Import/Export', 2007, 'de'], ['Shame', 2011, 'en'],
    ['Klip', 2012, 'sr'], ['Paradies: Liebe', 2012, 'de'],
    ['Tatuagem', 2013, 'pt'], ["L'Inconnu du lac", 2013, 'fr'],
    ['Plemya', 2014, 'uk'], ['Boi Neon', 2015, 'pt'],
    ['Mektoub, My Love: Canto Uno', 2017, 'fr'], ['Climax', 2018, 'fr'],
    ['Divino Amor', 2019, 'pt'], ['Passages', 2023, 'en'],
    ['Queer', 2024, 'en'], ['Choses secrètes', 2002, 'fr'],
    ['La mala educación', 2004, 'es'], ['Grazie zia', 1968, 'it'],
    ['Bitter Moon', 1992, 'fr'], ['Women in Love', 1969, 'en'],
    ['Performance', 1970, 'en'], ['The Killing of Sister George', 1968, 'en'],
    ['Flesh', 1968, 'en'], ['Trash', 1970, 'en'],
    ['Chelsea Girls', 1966, 'en'], ['Multiple Maniacs', 1970, 'en'],
    ['Tystnaden', 1963, 'sv'], ['Suna no onna', 1964, 'ja'],
    ['Jag är nyfiken – en film i blått', 1968, 'sv'],
    ['Madame Satã', 2002, 'pt'], ['Cidade Baixa', 2005, 'pt'],
    ['Bruna Surfistinha', 2011, 'pt'], ['Febre do Rato', 2011, 'pt'],
    ['Paraísos Artificiais', 2012, 'pt'], ['Praia do Futuro', 2014, 'pt'],
    ['Eu Te Amo', 1981, 'pt'], ['Coisas Eróticas', 1982, 'pt'],
    ['Seom', 2000, 'ko'], ['Samaria', 2004, 'ko'],
    ['Gegen die Wand', 2004, 'de']
  ]),
  excludeTitles: new Set([
    'Straw Dogs', 'Deliverance', 'The Exorcist', 'Hairspray', 'Fight Club',
    'American Beauty', 'Man Bites Dog', 'Martyrs', 'À l\'intérieur',
    'Frontière(s)', 'Haute Tension', 'Sheitan', 'Trouble Every Day',
    'Dans ma peau', 'Tetsuo: The Iron Man', 'Audition', 'Ichi the Killer',
    'Oldboy', 'Pieta', 'Mother!', 'The Last Temptation of Christ',
    'Je vous salue, Marie', 'Viridiana', 'Medea', 'Todo modo',
    'Pixote, a Lei do Mais Fraco', 'The Neon Demon', 'The Substance',
    'Henry: Portrait of a Serial Killer', 'Striptease', 'Polyester',
    'Desperate Living', 'Female Trouble', 'Préparez vos mouchoirs',
    'La luna', 'Cruising', 'Boxing Helena', 'Bad Lieutenant',
    'I racconti di Canterbury', 'Il fiore delle Mille e una notte',
    'Pepi, Luci, Bom y otras chicas del montón', 'Laberinto de pasiones',
    'Entre tinieblas', 'Huevos de oro', 'Hable con ella',
    'Eu Sei que Vou Te Amar', 'O Cheiro do Ralo', 'Falsa Loura',
    'Blow-Up', 'Midnight Cowboy', 'A Clockwork Orange', 'Belle de jour',
    'Teorema', 'Porcile', 'Il Decameron'
  ]),
  themeKeywords: ['banned film', 'censorship', 'controversial', 'scandal',
    'obscenity', 'banned', 'video nasty', 'x-rated', 'nc-17',
    'sex scandal', 'censored', 'obscene', 'controversial film'],
  gate(detail, item, state) {
    if (item?._nicheCurated) return !EROTIC_MAINSTREAM_EXCLUDE.has(eroticTitleKey(detail, item));
    const ids = nicheKeywordIds(detail);
    const themed = ids.some(id => state.themeIds.has(id));
    // Polêmica DE SEXO: controvérsia/banimento/censura + sinal erótico
    // duro, ou certificação adulta máxima + sinal duro. Terror extremo
    // e polêmica sem sexo ficam fora.
    if (themed && nicheEroticSignal(detail, item, state)) return true;
    return hasMaxAdultCert(detail) && nicheEroticSignal(detail, item, state);
  },
  buildSources({ add, base, strong, visual, theme, explicit }) {
    nicheGroupSources(add, base, theme, [[{}, 14, 8, 5]]);
    const themeKw = theme.join('|');
    if (themeKw) {
      for (const ids of [strong, visual, explicit || []]) {
        if (ids.length) nicheGroupSources(add, base,
          [`${themeKw},${ids.join('|')}`], [[{}, 25, 12, 8]]);
      }
    }
    for (const [country, cert] of [['US', 'NC-17'], ['US', 'X'], ['GB', 'R18'],
      ['IT', 'VM18'], ['ES', 'X'], ['FR', '18']]) {
      nicheGroupSources(add, base, [...strong, ...visual],
        [[{ certification_country: country, certification: cert }, 12, 6, 0]]);
      nicheGroupSources(add, base, theme,
        [[{ certification_country: country, certification: cert }, 8, 4, 0]]);
      nicheGroupSources(add, base, explicit || [],
        [[{ certification_country: country, certification: cert }, 8, 4, 0]]);
    }
    for (const [from, to] of [[1930, 1959], [1960, 1969], [1970, 1979], [1980, 1989],
      [1990, 1999], [2000, 2009], [2010, 2026]]) {
      nicheGroupSources(add, base, theme, [[{
        'primary_release_date.gte': `${from}-01-01`, 'primary_release_date.lte': `${to}-12-31`
      }, 7, 4, 0]]);
      if (themeKw) nicheGroupSources(add, base,
        [`${themeKw},${[...strong, ...visual].join('|')}`], [[{
          'primary_release_date.gte': `${from}-01-01`, 'primary_release_date.lte': `${to}-12-31`
        }, 12, 8, 0]]);
    }
    const countries = ['US', 'FR', 'IT', 'ES', 'BR', 'GB', 'DE', 'JP', 'KR', 'DK',
      'SE', 'NL', 'BE', 'PL', 'CZ', 'HU', 'AT', 'CH', 'FI', 'NO', 'PT', 'MX',
      'AR', 'CA', 'AU', 'HK', 'TW', 'IN', 'TH', 'PH', 'TR', 'GR', 'CO', 'PE',
      'CL', 'UY', 'ZA', 'IL', 'RU', 'UA', 'RO', 'HR', 'RS', 'IR', 'EG'];
    for (const country of countries) {
      nicheGroupSources(add, base, theme, [[{ with_origin_country: country }, 4, 2, 0]]);
      if (themeKw) nicheGroupSources(add, base,
        [`${themeKw},${[...strong, ...visual].join('|')}`],
        [[{ with_origin_country: country }, 6, 3, 0]]);
    }
    const languages = ['en', 'fr', 'it', 'es', 'de', 'pt', 'ja', 'ko', 'da', 'sv',
      'nl', 'zh', 'cn', 'pl', 'cs', 'hu', 'fi', 'no', 'th', 'hi', 'tl', 'tr',
      'el', 'ru', 'uk', 'ro', 'hr', 'sr', 'he', 'ar', 'fa'];
    for (const lang of languages) {
      nicheGroupSources(add, base, theme, [[{ with_original_language: lang }, 3, 2, 0]]);
    }
  }
};

// ---------- Configuração sem cadastro (v4.45.0) ----------
// A configuração vive na própria URL, num segmento compacto e legível:
//   /c/max12.dub.min70.nohorror.sort-rating.hide-3_5.ord-2_0_1/manifest.json
//   /publico/c/.../manifest.json   (pública: nunca inclui eróticas)
// Sem conta, sem banco, sem guardar nada no servidor: quem tem o link tem
// a configuração. Índices de hide/ord são posições em manifest.catalogs
// (v1 do formato). Tokens desconhecidos são ignorados.
const CONFIG_SORTS = ['pop', 'rating', 'date', 'title'];
const CERT_ORDER = { L: 0, 6: 6, 10: 10, 12: 12, 14: 14, 16: 16, 18: 18 };

function parseConfig(token) {
  const cfg = { maxAge: null, dub: false, minRating: 0, noHorror: false, sort: null, hide: new Set(), order: null, raw: '' };
  if (!token) return cfg;
  const parts = [];
  for (const part of String(token).split('.').slice(0, 12)) {
    let m;
    if ((m = part.match(/^max(L|6|10|12|14|16)$/))) { cfg.maxAge = m[1] === 'L' ? 0 : Number(m[1]); parts.push(part); }
    else if (part === 'dub') { cfg.dub = true; parts.push(part); }
    else if ((m = part.match(/^min([0-9])([05])$/)) && Number(m[1]) <= 9) { cfg.minRating = Number(m[1]) + Number(m[2]) / 10; if (cfg.minRating > 0) parts.push(part); }
    else if (part === 'nohorror') { cfg.noHorror = true; parts.push(part); }
    else if ((m = part.match(/^sort-(pop|rating|date|title)$/))) { cfg.sort = m[1]; parts.push(part); }
    else if ((m = part.match(/^hide-([0-9_]{1,300})$/))) {
      for (const n of m[1].split('_')) { const i = Number(n); if (i >= 0 && i < manifest.catalogs.length) cfg.hide.add(i); }
      if (cfg.hide.size) parts.push(`hide-${[...cfg.hide].sort((a, b) => a - b).join('_')}`);
    } else if ((m = part.match(/^ord-([0-9_]{1,300})$/))) {
      const seen = new Set(); const order = [];
      for (const n of m[1].split('_')) { const i = Number(n); if (i >= 0 && i < manifest.catalogs.length && !seen.has(i)) { seen.add(i); order.push(i); } }
      if (order.length) { cfg.order = order; parts.push(`ord-${order.join('_')}`); }
    }
  }
  cfg.raw = parts.join('.');
  cfg.active = Boolean(cfg.raw);
  return cfg;
}

function configuredManifest(base, cfg) {
  if (!cfg.active) return base;
  let catalogs = base.catalogs.map((catalog, index) => ({ catalog, fullIndex: manifest.catalogs.indexOf(catalog) }));
  // Na pública, catalogs é subconjunto: indexOf acha a posição na completa.
  catalogs = catalogs.filter(({ catalog, fullIndex }) => {
    if (cfg.hide.has(fullIndex)) return false;
    if (cfg.maxAge !== null) {
      if (catalog.id.includes('erotic')) return false;
      const band = CATALOG_BANDS.find(b => `classificacao-${b.id}-p100` === catalog.id || `classificacao-${b.id}` === catalog.id);
      if (band && CERT_ORDER[band.cert] > cfg.maxAge) return false;
      if (catalog.id.includes('dublado-familia') && cfg.maxAge < 12) return false;
    }
    return true;
  });
  if (cfg.order) {
    const rank = new Map(cfg.order.map((fullIndex, i) => [fullIndex, i]));
    catalogs.sort((a, b) => (rank.get(a.fullIndex) ?? 1000 + a.fullIndex) - (rank.get(b.fullIndex) ?? 1000 + b.fullIndex));
  }
  return { ...base, catalogs: catalogs.map(({ catalog }) => catalog) };
}

function metaPassesConfig(meta, cfg) {
  if (!cfg.active) return true;
  if (cfg.maxAge !== null) {
    const cert = meta._cert;
    if (!cert || CERT_ORDER[cert] === undefined || CERT_ORDER[cert] > cfg.maxAge) return false;
  }
  if (cfg.dub && !meta._ptAudio) return false;
  if (cfg.minRating && (Number(meta._rating) || 0) < cfg.minRating) return false;
  if (cfg.noHorror && (meta._genreIds || []).includes(27)) return false;
  return true;
}

function sortMetas(metas, sort) {
  if (!sort) return metas;
  const by = {
    pop: (a, b) => (b._popularity || 0) - (a._popularity || 0) || (b._voteCount || 0) - (a._voteCount || 0),
    rating: (a, b) => (b._rating || 0) - (a._rating || 0) || (b._voteCount || 0) - (a._voteCount || 0),
    date: (a, b) => String(b._date || '').localeCompare(String(a._date || '')),
    title: (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR')
  }[sort];
  return by ? [...metas].sort(by) : metas;
}

function cleanMeta(meta) {
  const clean = {};
  for (const [k, v] of Object.entries(meta)) if (!k.startsWith('_') && k !== 'thumbLandscape') clean[k] = v;
  return clean;
}

// Página de configuração do Stremio/Nuvio: com behaviorHints.configurable
// no manifest, o botão Configurar abre {base}/configure (base = URL do
// manifest sem /manifest.json, incluindo /publico e /c/<config> quando já
// configurado). Por isso a página recebe a configuração atual e já abre
// preenchida com ela — reconfigurar não pode apagar as escolhas.
function configurePage(isPublic, cfg = parseConfig('')) {
  const rows = manifest.catalogs
    .map((c, i) => ({ i, type: c.type, id: c.id, name: c.name, search: (c.extra || []).some(e => e.name === 'search') }))
    .filter(r => !isPublic || !r.id.includes('erotic'));
  const visible = new Set(rows.map(r => r.i));
  const initial = {
    max: cfg.maxAge === null ? '' : cfg.maxAge === 0 ? 'maxL' : `max${cfg.maxAge}`,
    min: cfg.minRating ? `min${Math.floor(cfg.minRating)}${cfg.minRating % 1 ? '5' : '0'}` : '',
    sort: cfg.sort ? `sort-${cfg.sort}` : '',
    dub: Boolean(cfg.dub),
    nohorror: Boolean(cfg.noHorror),
    hidden: [...cfg.hide].filter(i => visible.has(i)),
    // ord parcial: os citados primeiro, o resto na ordem padrão.
    order: [...(cfg.order || []).filter(i => visible.has(i)),
      ...rows.map(r => r.i).filter(i => !(cfg.order || []).includes(i))]
  };
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Configurar — Classificação Indicativa Brasil</title>
<style>body{font-family:system-ui,sans-serif;background:#14101f;color:#f2eefc;margin:0;padding:16px;max-width:640px;margin:auto}
h1{font-size:20px}label{display:block;margin:12px 0 4px;font-weight:600}select,input{font-size:16px;padding:8px;border-radius:8px;width:100%}
.row{display:flex;align-items:center;gap:8px;background:#221a38;border-radius:10px;padding:8px;margin:6px 0}
.row span{flex:1}.row button{font-size:16px;padding:4px 10px;border-radius:8px;border:0;background:#3a2c5f;color:#fff}
#link{word-break:break-all;background:#0d0a18;padding:10px;border-radius:10px;font-size:13px}
a.btn{display:block;text-align:center;background:#6c3df4;color:#fff;padding:14px;border-radius:12px;text-decoration:none;font-weight:700;margin:12px 0}
button.copy{width:100%;padding:12px;border-radius:12px;border:0;background:#3a2c5f;color:#fff;font-size:16px}
small{color:#b9aede}.savebar{position:sticky;bottom:0;background:#14101f;padding:12px 0 16px;border-top:1px solid #3a2c5f;margin-top:16px}.savebar p{margin:0 0 4px}.savebar a.btn{margin:8px 0}#save-status{color:#9be7b0;font-size:14px;min-height:18px}</style></head><body>
<h1>Classificação Indicativa Brasil${isPublic ? ' (público)' : ''}</h1>
<p><small>Sem cadastro: suas escolhas vão no próprio link. Nada fica guardado no servidor.</small></p>
${cfg.active ? '<p><strong>Você está editando sua configuração atual.</strong> <small>Mude o que quiser e clique em Salvar no fim da página.</small></p>' : ''}
<label>Idade máxima</label><select id="max"><option value="">Sem limite</option><option value="maxL">Livre</option>
<option value="max6">Até 6 anos</option><option value="max10">Até 10 anos</option><option value="max12">Até 12 anos</option><option value="max14">Até 14 anos</option>
<option value="max16">Até 16 anos</option></select>
<label>Nota mínima (TMDB)</label><select id="min"><option value="">Qualquer</option><option value="min60">6,0</option>
<option value="min65">6,5</option><option value="min70">7,0</option><option value="min75">7,5</option><option value="min80">8,0</option></select>
<label>Ordenar títulos dentro das fileiras</label><select id="sort"><option value="">Padrão de cada fileira</option>
<option value="sort-pop">Mais populares</option><option value="sort-rating">Melhor nota</option>
<option value="sort-date">Mais recentes</option><option value="sort-title">Título (A–Z)</option></select>
<label><input type="checkbox" id="dub" style="width:auto"> Só dublado / áudio em português*</label>
<label><input type="checkbox" id="nohorror" style="width:auto"> Ocultar terror</label>
<p><small>*Sinal de dublagem do TMDB (streaming no Brasil + versão PT-BR), não é garantia de áudio.</small></p>
<label>Fileiras (desmarque para esconder, ↑↓ para reordenar)</label><div id="rows"></div>
<div class="savebar">
<p><strong>Salvar configuração</strong></p>
<p><small>Já tem o addon instalado? Salvar substitui a versão atual pela nova configuração — é o mesmo addon, sem desinstalar antes e sem perder nada. Primeira vez aqui? Salvar também instala.</small></p>
<a class="btn" id="save-stremio" href="#">Salvar no Stremio</a>
<a class="btn" id="save-nuvio" href="#">Salvar no Nuvio</a>
<p id="save-status" role="status"></p>
</div>
<button class="copy" id="copy">Copiar link do manifest</button>
<p id="link"></p>
<script>
const ROWS=${JSON.stringify(rows)};const PUB=${isPublic ? 'true' : 'false'};
const INITIAL=${JSON.stringify(initial)};
let order=INITIAL.order.slice();const hidden=new Set(INITIAL.hidden);
function setSelect(id,value){const el=document.getElementById(id);
if(value&&![...el.options].some(o=>o.value===value)){const o=document.createElement('option');o.value=value;o.textContent=value;el.appendChild(o);}
el.value=value;}
setSelect('max',INITIAL.max);setSelect('min',INITIAL.min);setSelect('sort',INITIAL.sort);
document.getElementById('dub').checked=INITIAL.dub;
document.getElementById('nohorror').checked=INITIAL.nohorror;
const rowsEl=document.getElementById('rows');
function render(){rowsEl.innerHTML='';order.forEach((idx,pos)=>{const r=ROWS.find(x=>x.i===idx);
const d=document.createElement('div');d.className='row';
d.innerHTML='<input type="checkbox" '+(hidden.has(idx)?'':'checked')+' style="width:auto"><span></span><button>↑</button><button>↓</button>';
d.querySelector('span').textContent=r.name;
d.querySelector('input').onchange=e=>{e.target.checked?hidden.delete(idx):hidden.add(idx);update();};
const[up,down]=d.querySelectorAll('button');
up.onclick=()=>{if(pos>0){[order[pos-1],order[pos]]=[order[pos],order[pos-1]];render();update();}};
down.onclick=()=>{if(pos<order.length-1){[order[pos+1],order[pos]]=[order[pos],order[pos+1]];render();update();}};
rowsEl.appendChild(d);});}
function update(){const parts=[];
const max=document.getElementById('max').value;if(max)parts.push(max);
if(document.getElementById('dub').checked)parts.push('dub');
const min=document.getElementById('min').value;if(min)parts.push(min);
if(document.getElementById('nohorror').checked)parts.push('nohorror');
const sort=document.getElementById('sort').value;if(sort)parts.push(sort);
if(hidden.size)parts.push('hide-'+[...hidden].sort((a,b)=>a-b).join('_'));
if(order.join()!==ROWS.map(r=>r.i).join())parts.push('ord-'+order.join('_'));
const base=location.origin+(PUB?'/publico':'');
const url=base+(parts.length?'/c/'+parts.join('.'):'')+'/manifest.json';
document.getElementById('link').textContent=url;
const bare=url.split('://')[1];
document.getElementById('save-stremio').href='stremio://'+bare;
document.getElementById('save-nuvio').href='nuvio://'+bare;}
document.querySelectorAll('select,input').forEach(el=>el.onchange=update);
document.getElementById('copy').onclick=()=>navigator.clipboard&&navigator.clipboard.writeText(document.getElementById('link').textContent);
for(const id of['save-stremio','save-nuvio'])document.getElementById(id).onclick=()=>{
document.getElementById('save-status').textContent='Abrindo o app para salvar… confirme lá e pronto, sua configuração nova substitui a atual.';};
render();update();
</script></body></html>`;
}


function normalizeText(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

// Busca inteligente: título PT-BR + original/inglês, ator/diretor
// (filmografia), saga/coleção e ID colado (tt1234567, tmdb:123, link
// themoviedb.org). v4.51.0: ano na consulta ("Matrix 1999"), tolerância a
// acento (TMDB + normalização) e erro de digitação (variantes só quando
// vem pouco resultado), ordenação por relevância do título com
// popularidade/votos como desempate, adulto só na versão completa.
function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

function parseSearchYear(q) {
  const m = q.match(/^(.*?)[\s(]+((?:19|20)\d{2})\)?\s*$/);
  if (m && normalizeText(m[1]).length >= 2) return { title: m[1].trim(), year: m[2] };
  return { title: q, year: '' };
}

function typoVariants(title) {
  const words = normalizeText(title).split(' ').filter(Boolean);
  const variants = [];
  const add = v => { if (v && v !== normalizeText(title) && !variants.includes(v)) variants.push(v); };
  // Prefixo da palavra longa sozinho primeiro: "breking bad" -> "brea"
  // acha Breaking Bad; os dois tokens com erro juntos não casam nada.
  words.forEach((w, i) => {
    if (w.length < 4) return;
    add(w.slice(0, 4));
    const swap = [...words]; swap[i] = w.slice(0, 4); add(swap.join(' '));
    add(w.slice(0, w.length - 1));
    swap[i] = w.slice(0, w.length - 1); add(swap.join(' '));
    swap[i] = w.slice(0, w.length - 2); add(swap.join(' '));
  });
  if (words.length > 1) {
    add(words.join(''));
    words.forEach((w, i) => add(words.filter((_, j) => j !== i).join(' ')));
  }
  words.forEach((w, i) => {
    if (w.length < 4) return;
    const swap = [...words];
    for (let j = 0; j < w.length - 1; j++) {
      swap[i] = w.slice(0, j) + w[j + 1] + w[j] + w.slice(j + 2); add(swap.join(' '));
    }
    swap[i] = w.replace(/(.)\1+/g, '$1'); add(swap.join(' '));
  });
  return variants.slice(0, 10);
}

function titleScore(item, nq, year) {
  const titles = [item.title, item.name, item.original_title, item.original_name, ...(item._altTitles || [])]
    .filter(Boolean).map(normalizeText);
  let score = 0;
  for (const t of titles) {
    if (t === nq) score = Math.max(score, 1000);
    else if (t.startsWith(nq + ' ') || t.startsWith(nq + ':')) score = Math.max(score, 800);
    else if (t.startsWith(nq)) score = Math.max(score, 700);
    else if (nq.split(' ').every(w => t.split(' ').includes(w))) score = Math.max(score, 600);
    else {
      const overlap = nq.split(' ').filter(w => t.includes(w)).length / Math.max(1, nq.split(' ').length);
      const dist = editDistance(nq, t);
      score = Math.max(score, overlap * 400 + (dist <= 2 ? 300 - dist * 80 : 0));
    }
  }
  const date = item.release_date || item.first_air_date || '';
  if (year && date.startsWith(year)) score += 250;
  score += Math.min(160, Math.log10(1 + (item.vote_count || 0)) * 40);
  score += Math.min(120, Math.log10(1 + (item.popularity || 0)) * 60);
  return score;
}

async function getSearch(type, query, key, origin, fetchImpl = fetch, cfg = parseConfig(''), isPublic = false) {
  if (!key) throw new Error('TMDB_API_KEY não configurada');
  const kind = type === 'movie' ? 'movie' : 'tv';
  const q = String(query || '').trim();
  if (!q) return [];
  const finish = metas => sortMetas(metas.filter(meta => metaPassesConfig(meta, cfg)), cfg.sort).slice(0, 20);

  const imdbId = q.match(/tt\d{6,}/)?.[0];
  const tmdbId = q.match(/tmdb[:\s]*(\d+)/i)?.[1]
    || q.match(/themoviedb\.org\/(movie|tv)\/(\d+)/)?.[2];
  if (imdbId || tmdbId) {
    let item = null;
    if (imdbId) {
      const find = await jsonFetch(tmdbUrl(`/find/${imdbId}`, key, { external_source: 'imdb_id', language: 'pt-BR' }), fetchImpl).catch(() => null);
      item = (type === 'movie' ? find?.movie_results : find?.tv_results)?.[0]
        || find?.movie_results?.[0] || find?.tv_results?.[0] || null;
      if (item) item = { ...item, _kind: find?.movie_results?.[0] === item || (type === 'movie' && find?.movie_results?.length) ? 'movie' : 'tv' };
    } else {
      const detail = await jsonFetch(tmdbUrl(`/${kind}/${tmdbId}`, key, { language: 'pt-BR' }), fetchImpl).catch(() => null)
        || await jsonFetch(tmdbUrl(`/${kind === 'movie' ? 'tv' : 'movie'}/${tmdbId}`, key, { language: 'pt-BR' }), fetchImpl).catch(() => null);
      if (detail) item = { ...detail, _kind: detail.title ? 'movie' : 'tv' };
    }
    if (!item?.poster_path || (isPublic && item.adult)) return [];
    return finish(await buildMetas(item._kind === 'movie' ? 'movie' : 'series', [item], key, origin, fetchImpl));
  }

  const { title: titleQuery, year } = parseSearchYear(q);
  const adult = isPublic ? 'false' : 'true';
  const yearParam = year ? (kind === 'movie' ? { year } : { first_air_date_year: year }) : {};
  const searchTitle = (query, language) => jsonFetch(tmdbUrl(`/search/${kind}`, key, {
    query, language, ...(language === 'pt-BR' ? { region: 'BR' } : {}),
    include_adult: adult, page: '1', ...yearParam
  }), fetchImpl).catch(() => null);

  const [titlePt, titleEn, people, collections] = await Promise.all([
    searchTitle(titleQuery, 'pt-BR'),
    searchTitle(titleQuery, 'en-US'),
    jsonFetch(tmdbUrl('/search/person', key, { query: titleQuery, language: 'pt-BR', page: '1' }), fetchImpl).catch(() => null),
    type === 'movie'
      ? jsonFetch(tmdbUrl('/search/collection', key, { query: titleQuery, language: 'pt-BR', page: '1' }), fetchImpl).catch(() => null)
      : Promise.resolve(null)
  ]);
  const nq = normalizeText(titleQuery);
  const byId = new Map();
  const mergeItems = results => {
    for (const item of results || []) {
      if (!item.poster_path || (isPublic && item.adult)) continue;
      const prev = byId.get(item.id);
      if (!prev) { byId.set(item.id, { ...item, _altTitles: [] }); continue; }
      prev._altTitles.push(item.title || item.name || '');
      prev.popularity = Math.max(prev.popularity || 0, item.popularity || 0);
      prev.vote_count = Math.max(prev.vote_count || 0, item.vote_count || 0);
    }
  };
  mergeItems(titlePt?.results);
  mergeItems(titleEn?.results);

  // Erro de digitação: só gasta chamadas extras quando a busca direta
  // rendeu pouco. Variantes truncadas/trocadas casam o título certo no
  // TMDB e a relevância (distância de edição) põe ele na frente.
  if (nq.length >= 4 && ![...byId.values()].some(item => titleScore(item, nq, year) >= 550)) {
    const variantResults = await Promise.all(
      typoVariants(titleQuery).map(v => searchTitle(v, 'pt-BR')));
    for (const r of variantResults) mergeItems(r?.results);
  }
  const titleItems = [...byId.values()]
    .sort((a, b) => titleScore(b, nq, year) - titleScore(a, nq, year));
  const exactTitle = titleItems.some(item =>
    [item.title, item.name, item.original_title, item.original_name].some(t => normalizeText(t) === nq));
  const person = (people?.results || []).filter(p => p.popularity > 1)
    .sort((a, b) => (normalizeText(b.name) === nq) - (normalizeText(a.name) === nq) || b.popularity - a.popularity)[0];
  const exactPerson = person && normalizeText(person.name) === nq;
  const collection = (collections?.results || [])
    .sort((a, b) => (normalizeText(b.name) === nq) - (normalizeText(a.name) === nq))[0];
  const exactCollection = collection && (normalizeText(collection.name) === nq
    || normalizeText(collection.name).startsWith(`${nq} `));

  const groups = [];
  // Com ano na consulta o usuário quer aquele título/ano, não a saga
  // inteira nem a filmografia: só título.
  if (year) groups.push('title');
  else {
  if (exactCollection && !exactTitle) groups.push('collection');
  if (exactPerson && !exactTitle) groups.push('person');
  groups.push('title');
  if (!groups.includes('person') && person) groups.push('person');
  if (!groups.includes('collection') && collection && exactCollection) groups.push('collection');
  }

  const metas = [];
  const seenMeta = new Set();
  for (const group of groups) {
    if (metas.length >= 20) break;
    // Só monta detalhe (chamada TMDB por título) do que pode entrar na
    // página: 24 candidatos bastam mesmo com filtro de configuração.
    const room = 24 - metas.length;
    let items = [];
    if (group === 'title') items = titleItems.slice(0, room);
    else if (group === 'person') {
      const credits = await jsonFetch(tmdbUrl(`/person/${person.id}/combined_credits`, key, { language: 'pt-BR' }), fetchImpl).catch(() => null);
      const all = [...(credits?.cast || []), ...(credits?.crew || []).filter(c => c.job === 'Director')];
      const seen = new Set();
      items = all.filter(item => item.media_type === kind && item.poster_path && !(isPublic && item.adult) && !seen.has(item.id) && seen.add(item.id))
        .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0)).slice(0, room);
    } else if (group === 'collection') {
      const detail = await jsonFetch(tmdbUrl(`/collection/${collection.id}`, key, { language: 'pt-BR' }), fetchImpl).catch(() => null);
      items = (detail?.parts || []).filter(item => item.poster_path && !(isPublic && item.adult))
        .sort((a, b) => String(a.release_date || '').localeCompare(String(b.release_date || ''))).slice(0, room);
    }
    if (!items.length) continue;
    for (const meta of await buildMetas(type, items, key, origin, fetchImpl)) {
      if (!seenMeta.has(meta.id)) { seenMeta.add(meta.id); metas.push(meta); }
    }
  }
  return finish(metas);
}

const SOAP_NETWORKS = {
  'classificacao-novelas-globo-v3': ['globo'],
  'classificacao-novelas-globo-v2': ['globo'],
  'classificacao-novelas-globo': ['globo'],
  'classificacao-novelas-sbt-v2': ['sbt', 'sistema brasileiro'],
  'classificacao-novelas-sbt': ['sbt', 'sistema brasileiro'],
  'classificacao-novelas-record-v2': ['record'],
  'classificacao-novelas-record': ['record']
};

const soapNetworkCache = {};

// Novelas por emissora sem varrer 800 detalhes: resolve o ID da rede no
// TMDB a partir de uma novela-semente conhecida, filtra direto no discover
// (with_networks, páginas em paralelo) e só busca detalhe (certificado +
// IMDb) em blocos até encher a página pedida. Antes eram 40 páginas
// sequenciais x 20 detalhes = 60s+ no Render free.
const SOAP_NETWORK_SEED = { globo: 'Avenida Brasil', sbt: 'Carrossel', record: 'Os Dez Mandamentos' };
const soapNetworkIdCache = {};

async function resolveSoapNetworkId(networkKeys, key, fetchImpl) {
  const cacheKey = networkKeys.join(',');
  if (soapNetworkIdCache[cacheKey]) return soapNetworkIdCache[cacheKey];
  const seed = SOAP_NETWORK_SEED[networkKeys[0]];
  if (!seed) return null;
  const found = await jsonFetch(tmdbUrl('/search/tv', key, { query: seed, language: 'pt-BR' }), fetchImpl).catch(() => null);
  const show = (found?.results || [])[0];
  if (!show) return null;
  const detail = await jsonFetch(tmdbUrl(`/tv/${show.id}`, key, {}), fetchImpl).catch(() => null);
  const network = (detail?.networks || []).find(n =>
    networkKeys.some(k => (n.name || '').toLowerCase().includes(k)));
  if (network?.id) soapNetworkIdCache[cacheKey] = network.id;
  return network?.id || null;
}

async function collectSoapCandidates(networkKeys, key, fetchImpl) {
  const cacheKey = networkKeys.join(',');
  if (soapNetworkCache[cacheKey]) return soapNetworkCache[cacheKey];
  const networkId = await resolveSoapNetworkId(networkKeys, key, fetchImpl);
  const passes = [
    { with_genres: '10766', maxPages: 25 },
    { with_genres: '18', maxPages: 15 }
  ];
  const seen = new Set();
  const candidates = [];
  await Promise.all(passes.map(async pass => {
    const params = page => {
      const base = {
        language: 'pt-BR', region: 'BR', sort_by: 'first_air_date.asc',
        with_genres: pass.with_genres, with_original_language: 'pt', with_origin_country: 'BR',
        'vote_count.gte': '0', page: String(page)
      };
      if (networkId) base.with_networks = String(networkId);
      return base;
    };
    const first = await jsonFetch(tmdbUrl('/discover/tv', key, params(1)), fetchImpl).catch(() => null);
    const totalPages = Math.min(first?.total_pages || 1, pass.maxPages);
    const rest = await Promise.all(Array.from({ length: totalPages - 1 }, (_, i) =>
      jsonFetch(tmdbUrl('/discover/tv', key, params(i + 2)), fetchImpl).catch(() => null)));
    for (const discover of [first, ...rest]) {
      for (const item of discover?.results || []) {
        if (!item.poster_path || seen.has(item.id)) continue;
        seen.add(item.id);
        candidates.push(item);
      }
    }
  }));
  // Mesmo acervo coletado (varredura cronológica completa), servido por
  // popularidade: as novelas mais procuradas primeiro, sem perder as
  // antigas da rolagem. Desempate por votos e depois estreia mais nova.
  candidates.sort((a, b) => (Number(b.popularity) || 0) - (Number(a.popularity) || 0)
    || (Number(b.vote_count) || 0) - (Number(a.vote_count) || 0)
    || (b.first_air_date || '').localeCompare(a.first_air_date || ''));
  const state = { candidates, metas: [], ids: new Set(), offset: 0, networkId };
  soapNetworkCache[cacheKey] = state;
  return state;
}

async function getSoapByNetwork(networkKeys, skip, key, origin, fetchImpl) {
  const page = Math.floor((Number(skip) || 0) / PAGE_SIZE) + 1;
  const state = await collectSoapCandidates(networkKeys, key, fetchImpl);
  const end = page * PAGE_SIZE;
  // Detalhe só do bloco necessário pra encher a página (certificado/IMDb/
  // episódios). Sem ID de rede resolvido, o detalhe também filtra emissora.
  while (state.offset < state.candidates.length && state.metas.length < end) {
    const chunk = state.candidates.slice(state.offset, state.offset + 40);
    state.offset += chunk.length;
    const details = await Promise.all(chunk.map(item =>
      jsonFetch(tmdbUrl(`/tv/${item.id}`, key, { append_to_response: 'external_ids,content_ratings' }), fetchImpl).catch(() => null)));
    chunk.forEach((item, index) => {
      const detail = details[index];
      if (!detail) return;
      if (!state.networkId) {
        const networks = (detail.networks || []).map(n => (n.name || '').toLowerCase());
        if (!networks.some(name => networkKeys.some(k => name.includes(k)))) return;
      }
      const isSoapGenre = (item.genre_ids || []).includes(10766);
      if (!isSoapGenre && (detail.number_of_episodes || 0) < 40) return;
      const imdbId = detail.external_ids?.imdb_id;
      if (!imdbId || state.ids.has(imdbId)) return;
      state.ids.add(imdbId);
      const cert = certificate(detail, 'series').toUpperCase() || '12';
      const date = item.first_air_date || '';
      state.metas.push({
        id: imdbId,
        type: 'series',
        name: item.name || imdbId,
        poster: `${origin}/poster/${cert}/w185${item.poster_path}`,
        posterShape: 'poster',
        releaseInfo: date ? date.slice(0, 4) : undefined,
        description: item.overview || undefined,
        _popularity: Number(item.popularity) || 0, _voteCount: Number(item.vote_count) || 0,
        _rating: Number(item.vote_average) || 0, _date: date || '', _cert: cert,
        _dubbed: false, _ptAudio: detail.original_language === 'pt',
        _genreIds: item.genre_ids || (detail.genres || []).map(g => g.id)
      });
    });
  }
  let collected = state.metas;
  if (networkKeys.includes('globo') && page === 1) {
    // Malhação entra separada por ano dentro da fileira da Globo.
    const index = collected.findIndex(meta => meta.name.toLowerCase() === 'malhação');
    if (index >= 0 && index < PAGE_SIZE) {
      const years = await getMalhacao(0, key, origin, fetchImpl);
      // Cap de 5 anos: com novelas por popularidade a Malhação subiu pro
      // topo e os ~30 anos dela tomariam a primeira página inteira.
      collected = [...collected.slice(0, index), ...years.slice(0, 5), ...collected.slice(index + 1)];
    }
  }
  return collected.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
}

let malhacaoCache = null;

async function getMalhacao(skip, key, origin, fetchImpl) {
  if (!malhacaoCache) {
    const found = await jsonFetch(tmdbUrl('/search/tv', key, { query: 'Malhação', language: 'pt-BR' }), fetchImpl);
    const show = (found.results || []).find(item => (item.name || '').toLowerCase() === 'malhação')
      || (found.results || [])[0];
    if (!show) return [];
    const detail = await jsonFetch(tmdbUrl(`/tv/${show.id}`, key, {
      language: 'pt-BR', append_to_response: 'external_ids,content_ratings'
    }), fetchImpl);
    const imdbId = detail?.external_ids?.imdb_id || `tmdb:${show.id}`;
    const cert = certificate(detail, 'series').toUpperCase() || '12';
    malhacaoCache = (detail.seasons || [])
      .filter(season => season.season_number > 0 && season.air_date)
      .sort((a, b) => a.air_date.localeCompare(b.air_date))
      .map(season => {
        const year = season.air_date.slice(0, 4);
        const posterPath = season.poster_path || show.poster_path;
        return {
          id: imdbId,
          type: 'series',
          name: `Malhação ${year}`,
          poster: posterPath ? `${origin}/poster/${cert}/w185${posterPath}` : undefined,
          posterShape: 'poster',
          releaseInfo: year,
          description: season.overview || `Temporada ${season.season_number} de Malhação (${year}). Abra e escolha a temporada ${season.season_number} na lista de episódios.`
        };
      });
  }
  const page = Math.floor((Number(skip) || 0) / PAGE_SIZE) + 1;
  return malhacaoCache.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
}


// Escolha da coleção TMDB de uma saga: a busca em pt-BR devolve também
// coleções de bastidores ("The Making of The Lord of the Rings" contém a
// query em inglês e era escolhida no lugar da trilogia — 2026-12-23).
// Bastidores/documentário/extras ficam fora; entre as demais, vence quem
// casa com a query ou com o nome PT da saga, nome mais curto primeiro.
function pickCollection(results, saga) {
  const all = results || [];
  const clean = all.filter(item => !/making of|behind the|documentary|documentário|special features|extras/i.test(item.name || ''));
  const pool = clean.length ? clean : all;
  const q = saga.query.toLowerCase();
  const n = saga.name.toLowerCase();
  return pool
    .map((item, index) => {
      const name = (item.name || '').toLowerCase();
      let score = -index;
      if (name === q || name === n) score += 100;
      else if (name.startsWith(q) || name.startsWith(n)) score += 50;
      else if (name.includes(q) || name.includes(n)) score += 25;
      score -= Math.min(name.length, 60) / 10;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score)[0]?.item;
}

const sagaCache = new Map();
const SAGA_CACHE_TTL = 24 * 60 * 60 * 1000;

async function collectionFilms(collectionId, key, origin, fetchImpl) {
  const detail = await jsonFetch(tmdbUrl(`/collection/${collectionId}`, key, { language: 'pt-BR' }), fetchImpl).catch(() => null);
  const parts = (detail?.parts || [])
    .filter(part => part.poster_path && part.release_date && !part.adult)
    .sort((a, b) => a.release_date.localeCompare(b.release_date));
  return { detail, films: await buildMetas('movie', parts, key, origin, fetchImpl) };
}

async function getSaga(saga, key, origin, fetchImpl = fetch) {
  const cached = sagaCache.get(saga.query);
  if (cached && Date.now() - cached.at < SAGA_CACHE_TTL) return cached.films;
  const found = await jsonFetch(tmdbUrl('/search/collection', key, { query: saga.query, language: 'pt-BR' }), fetchImpl).catch(() => null);
  const collection = pickCollection(found?.results, saga);
  if (!collection) return cached?.films || [];
  const { films } = await collectionFilms(collection.id, key, origin, fetchImpl);
  if (films.length) sagaCache.set(saga.query, { at: Date.now(), films });
  return films.length ? films : (cached?.films || []);
}

// Sagas automáticas (v4.52.0, pick 7 do Gerson): além das curadas, a
// fileira Coleções descobre franquias sozinha — filmes populares/famosos
// do TMDB apontam a coleção a que pertencem (belongs_to_collection);
// coleção com 2+ filmes e fora da curadoria vira card novo, abrindo em
// ordem de lançamento. Sem fileira nova na home. Descoberta cacheada
// 24h em memória (detalhes e coleções já têm cache próprio no jsonFetch).
let autoSagasCache = null;
let autoSagasInFlight = null;
function sagaNameKey(name) {
  return normalizeText(String(name || '').replace(/\b(coleção|collection|saga)\b/gi, ''));
}
function cleanSagaName(name) {
  return String(name || '')
    .replace(/^\s*(coleção|collection)\s*:\s*/i, '')
    .replace(/\s*(coleção|collection)\s*$/i, '')
    .replace(/[:\s]+$/, '').trim();
}
// Porta de qualidade da saga automática (conferência ao vivo 29/12):
// sem ela entraram franquia turca sem público no Brasil (Recep İvedik),
// saga ainda não lançada (Ramayana, parte 2 só em 2028) e coletânea de
// filme único com continuação futura (Era Uma Vez... Em Hollywood).
// Só vira card franquia com 2+ filmes JÁ lançados e público de verdade
// no TMDB (total de votos e um filme conhecido), que é o que separa
// Duna/Jumanji/Demon Slayer dessas intrusas.
function autoSagaPasses(parts, today = new Date().toISOString().slice(0, 10)) {
  const released = (parts || []).filter(part =>
    part.poster_path && part.release_date && part.release_date <= today && !part.adult);
  if (released.length < 2) return false;
  const votes = released.map(part => Number(part.vote_count) || 0);
  return votes.reduce((sum, v) => sum + v, 0) >= 2000 && Math.max(...votes) >= 1000;
}
// Coleção automática que é variação de saga curada ("Vingadores:",
// "Batman: A Queda do Morcego", "Jogos Vorazes: Nova Trilogia") não
// duplica o card curado: compara também o trecho antes de ":"/"(".
function isCuratedSagaName(name) {
  const full = sagaNameKey(name);
  const head = sagaNameKey(String(name || '').split(/[:()]/)[0]);
  return Object.values(SAGAS).some(saga => {
    const keys = [sagaNameKey(saga.name), sagaNameKey(saga.query),
      sagaNameKey(saga.name.split(/[:()]/)[0]), sagaNameKey(saga.query.split(/[:()]/)[0])];
    return keys.includes(full) || (head.length >= 4 && keys.includes(head));
  });
}
async function discoverAutoSagas(key, fetchImpl = fetch) {
  if (autoSagasCache && Date.now() - autoSagasCache.at < SAGA_CACHE_TTL) return autoSagasCache.list;
  if (autoSagasInFlight) return autoSagasInFlight;
  autoSagasInFlight = (async () => {
    const pages = await Promise.all([
      jsonFetch(tmdbUrl('/movie/popular', key, { language: 'pt-BR', page: '1' }), fetchImpl).catch(() => null),
      jsonFetch(tmdbUrl('/movie/popular', key, { language: 'pt-BR', page: '2' }), fetchImpl).catch(() => null),
      jsonFetch(tmdbUrl('/movie/top_rated', key, { language: 'pt-BR', page: '1' }), fetchImpl).catch(() => null)
    ]);
    const movies = [];
    const seenMovie = new Set();
    for (const page of pages) for (const m of page?.results || []) {
      if (m.adult || seenMovie.has(m.id)) continue;
      seenMovie.add(m.id); movies.push(m);
    }
    const details = await Promise.all(movies.map(m =>
      jsonFetch(tmdbUrl(`/movie/${m.id}`, key, { language: 'pt-BR' }), fetchImpl).catch(() => null)));
    const byCollection = new Map();
    details.forEach((detail, i) => {
      const col = detail?.belongs_to_collection;
      if (!col?.id || isCuratedSagaName(col.name)) return;
      // Intrusas confirmadas ao vivo 29/12 (TMDB traz parte extra/futura
      // com data que passa no filtro): fora pelo nome.
      if (/recep|ramayana|era uma vez.*hollywood/i.test(normalizeText(col.name))) return;
      const prev = byCollection.get(col.id);
      byCollection.set(col.id, {
        id: col.id,
        name: cleanSagaName(col.name) || col.name,
        poster_path: col.poster_path, backdrop_path: col.backdrop_path,
        score: Math.max(prev?.score || 0, Number(movies[i].popularity) || 0) + (prev ? 10 : 0)
      });
    });
    const candidates = [...byCollection.values()].sort((a, b) => b.score - a.score).slice(0, 48);
    // Só franquia de verdade: 2+ filmes já lançados, com pôster e
    // público (autoSagaPasses); a contagem do card é dos lançados.
    const today = new Date().toISOString().slice(0, 10);
    const checked = await Promise.all(candidates.map(async col => {
      const detail = await jsonFetch(tmdbUrl(`/collection/${col.id}`, key, { language: 'pt-BR' }), fetchImpl).catch(() => null);
      const parts = (detail?.parts || []).filter(part =>
        part.poster_path && part.release_date && part.release_date <= today && !part.adult);
      return autoSagaPasses(detail?.parts, today) ? { ...col, count: parts.length } : null;
    }));
    const list = checked.filter(Boolean).slice(0, 40);
    if (list.length) autoSagasCache = { at: Date.now(), list };
    return list.length ? list : (autoSagasCache?.list || []);
  })().finally(() => { autoSagasInFlight = null; });
  return autoSagasInFlight;
}

// Top da Semana (v4.52.0, pick 10 do Gerson): títulos mais abertos pelos
// usuários do addon nos últimos 7 dias, como primeiro card da fileira
// Coleções (sem fileira nova). Conta só aberturas que chegam à origem
// (cache da borda subconta, igual ao /stats.json), sem IP nem identidade:
// só id, nome, pôster e contagem por dia, em memória (zera em deploy).
// Aberturas da versão pública e da completa são separadas: título adulto
// aberto na completa nunca aparece no Top da pública.
const topOpens = { full: new Map(), public: new Map() };
function recordTopOpen(type, id, meta, isPublic, req) {
  if (!meta || !/^tt\d+$/.test(id)) return;
  if (req && BOT_UA.test(String(req.headers['user-agent'] || ''))) return;
  const day = statsDay();
  const bucket = topOpens[isPublic ? 'public' : 'full'];
  for (const old of bucket.keys()) {
    if ((Date.parse(day) - Date.parse(old)) / 86400000 > 7) bucket.delete(old);
  }
  let today = bucket.get(day);
  if (!today) { today = new Map(); bucket.set(day, today); }
  const key = `${type}:${id}`;
  const prev = today.get(key);
  today.set(key, {
    type, id, count: (prev?.count || 0) + 1,
    name: (meta.name && meta.name !== id) ? meta.name : (prev?.name || id),
    poster: meta.poster || prev?.poster,
    background: meta.background || prev?.background,
    releaseInfo: meta.releaseInfo || prev?.releaseInfo,
    certification: meta.certification || prev?.certification
  });
  if (today.size > 5000) today.delete(today.keys().next().value);
}
function topWeekList(isPublic) {
  const totals = new Map();
  for (const today of topOpens[isPublic ? 'public' : 'full'].values()) {
    for (const item of today.values()) {
      const prev = totals.get(`${item.type}:${item.id}`);
      totals.set(`${item.type}:${item.id}`, { ...item, count: (prev?.count || 0) + item.count });
    }
  }
  return [...totals.values()].sort((a, b) => b.count - a.count).slice(0, 30);
}

let curatedCardsCache = null;
async function curatedSagaCards(key, fetchImpl) {
  if (curatedCardsCache && Date.now() - curatedCardsCache.at < SAGA_CACHE_TTL) return curatedCardsCache.cards;
  const cards = await Promise.all(Object.entries(SAGAS).map(async ([id, saga]) => {
    const found = await jsonFetch(tmdbUrl('/search/collection', key, { query: saga.query, language: 'pt-BR' }), fetchImpl).catch(() => null);
    const collection = pickCollection(found?.results, saga);
    return {
      id: `colecao3:${id.replace('classificacao-saga-', '')}`,
      type: 'series',
      name: `Saga ${saga.name}`,
      poster: collection?.poster_path ? `https://image.tmdb.org/t/p/w500${collection.poster_path}` : undefined,
      posterShape: 'poster',
      background: collection?.backdrop_path ? `https://image.tmdb.org/t/p/w1280${collection.backdrop_path}` : undefined,
      description: `Todos os filmes da saga ${saga.name}, em ordem de lançamento. Abra para ver a coletânea completa.`,
      _cert: 'L', _ptAudio: true, _rating: 10, _genreIds: []
    };
  }));
  if (cards.some(c => c.poster)) curatedCardsCache = { at: Date.now(), cards };
  return cards;
}

async function getCollections(skip, key, origin, fetchImpl = fetch, isPublic = false) {
  const [curated, auto] = await Promise.all([
    curatedSagaCards(key, fetchImpl),
    discoverAutoSagas(key, fetchImpl).catch(() => [])
  ]);
  const top = topWeekList(isPublic);
  const topCard = {
    id: 'colecao3:top-semana',
    type: 'series',
    name: '🏆 Top da Semana (mais abertos)',
    poster: top[0]?.poster?.replace(/\/w342\//, '/w500/') || curated[0]?.poster,
    posterShape: 'poster',
    background: top[0]?.background || curated[0]?.background,
    description: 'Os filmes e séries mais abertos pelos usuários deste addon nos últimos 7 dias, do mais aberto para o menos. Atualiza conforme o pessoal assiste.',
    _cert: 'L', _ptAudio: true, _rating: 10, _genreIds: []
  };
  const autoCards = auto.map(col => ({
    id: `colecao3:auto-${col.id}`,
    type: 'series',
    name: `Saga ${col.name}`,
    poster: col.poster_path ? `https://image.tmdb.org/t/p/w500${col.poster_path}` : undefined,
    posterShape: 'poster',
    background: col.backdrop_path ? `https://image.tmdb.org/t/p/w1280${col.backdrop_path}` : undefined,
    description: `Franquia completa de ${col.name}: ${col.count} filmes em ordem de lançamento. Coletânea automática do addon.`,
    _cert: 'L', _ptAudio: true, _rating: 10, _genreIds: []
  }));
  // Picks 6 e 7 (v4.54.0) dentro de Coleções, sem fileira nova na home:
  // aleatório 'me surpreenda' e sai em breve no streaming Brasil.
  const randomCard = {
    id: 'colecao3:aleatorio', type: 'series',
    name: '🎲 Aleatório (me surpreenda)',
    poster: curated[1]?.poster || topCard.poster, posterShape: 'poster',
    background: curated[1]?.background || topCard.background,
    description: 'Não sabe o que assistir? Abra e receba 30 filmes e séries embaralhados na hora, dos mais populares e bem avaliados. Cada abertura embaralha de novo. Sem conteúdo adulto.',
    _cert: 'L', _ptAudio: true, _rating: 10, _genreIds: []
  };
  const upcomingCard = {
    id: 'colecao3:sai-em-breve', type: 'series',
    name: '📅 Sai em Breve (streaming Brasil)',
    poster: curated[2]?.poster || topCard.poster, posterShape: 'poster',
    background: curated[2]?.background || topCard.background,
    description: 'Filmes com lançamento digital/streaming marcado no Brasil nos próximos 60 dias e séries estreando, com a data em cada título. Datas do TMDB, podem mudar.',
    _cert: 'L', _ptAudio: true, _rating: 10, _genreIds: []
  };
  const all = [topCard, randomCard, upcomingCard, ...curated, ...autoCards];
  const start = Number(skip) || 0;
  return all.slice(start, start + PAGE_SIZE);
}


// Vídeos da coletânea no formato mais limpo que o protocolo permite:
// título com ano, SEM overview (sinopse por cima do card poluía a TV) e
// SEM released (a data falsa de 1º de janeiro virava "31 de dezembro do
// ano anterior" no fuso local). O cliente ainda rotula como episódio —
// isso é do cliente, não há campo de coleção no protocolo Stremio.
function collectionVideos(films) {
  return films.map((film, index) => ({
    id: film.id,
    title: film.releaseInfo ? `${film.name} (${film.releaseInfo})` : film.name,
    season: 1,
    episode: index + 1,
    thumbnail: collectionThumbnail(film),
    available: true
  }));
}

async function resolveTopItems(top, key, fetchImpl) {
  return Promise.all(top.map(async item => {
    if (item.poster && item.name !== item.id) return item;
    const find = await jsonFetch(tmdbUrl(`/find/${item.id}`, key, { external_source: 'imdb_id', language: 'pt-BR' }), fetchImpl).catch(() => null);
    const found = (item.type === 'movie' ? find?.movie_results : find?.tv_results)?.[0];
    if (!found) return item;
    return {
      ...item,
      name: found.title || found.name || item.name,
      poster: found.poster_path ? `https://image.tmdb.org/t/p/w500${found.poster_path}` : item.poster,
      background: found.backdrop_path ? `https://image.tmdb.org/t/p/w1280${found.backdrop_path}` : item.background,
      releaseInfo: (found.release_date || found.first_air_date || '').slice(0, 4) || item.releaseInfo
    };
  }));
}

async function getTopWeekMeta(key, origin, fetchImpl = fetch, isPublic = false) {
  let top = await resolveTopItems(topWeekList(isPublic), key, fetchImpl);
  let seeded = false;
  if (top.length < 10) {
    // Começo frio (deploy zerou a contagem): completa com as tendências
    // da semana no TMDB até a contagem real encher — dito na descrição.
    const trending = await jsonFetch(tmdbUrl('/trending/all/week', key, { language: 'pt-BR' }), fetchImpl).catch(() => null);
    const today = new Date().toISOString().slice(0, 10);
    const movies = (trending?.results || []).filter(r => r.media_type === 'movie' && !r.adult && (!r.release_date || r.release_date <= today));
    const shows = (trending?.results || []).filter(r => r.media_type === 'tv' && (!r.first_air_date || r.first_air_date <= today));
    const [movieMetas, showMetas] = await Promise.all([
      buildMetas('movie', movies, key, origin, fetchImpl),
      buildMetas('series', shows, key, origin, fetchImpl)
    ]);
    const known = new Set(top.map(t => t.id));
    const fill = [...movieMetas, ...showMetas].filter(m => !known.has(m.id))
      .map(m => ({ type: m.type, id: m.id, name: m.name, poster: m.poster, background: m.background, releaseInfo: m.releaseInfo, count: 0 }));
    if (fill.length) { seeded = true; top = [...top, ...fill].slice(0, 30); }
  }
  return {
    id: 'colecao3:top-semana',
    type: 'series',
    name: '🏆 Top da Semana (mais abertos)',
    poster: top[0]?.poster?.replace(/\/w342\//, '/w500/'),
    posterShape: 'poster',
    background: top[0]?.background,
    description: seeded
      ? 'Filmes e séries mais abertos pelos usuários deste addon nos últimos 7 dias. Enquanto a contagem da semana enche, o restante da lista vem das tendências da semana.'
      : 'Filmes e séries mais abertos pelos usuários deste addon nos últimos 7 dias, do mais aberto para o menos.',
    videos: top.map((item, index) => ({
      id: item.id,
      title: `${index + 1}. ${item.name}${item.releaseInfo ? ` (${item.releaseInfo})` : ''}${item.count ? ` — ${item.count} abertura${item.count > 1 ? 's' : ''}` : ''}`,
      season: 1,
      episode: index + 1,
      thumbnail: collectionThumbnail(item),
      available: true
    }))
  };
}


// Aleatório (pick 6): pool popular/bem avaliado/tendência, sem adulto
// nas duas versões, embaralhado a cada abertura (handler não cacheia).
async function getRandomMeta(key, origin, fetchImpl = fetch) {
  const pages = await Promise.all([
    jsonFetch(tmdbUrl('/trending/all/week', key, { language: 'pt-BR' }), fetchImpl).catch(() => null),
    jsonFetch(tmdbUrl('/movie/popular', key, { language: 'pt-BR', page: '1' }), fetchImpl).catch(() => null),
    jsonFetch(tmdbUrl('/movie/top_rated', key, { language: 'pt-BR', page: '1' }), fetchImpl).catch(() => null),
    jsonFetch(tmdbUrl('/tv/popular', key, { language: 'pt-BR', page: '1' }), fetchImpl).catch(() => null)
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const pool = [];
  const seen = new Set();
  const add = (item, type) => {
    const date = item.release_date || item.first_air_date || '';
    if (!item.poster_path || item.adult || (date && date > today) || seen.has(`${type}:${item.id}`)) return;
    seen.add(`${type}:${item.id}`); pool.push({ item, type });
  };
  for (const r of pages[0]?.results || []) if (r.media_type === 'movie' || r.media_type === 'tv') add(r, r.media_type === 'movie' ? 'movie' : 'series');
  for (const r of pages[1]?.results || []) add(r, 'movie');
  for (const r of pages[2]?.results || []) add(r, 'movie');
  for (const r of pages[3]?.results || []) add(r, 'series');
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked = pool.slice(0, 30);
  const [movieMetas, seriesMetas] = await Promise.all([
    buildMetas('movie', picked.filter(p => p.type === 'movie').map(p => p.item), key, origin, fetchImpl),
    buildMetas('series', picked.filter(p => p.type === 'series').map(p => p.item), key, origin, fetchImpl)
  ]);
  const byName = new Map([...movieMetas, ...seriesMetas].map(m => [`${m.type}:${m.name}`, m]));
  const ordered = picked.map(p => byName.get(`${p.type}:${p.item.title || p.item.name}`)).filter(Boolean);
  if (!ordered.length) return null;
  return {
    id: 'colecao3:aleatorio', type: 'series',
    name: '🎲 Aleatório (me surpreenda)',
    poster: ordered[0].poster?.replace(/\/w185\//, '/w500/'), posterShape: 'poster',
    background: ordered[0].background,
    description: '30 filmes e séries embaralhados na hora, dos mais populares e bem avaliados. Feche e abra de novo para embaralhar outra vez. Sem conteúdo adulto.',
    videos: ordered.map((m, index) => ({
      id: m.id, title: `🎲 ${m.name}${m.releaseInfo ? ` (${m.releaseInfo})` : ''}`,
      season: 1, episode: index + 1, thumbnail: collectionThumbnail(m), available: true
    }))
  };
}

// Sai em breve (pick 7): lançamento digital (tipo 4) no Brasil nos
// próximos 60 dias + séries estreando no período, data no título.
async function getUpcomingMeta(key, origin, fetchImpl = fetch) {
  const today = new Date();
  const iso = d => d.toISOString().slice(0, 10);
  const until = new Date(today.getTime() + 60 * 24 * 60 * 60 * 1000);
  const [movies, shows] = await Promise.all([
    jsonFetch(tmdbUrl('/discover/movie', key, {
      language: 'pt-BR', region: 'BR', watch_region: 'BR',
      with_release_type: '4', 'primary_release_date.gte': iso(today),
      'primary_release_date.lte': iso(until), sort_by: 'popularity.desc', 'vote_count.gte': '5'
    }), fetchImpl).catch(() => null),
    jsonFetch(tmdbUrl('/discover/tv', key, {
      language: 'pt-BR', watch_region: 'BR',
      'first_air_date.gte': iso(today), 'first_air_date.lte': iso(until),
      sort_by: 'popularity.desc'
    }), fetchImpl).catch(() => null)
  ]);
  const movieItems = (movies?.results || []).filter(r => r.poster_path && !r.adult).slice(0, 20);
  const showItems = (shows?.results || []).filter(r => r.poster_path).slice(0, 10);
  const [movieMetas, seriesMetas] = await Promise.all([
    buildMetas('movie', movieItems, key, origin, fetchImpl),
    buildMetas('series', showItems, key, origin, fetchImpl)
  ]);
  const dateOf = m => m._date || '9999';
  const all = [...movieMetas, ...seriesMetas].sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
  if (!all.length) return null;
  return {
    id: 'colecao3:sai-em-breve', type: 'series',
    name: '📅 Sai em Breve (streaming Brasil)',
    poster: all[0].poster?.replace(/\/w185\//, '/w500/'), posterShape: 'poster',
    background: all[0].background,
    description: 'Lançamentos digitais/streaming marcados no Brasil nos próximos 60 dias e séries estreando, do mais perto para o mais longe. Datas do TMDB, podem mudar sem aviso.',
    videos: all.map((m, index) => ({
      id: m.id,
      title: `📅 ${formatDateBR(m._date)} — ${m.name}${m.releaseInfo ? ` (${m.releaseInfo})` : ''}`,
      season: 1, episode: index + 1, thumbnail: collectionThumbnail(m), available: true
    }))
  };
}

async function getCollectionMeta(slug, key, origin, fetchImpl = fetch, isPublic = false) {
  if (slug === 'top-semana') return getTopWeekMeta(key, origin, fetchImpl, isPublic);
  if (slug === 'aleatorio') return getRandomMeta(key, origin, fetchImpl);
  if (slug === 'sai-em-breve') return getUpcomingMeta(key, origin, fetchImpl);
  const autoMatch = slug.match(/^auto-(\d+)$/);
  if (autoMatch) {
    const { detail, films } = await collectionFilms(autoMatch[1], key, origin, fetchImpl);
    if (!films.length) return null;
    const name = cleanSagaName(detail?.name || 'Franquia');
    return {
      id: `colecao3:${slug}`,
      type: 'series',
      name: `Saga ${name}`,
      poster: detail?.poster_path ? `https://image.tmdb.org/t/p/w500${detail.poster_path}` : films[0]?.poster?.replace(/\/w(?:185|342)\//, '/w500/'),
      posterShape: 'poster',
      background: detail?.backdrop_path ? `https://image.tmdb.org/t/p/w1280${detail.backdrop_path}` : films[0]?.background?.replace('/w780/', '/w1280/'),
      description: `Coletânea completa da saga ${name}: ${films.length} filmes em ordem de lançamento, com selo de classificação indicativa no pôster.`,
      videos: collectionVideos(films)
    };
  }
  const entry = Object.entries(SAGAS).find(([id]) => id.replace('classificacao-saga-', '') === slug);
  if (!entry) return null;
  const [, saga] = entry;
  const films = await getSaga(saga, key, origin, fetchImpl);
  return {
    id: `colecao3:${slug}`,
    type: 'series',
    name: `Saga ${saga.name}`,
    poster: films[0]?.poster?.replace(/\/w(?:185|342)\//, '/w500/'),
    posterShape: 'poster',
    background: films[0]?.background?.replace('/w780/', '/w1280/'),
    description: `Coletânea completa da saga ${saga.name}: ${films.length} filmes em ordem de lançamento, com selo de classificação indicativa no pôster.`,
    videos: collectionVideos(films)
  };
}

// Clássicos da TV aberta brasileira, curadoria manual por título e ano.
// Reorganização 2026-12-25 (pedido do Gerson: estava bagunçado, quer os
// clássicos de cada programa e o maior acervo possível): cada fileira
// abre pelos campeões de reprise/identidade do programa e segue em
// blocos reconhecíveis, sem duplicar título dentro da fileira nem entre
// as duas. Sessão da Tarde (Globo) = família, romance, comédia, teen,
// aventura/fantasia, animação e brasileiros de tarde. Cinema em Casa
// (SBT) = ação, artes marciais, terror/monstros, ficção, suspense e a
// comédia que o SBT passava à tarde/noite. Ids versionados para furar o
// cache de 12h da ordem antiga; ids antigos seguem como alias.
// Sessão da Tarde: mais reprisados primeiro, depois blocos por clima.
const SESSAO_DA_TARDE = [
  ["Ghost", 1990], ["The Blue Lagoon", 1980], ["Ferris Bueller's Day Off", 1986], ["Coming to America", 1988],
  ["Return to the Blue Lagoon", 1991], ["Maid in Manhattan", 2002], ["13 Going on 30", 2004], ["The Beverly Hillbillies", 1993],
  ["Home Alone", 1990], ["The Goonies", 1985], ["The Karate Kid", 1984], ["Mrs. Doubtfire", 1993],
  ["My Girl", 1991], ["Secret Admirer", 1985], ["Back to the Future", 1985], ["Gremlins", 1984],
  ["Big", 1988], ["The Breakfast Club", 1985], ["Sixteen Candles", 1984], ["O Auto da Compadecida", 2000],
  ["A Princesa Xuxa e os Trapalhões", 1989], ["Lua de Cristal", 1990], ["Edward Scissorhands", 1990], ["Sister Act", 1992],
  ["Pretty Woman", 1990], ["Dirty Dancing", 1987], ["The Mask", 1994], ["Ace Ventura: Pet Detective", 1994],
  ["Dumb and Dumber", 1994], ["Jumanji", 1995], ["Matilda", 1996], ["Pretty in Pink", 1986],
  ["Some Kind of Wonderful", 1987], ["Say Anything...", 1989], ["Can't Buy Me Love", 1987], ["Teen Wolf", 1985],
  ["Weird Science", 1985], ["Mannequin", 1987], ["License to Drive", 1988], ["Back to School", 1986],
  ["Summer School", 1987], ["Better Off Dead...", 1985], ["One Crazy Summer", 1986], ["The Sure Thing", 1985],
  ["Valley Girl", 1983], ["Just One of the Guys", 1985], ["Real Genius", 1985], ["Adventures in Babysitting", 1987],
  ["Don't Tell Mom the Babysitter's Dead", 1991], ["Clueless", 1995], ["10 Things I Hate About You", 1999], ["She's All That", 1999],
  ["Never Been Kissed", 1999], ["Drive Me Crazy", 1999], ["Angus", 1995], ["Airborne", 1993],
  ["Encino Man", 1992], ["Son in Law", 1993], ["St. Elmo's Fire", 1985], ["Footloose", 1984],
  ["Flashdance", 1983], ["Top Gun", 1986], ["The Outsiders", 1983], ["Stand by Me", 1986],
  ["Now and Then", 1995], ["The Sandlot", 1993], ["Air Bud", 1997], ["The Mighty Ducks", 1992],
  ["D2: The Mighty Ducks", 1994], ["D3: The Mighty Ducks", 1996], ["Little Giants", 1994], ["Rookie of the Year", 1993],
  ["Little Big League", 1994], ["Angels in the Outfield", 1994], ["The Big Green", 1995], ["First Kid", 1996],
  ["Good Burger", 1997], ["Harriet the Spy", 1996], ["Fly Away Home", 1996], ["Shiloh", 1996],
  ["My Dog Skip", 2000], ["Because of Winn-Dixie", 2005], ["Bridge to Terabithia", 2007], ["Charlotte's Web", 2006],
  ["Hotel for Dogs", 2009], ["Marley & Me", 2008], ["Dolphin Tale", 2011], ["We Bought a Zoo", 2011],
  ["Paddington", 2014], ["Paddington 2", 2017], ["Christopher Robin", 2018], ["Mary Poppins", 1964],
  ["Mary Poppins Returns", 2018], ["Chitty Chitty Bang Bang", 1968], ["Bedknobs and Broomsticks", 1971], ["Pete's Dragon", 1977],
  ["Escape to Witch Mountain", 1975], ["Return from Witch Mountain", 1978], ["Freaky Friday", 1976], ["The Parent Trap", 1961],
  ["That Darn Cat!", 1965], ["The Shaggy Dog", 1959], ["The Love Bug", 1968], ["The Absent-Minded Professor", 1961],
  ["Son of Flubber", 1963], ["Honey, I Shrunk the Kids", 1989], ["Honey, I Blew Up the Kid", 1992], ["Honey, We Shrunk Ourselves", 1997],
  ["Jingle All the Way", 1996], ["The Santa Clause", 1994], ["Elf", 2003], ["Miracle on 34th Street", 1994],
  ["Home Alone 2: Lost in New York", 1992], ["Dennis the Menace", 1993], ["Richie Rich", 1994], ["Casper", 1995],
  ["Babe", 1995], ["101 Dalmatians", 1996], ["Stuart Little", 1999], ["Inspector Gadget", 1999],
  ["Flubber", 1997], ["George of the Jungle", 1997], ["Space Jam", 1996], ["Beethoven", 1992],
  ["Beethoven's 2nd", 1993], ["Free Willy", 1993], ["Free Willy 2: The Adventure Home", 1995], ["Andre", 1994],
  ["Black Beauty", 1994], ["Lassie", 1994], ["Monkey Trouble", 1994], ["Baby's Day Out", 1994],
  ["Blank Check", 1994], ["North", 1994], ["Getting Even with Dad", 1994], ["The Next Karate Kid", 1994],
  ["The Karate Kid Part II", 1986], ["The Karate Kid Part III", 1989], ["Teen Wolf Too", 1987], ["Short Circuit", 1986],
  ["Short Circuit 2", 1988], ["Batteries Not Included", 1987], ["Harry and the Hendersons", 1987], ["Mac and Me", 1988],
  ["The Monster Squad", 1987], ["Little Monsters", 1989], ["Drop Dead Fred", 1991], ["Coneheads", 1993],
  ["The Flintstones", 1994], ["The Addams Family", 1991], ["Addams Family Values", 1993], ["Hocus Pocus", 1993],
  ["The Witches", 1990], ["Beetlejuice", 1988], ["Gremlins 2: The New Batch", 1990], ["My Girl 2", 1994],
  ["E.T. the Extra-Terrestrial", 1982], ["Flight of the Navigator", 1986], ["Explorers", 1985], ["The Last Starfighter", 1984],
  ["WarGames", 1983], ["Tron", 1982], ["Cocoon", 1985], ["Cocoon: The Return", 1988],
  ["The NeverEnding Story", 1984], ["Labyrinth", 1986], ["Willow", 1988], ["The Princess Bride", 1987],
  ["Hook", 1991], ["Zathura: A Space Adventure", 2005], ["The Spiderwick Chronicles", 2008], ["The Chronicles of Narnia: The Lion, the Witch and the Wardrobe", 2005],
  ["The Chronicles of Narnia: Prince Caspian", 2008], ["The Golden Compass", 2007], ["Eragon", 2006], ["Inkheart", 2008],
  ["Bedtime Stories", 2008], ["Night at the Museum", 2006], ["Night at the Museum: Battle of the Smithsonian", 2009], ["Percy Jackson & the Olympians: The Lightning Thief", 2010],
  ["The Sorcerer's Apprentice", 2010], ["Journey to the Center of the Earth", 2008], ["Race to Witch Mountain", 2009], ["Back to the Future Part II", 1989],
  ["Back to the Future Part III", 1990], ["Ghostbusters", 1984], ["Ghostbusters II", 1989], ["Men in Black", 1997],
  ["Men in Black II", 2002], ["Galaxy Quest", 1999], ["Evolution", 2001], ["The Truman Show", 1998],
  ["Pleasantville", 1998], ["Blast from the Past", 1999], ["Groundhog Day", 1993], ["Sleepless in Seattle", 1993],
  ["You've Got Mail", 1998], ["Notting Hill", 1999], ["My Best Friend's Wedding", 1997], ["Runaway Bride", 1999],
  ["While You Were Sleeping", 1995], ["French Kiss", 1995], ["Sabrina", 1995], ["One Fine Day", 1996],
  ["Fools Rush In", 1997], ["Ever After", 1998], ["Hope Floats", 1998], ["Message in a Bottle", 1999],
  ["City of Angels", 1998], ["The Bodyguard", 1992], ["Benny & Joon", 1993], ["Corrina, Corrina", 1994],
  ["Only You", 1994], ["I.Q.", 1994], ["Moonstruck", 1987], ["Working Girl", 1988],
  ["Baby Boom", 1987], ["Mystic Pizza", 1988], ["Steel Magnolias", 1989], ["Fried Green Tomatoes", 1991],
  ["Beaches", 1988], ["Driving Miss Daisy", 1989], ["Father of the Bride", 1991], ["Father of the Bride Part II", 1995],
  ["Three Men and a Baby", 1987], ["Three Men and a Little Lady", 1990], ["Look Who's Talking", 1989], ["Look Who's Talking Too", 1990],
  ["Twins", 1988], ["Kindergarten Cop", 1990], ["Uncle Buck", 1989], ["The Great Outdoors", 1988],
  ["Planes, Trains and Automobiles", 1987], ["Overboard", 1987], ["Splash", 1984], ["Mannequin Two: On the Move", 1991],
  ["Weekend at Bernie's", 1989], ["Police Academy", 1984], ["The Naked Gun: From the Files of Police Squad!", 1988], ["Airplane!", 1980],
  ["Hot Shots!", 1991], ["Robin Hood: Men in Tights", 1993], ["Spaceballs", 1987], ["Sister Act 2: Back in the Habit", 1993],
  ["Liar Liar", 1997], ["Bruce Almighty", 2003], ["Evan Almighty", 2007], ["Click", 2006],
  ["Mr. Deeds", 2002], ["Big Daddy", 1999], ["The Waterboy", 1998], ["Happy Gilmore", 1996],
  ["Billy Madison", 1995], ["The Wedding Singer", 1998], ["50 First Dates", 2004], ["Just Go with It", 2011],
  ["Grown Ups", 2010], ["Paul Blart: Mall Cop", 2009], ["Zookeeper", 2011], ["School of Rock", 2003],
  ["Nacho Libre", 2006], ["Dodgeball: A True Underdog Story", 2004], ["Rat Race", 2001], ["How to Lose a Guy in 10 Days", 2003],
  ["Hitch", 2005], ["Sweet Home Alabama", 2002], ["Legally Blonde", 2001], ["Legally Blonde 2: Red, White & Blonde", 2003],
  ["Miss Congeniality", 2000], ["The Princess Diaries", 2001], ["The Princess Diaries 2: Royal Engagement", 2004], ["Ella Enchanted", 2004],
  ["A Cinderella Story", 2004], ["Cheaper by the Dozen", 2003], ["Cheaper by the Dozen 2", 2005], ["Daddy Day Care", 2003],
  ["Are We There Yet?", 2005], ["Johnson Family Vacation", 2004], ["Yours, Mine & Ours", 2005], ["RV", 2006],
  ["Zoom", 2006], ["Sky High", 2005], ["Herbie Fully Loaded", 2005], ["The Lizzie McGuire Movie", 2003],
  ["Confessions of a Teenage Drama Queen", 2004], ["Raise Your Voice", 2004], ["Ice Princess", 2005], ["Aquamarine", 2006],
  ["Sleepover", 2004], ["Nancy Drew", 2007], ["Kit Kittredge: An American Girl", 2008], ["Beverly Hills Chihuahua", 2008],
  ["Marmaduke", 2010], ["Yogi Bear", 2010], ["The Smurfs", 2011], ["Alvin and the Chipmunks", 2007],
  ["Hop", 2011], ["Diary of a Wimpy Kid", 2010], ["Judy Moody and the Not Bummer Summer", 2011], ["Ramona and Beezus", 2010],
  ["Soul Surfer", 2011], ["Hugo", 2011], ["The Sound of Music", 1965], ["Singin' in the Rain", 1952],
  ["The Wizard of Oz", 1939], ["Willy Wonka & the Chocolate Factory", 1971], ["Charlie and the Chocolate Factory", 2005], ["Annie", 1982],
  ["Oliver!", 1968], ["The King and I", 1956], ["My Fair Lady", 1964], ["Funny Girl", 1968],
  ["Hello, Dolly!", 1969], ["Fiddler on the Roof", 1971], ["Grease", 1978], ["Saturday Night Fever", 1977],
  ["Xanadu", 1980], ["Can't Stop the Music", 1980], ["The Blues Brothers", 1980], ["Fame", 1980],
  ["Cocktail", 1988], ["Days of Thunder", 1990], ["Point Break", 1991], ["Thelma & Louise", 1991],
  ["A Few Good Men", 1992], ["Scent of a Woman", 1992], ["Philadelphia", 1993], ["Forrest Gump", 1994],
  ["Apollo 13", 1995], ["Jerry Maguire", 1996], ["As Good as It Gets", 1997], ["Good Will Hunting", 1997],
  ["The Green Mile", 1999], ["Cast Away", 2000], ["What Women Want", 2000], ["Bridget Jones's Diary", 2001],
  ["Amélie", 2001], ["My Big Fat Greek Wedding", 2002], ["Catch Me If You Can", 2002], ["Big Fish", 2003],
  ["Love Actually", 2003], ["The Terminal", 2004], ["Finding Neverland", 2004], ["The Pursuit of Happyness", 2006],
  ["The Devil Wears Prada", 2006], ["Hairspray", 2007], ["Mamma Mia!", 2008], ["Slumdog Millionaire", 2008],
  ["The Proposal", 2009], ["Julie & Julia", 2009], ["The Blind Side", 2009], ["Toy Story", 1995],
  ["Toy Story 2", 1999], ["Toy Story 3", 2010], ["Finding Nemo", 2003], ["Monsters, Inc.", 2001],
  ["The Incredibles", 2004], ["Cars", 2006], ["Ratatouille", 2007], ["WALL·E", 2008],
  ["Up", 2009], ["Kung Fu Panda", 2008], ["Madagascar", 2005], ["Ice Age", 2002],
  ["Rio", 2011], ["Despicable Me", 2010], ["Megamind", 2010], ["Happy Feet", 2006],
  ["Surf's Up", 2007], ["Open Season", 2006], ["Over the Hedge", 2006], ["Flushed Away", 2006],
  ["Chicken Run", 2000], ["Shrek", 2001], ["Shrek 2", 2004], ["Shrek the Third", 2007],
  ["Shrek Forever After", 2010], ["How to Train Your Dragon", 2010], ["Aladdin", 1992], ["The Lion King", 1994],
  ["Beauty and the Beast", 1991], ["The Little Mermaid", 1989], ["Hercules", 1997], ["Mulan", 1998],
  ["Tarzan", 1999], ["The Emperor's New Groove", 2000], ["Lilo & Stitch", 2002], ["Brother Bear", 2003],
  ["Pocahontas", 1995], ["The Hunchback of Notre Dame", 1996], ["Robin Hood", 1973], ["The Aristocats", 1970],
  ["One Hundred and One Dalmatians", 1961], ["Lady and the Tramp", 1955], ["Cinderella", 1950], ["Snow White and the Seven Dwarfs", 1937],
  ["Sleeping Beauty", 1959], ["Peter Pan", 1953], ["Alice in Wonderland", 1951], ["The Jungle Book", 1967],
  ["The Fox and the Hound", 1981], ["Oliver & Company", 1988], ["The Great Mouse Detective", 1986], ["The Rescuers", 1977],
  ["An American Tail", 1986], ["The Land Before Time", 1988], ["All Dogs Go to Heaven", 1989], ["The Secret of NIMH", 1982],
  ["FernGully: The Last Rainforest", 1992], ["Thumbelina", 1994], ["The Swan Princess", 1994], ["Anastasia", 1997],
  ["Quest for Camelot", 1998], ["The Iron Giant", 1999], ["The Prince of Egypt", 1998], ["Spirit: Stallion of the Cimarron", 2002],
  ["Sinbad: Legend of the Seven Seas", 2003], ["The Road to El Dorado", 2000], ["Chicken Little", 2005], ["Meet the Robinsons", 2007],
  ["Bolt", 2008], ["The Princess and the Frog", 2009], ["Tangled", 2010], ["Frozen", 2013],
  ["Moana", 2016], ["Zootopia", 2016], ["Coco", 2017], ["The Boss Baby", 2017],
  ["Sing", 2016], ["The Secret Life of Pets", 2016], ["Trolls", 2016], ["Ferdinand", 2017],
  ["Smallfoot", 2018], ["Super Xuxa Contra o Baixo Astral", 1988], ["Xuxa Requebra", 1999], ["Xuxa Popstar", 2000],
  ["Xuxa e os Duendes", 2001], ["Xuxa Abracadabra", 2003], ["Xuxa e o Tesouro da Cidade Perdida", 2004], ["Xuxa Gêmeas", 2006],
  ["Os Trapalhões na Terra dos Monstros", 1989], ["Os Trapalhões na Serra Pelada", 1982], ["A Filha dos Trapalhões", 1984], ["O Casamento dos Trapalhões", 1988],
  ["Uma Escola Atrapalhada", 1990], ["Os Heróis Trapalhões: Uma Aventura na Selva", 1988], ["Simão, o Fantasma Trapalhão", 1998], ["Didi Quer Ser Criança", 2004],
  ["Didi, o Caçador de Tesouros", 2006], ["O Noviço Rebelde", 1997], ["Lisbela e o Prisioneiro", 2003], ["Se Eu Fosse Você", 2006],
  ["Se Eu Fosse Você 2", 2009], ["De Pernas pro Ar", 2010], ["Minha Mãe é uma Peça", 2013], ["Vai que Cola: O Filme", 2015],
  ["Os Farofeiros", 2018], ["Detetives do Prédio Azul: O Filme", 2017], ["Turma da Mônica: Laços", 2019], ["Turma da Mônica: Lições", 2021],
  ["Eduardo e Mônica", 2020], ["O Menino Maluquinho: O Filme", 1995], ["Castelo Rá-Tim-Bum: O Filme", 1999], ["Tainá: Uma Aventura na Amazônia", 2000],
  ["Tainá 2: A Aventura Continua", 2004], ["Fala Sério, Mãe!", 2017], ["Socorro, Virei Uma Garota!", 2019], ["Cinderela Pop", 2019],
  ["Tudo por um Pop Star", 2018], ["Meus 15 Anos", 2017], ["O Shaolin do Sertão", 2016], ["Cine Holliúdy", 2012],
  ["O Homem que Copiava", 2003], ["Saneamento Básico, o Filme", 2007], ["Tapete Vermelho", 2005], ["Dois Filhos de Francisco", 2005],
  ["Meu Nome Não É Johnny", 2008], ["Era Uma Vez...", 2008], ["Chico Xavier", 2010], ["Nosso Lar", 2010],
  ["Divã", 2009], ["Muita Calma Nessa Hora", 2010], ["Até que a Sorte nos Separe", 2012], ["O Concurso", 2013],
  ["Mato sem Cachorro", 2013], ["S.O.S. Mulheres ao Mar", 2014], ["Loucas pra Casar", 2015], ["Qualquer Gato Vira-Lata", 2011],
  ["E Aí... Comeu?", 2012], ["Os Penetras", 2012], ["Minha Vida em Marte", 2018], ["O Candidato Honesto", 2014]
];

// Cinema em Casa: identidade SBT primeiro, depois blocos por gênero.
const CINEMA_EM_CASA = [
  ["First Blood", 1982], ["The Terminator", 1984], ["A Nightmare on Elm Street", 1984], ["An American Werewolf in London", 1981],
  ["Alligator", 1980], ["Tremors", 1990], ["The Blob", 1988], ["Arachnophobia", 1990],
  ["Christine", 1983], ["Starship Troopers", 1997], ["Problem Child", 1990], ["Mad Max", 1979],
  ["Raw Deal", 1986], ["Starman", 1984], ["Silver Bullet", 1985], ["Children of the Corn", 1984],
  ["The Fortress", 1985], ["Buried Alive", 1990], ["Monster in the Closet", 1986], ["The Return of the Living Dead", 1985],
  ["Rocky", 1976], ["Predator", 1987], ["Die Hard", 1988], ["Lethal Weapon", 1987],
  ["RoboCop", 1987], ["Commando", 1985], ["Cobra", 1986], ["Kickboxer", 1989],
  ["Bloodsport", 1988], ["Rambo: First Blood Part II", 1985], ["Rambo III", 1988], ["Rocky II", 1979],
  ["Rocky III", 1982], ["Rocky IV", 1985], ["Rocky V", 1990], ["Over the Top", 1987],
  ["Tango & Cash", 1989], ["Demolition Man", 1993], ["Cliffhanger", 1993], ["The Specialist", 1994],
  ["Assassins", 1995], ["Daylight", 1996], ["Cop Land", 1997], ["Judge Dredd", 1995],
  ["Get Carter", 2000], ["Driven", 2001], ["Terminator 2: Judgment Day", 1991], ["Terminator 3: Rise of the Machines", 2003],
  ["Predator 2", 1990], ["Total Recall", 1990], ["The Running Man", 1987], ["Red Heat", 1988],
  ["Eraser", 1996], ["True Lies", 1994], ["Last Action Hero", 1993], ["End of Days", 1999],
  ["The 6th Day", 2000], ["Collateral Damage", 2002], ["Lionheart", 1990], ["Double Impact", 1991],
  ["Universal Soldier", 1992], ["Hard Target", 1993], ["Timecop", 1994], ["Sudden Death", 1995],
  ["The Quest", 1996], ["Maximum Risk", 1996], ["Double Team", 1997], ["Knock Off", 1998],
  ["Legionnaire", 1998], ["Desert Heat", 1999], ["Replicant", 2001], ["In Hell", 2003],
  ["Under Siege", 1992], ["Under Siege 2: Dark Territory", 1995], ["Above the Law", 1988], ["Hard to Kill", 1990],
  ["Marked for Death", 1990], ["Out for Justice", 1991], ["On Deadly Ground", 1994], ["Fire Down Below", 1997],
  ["The Glimmer Man", 1996], ["Exit Wounds", 2001], ["Half Past Dead", 2002], ["Missing in Action", 1984],
  ["Missing in Action 2: The Beginning", 1985], ["Braddock: Missing in Action III", 1988], ["The Delta Force", 1986], ["Delta Force 2: The Colombian Connection", 1990],
  ["Invasion U.S.A.", 1985], ["Code of Silence", 1985], ["Lone Wolf McQuade", 1983], ["Hero and the Terror", 1988],
  ["Hellbound", 1994], ["Sidekicks", 1992], ["Top Dog", 1995], ["Forest Warrior", 1996],
  ["The Big Boss", 1971], ["Fist of Fury", 1972], ["The Way of the Dragon", 1972], ["Enter the Dragon", 1973],
  ["Game of Death", 1978], ["Police Story", 1985], ["Police Story 2", 1988], ["Police Story 3: Super Cop", 1992],
  ["Project A", 1983], ["Project A Part II", 1987], ["Armour of God", 1986], ["Armour of God II: Operation Condor", 1991],
  ["Wheels on Meals", 1984], ["My Lucky Stars", 1985], ["Twinkle, Twinkle, Lucky Stars", 1985], ["Dragons Forever", 1988],
  ["Miracles", 1989], ["Operation Condor", 1991], ["Twin Dragons", 1992], ["City Hunter", 1993],
  ["Drunken Master", 1978], ["Drunken Master II", 1994], ["Rumble in the Bronx", 1995], ["First Strike", 1996],
  ["Mr. Nice Guy", 1997], ["Who Am I?", 1998], ["Rush Hour", 1998], ["Rush Hour 2", 2001],
  ["Rush Hour 3", 2007], ["Shanghai Noon", 2000], ["Shanghai Knights", 2003], ["The Tuxedo", 2002],
  ["The Medallion", 2003], ["Around the World in 80 Days", 2004], ["New Police Story", 2004], ["Rob-B-Hood", 2006],
  ["The Forbidden Kingdom", 2008], ["Once Upon a Time in China", 1991], ["Fong Sai-yuk", 1993], ["Tai Chi Master", 1993],
  ["The Bodyguard from Beijing", 1994], ["My Father Is a Hero", 1995], ["Black Mask", 1996], ["Lethal Weapon 4", 1998],
  ["Romeo Must Die", 2000], ["Kiss of the Dragon", 2001], ["The One", 2001], ["Hero", 2002],
  ["Unleashed", 2005], ["Fearless", 2006], ["War", 2007], ["Ip Man", 2008],
  ["Flash Point", 2007], ["SPL: Kill Zone", 2005], ["Legend of the Fist: The Return of Chen Zhen", 2010], ["Crouching Tiger, Hidden Dragon", 2000],
  ["House of Flying Daggers", 2004], ["Ong-Bak: The Thai Warrior", 2003], ["Tom-Yum-Goong", 2005], ["Chocolate", 2008],
  ["Merantau", 2009], ["The Raid", 2011], ["American Ninja", 1985], ["American Ninja 2: The Confrontation", 1987],
  ["American Ninja 3: Blood Hunt", 1989], ["American Ninja 4: The Annihilation", 1990], ["Pray for Death", 1985], ["Revenge of the Ninja", 1983],
  ["Ninja III: The Domination", 1984], ["Gymkata", 1985], ["No Retreat, No Surrender", 1986], ["The Best of the Best", 1989],
  ["Kickboxer 2: The Road Back", 1991], ["Kickboxer 3: The Art of War", 1992], ["Cyborg", 1989], ["Death Warrant", 1990],
  ["Nowhere to Run", 1993], ["A.W.O.L.", 1990], ["A Nightmare on Elm Street 2: Freddy's Revenge", 1985], ["A Nightmare on Elm Street 3: Dream Warriors", 1987],
  ["A Nightmare on Elm Street 4: The Dream Master", 1988], ["A Nightmare on Elm Street 5: The Dream Child", 1989], ["Freddy's Dead: The Final Nightmare", 1991], ["Wes Craven's New Nightmare", 1994],
  ["Friday the 13th", 1980], ["Friday the 13th Part 2", 1981], ["Friday the 13th Part III", 1982], ["Friday the 13th: The Final Chapter", 1984],
  ["Friday the 13th: A New Beginning", 1985], ["Jason Lives: Friday the 13th Part VI", 1986], ["Friday the 13th Part VII: The New Blood", 1988], ["Friday the 13th Part VIII: Jason Takes Manhattan", 1989],
  ["Halloween", 1978], ["Halloween II", 1981], ["Halloween 4: The Return of Michael Myers", 1988], ["Halloween 5: The Revenge of Michael Myers", 1989],
  ["Child's Play", 1988], ["Child's Play 2", 1990], ["Child's Play 3", 1991], ["Bride of Chucky", 1998],
  ["Hellraiser", 1987], ["Hellbound: Hellraiser II", 1988], ["Hellraiser III: Hell on Earth", 1992], ["Poltergeist", 1982],
  ["Poltergeist II: The Other Side", 1986], ["Poltergeist III", 1988], ["The Exorcist", 1973], ["The Omen", 1976],
  ["Damien: Omen II", 1978], ["The Final Conflict", 1981], ["The Amityville Horror", 1979], ["Carrie", 1976],
  ["The Shining", 1980], ["Cujo", 1983], ["Pet Sematary", 1989], ["The Dead Zone", 1983],
  ["Creepshow", 1982], ["Creepshow 2", 1987], ["Tales from the Darkside: The Movie", 1990], ["Cat's Eye", 1985],
  ["Maximum Overdrive", 1986], ["Graveyard Shift", 1990], ["Sometimes They Come Back", 1991], ["It", 1990],
  ["The Langoliers", 1995], ["Misery", 1990], ["Needful Things", 1993], ["Thinner", 1996],
  ["Sleepwalkers", 1992], ["The Night Flier", 1997], ["Trucks", 1997], ["Tremors 2: Aftershocks", 1996],
  ["Tremors 3: Back to Perfection", 2001], ["Anaconda", 1997], ["Lake Placid", 1999], ["Deep Blue Sea", 1999],
  ["Jaws", 1975], ["Jaws 2", 1978], ["Jaws 3-D", 1983], ["Piranha", 1978],
  ["Orca", 1977], ["Grizzly", 1976], ["Day of the Animals", 1977], ["Prophecy", 1979],
  ["The Food of the Gods", 1976], ["Empire of the Ants", 1977], ["Kingdom of the Spiders", 1977], ["Frogs", 1972],
  ["Squirm", 1976], ["Slugs", 1988], ["The Nest", 1988], ["Deadly Eyes", 1982],
  ["Willard", 1971], ["Ben", 1972], ["Stanley", 1972], ["Sssssss", 1973],
  ["Venom", 1981], ["The Howling", 1981], ["An American Werewolf in Paris", 1997], ["The Company of Wolves", 1984],
  ["Fright Night", 1985], ["Fright Night Part 2", 1988], ["The Lost Boys", 1987], ["Near Dark", 1987],
  ["Vamp", 1986], ["Once Bitten", 1985], ["Bram Stoker's Dracula", 1992], ["Interview with the Vampire", 1994],
  ["Blade", 1998], ["Blade II", 2002], ["Underworld", 2003], ["Van Helsing", 2004],
  ["The League of Extraordinary Gentlemen", 2003], ["The Mummy", 1999], ["The Mummy Returns", 2001], ["The Scorpion King", 2002],
  ["The Evil Dead", 1981], ["Evil Dead II", 1987], ["Army of Darkness", 1992], ["Return of the Living Dead Part II", 1988],
  ["Return of the Living Dead III", 1993], ["Re-Animator", 1985], ["Bride of Re-Animator", 1989], ["From Beyond", 1986],
  ["Society", 1989], ["Basket Case", 1982], ["Brain Damage", 1988], ["Street Trash", 1987],
  ["The Toxic Avenger", 1984], ["Class of Nuke 'Em High", 1986], ["Killer Klowns from Outer Space", 1988], ["House", 1985],
  ["House II: The Second Story", 1987], ["The People Under the Stairs", 1991], ["Candyman", 1992], ["Leprechaun", 1993],
  ["Wishmaster", 1997], ["Puppet Master", 1989], ["Dolls", 1987], ["Demonic Toys", 1992],
  ["Trilogy of Terror", 1975], ["Night of the Demons", 1988], ["Pumpkinhead", 1988], ["Rawhead Rex", 1986],
  ["The Manitou", 1978], ["Evilspeak", 1981], ["Hell Night", 1981], ["Prom Night", 1980],
  ["Terror Train", 1980], ["My Bloody Valentine", 1981], ["Happy Birthday to Me", 1981], ["April Fool's Day", 1986],
  ["Slaughter High", 1986], ["Graduation Day", 1981], ["Final Exam", 1981], ["Madman", 1981],
  ["Just Before Dawn", 1981], ["The Burning", 1981], ["The Prowler", 1981], ["Intruder", 1989],
  ["Maniac Cop", 1988], ["Maniac Cop 2", 1990], ["Shocker", 1989], ["The Serpent and the Rainbow", 1988],
  ["Scream", 1996], ["Scream 2", 1997], ["Scream 3", 2000], ["I Know What You Did Last Summer", 1997],
  ["Urban Legend", 1998], ["The Faculty", 1998], ["Disturbing Behavior", 1998], ["Idle Hands", 1999],
  ["Final Destination", 2000], ["Darkness Falls", 2003], ["Jeepers Creepers", 2001], ["Wrong Turn", 2003],
  ["House of Wax", 2005], ["The Hills Have Eyes", 2006], ["The Texas Chain Saw Massacre", 1974], ["The Texas Chainsaw Massacre", 2003],
  ["Dawn of the Dead", 1978], ["Day of the Dead", 1985], ["Land of the Dead", 2005], ["28 Days Later", 2002],
  ["Resident Evil", 2002], ["Silent Hill", 2006], ["Doom", 2005], ["House of the Dead", 2003],
  ["Alone in the Dark", 2005], ["BloodRayne", 2005], ["Enemy Mine", 1985], ["My Science Project", 1985],
  ["Independence Day", 1996], ["The Fifth Element", 1997], ["Stargate", 1994], ["Tank Girl", 1995],
  ["Barb Wire", 1996], ["Johnny Mnemonic", 1995], ["Virtuosity", 1995], ["Strange Days", 1995],
  ["The Lawnmower Man", 1992], ["Freejack", 1992], ["Fortress", 1992], ["No Escape", 1994],
  ["Escape from New York", 1981], ["Escape from L.A.", 1996], ["They Live", 1988], ["Big Trouble in Little China", 1986],
  ["The Adventures of Buckaroo Banzai Across the 8th Dimension", 1984], ["Ice Pirates", 1984], ["Spacehunter: Adventures in the Forbidden Zone", 1983], ["Metalstorm: The Destruction of Jared-Syn", 1983],
  ["Yor, the Hunter from the Future", 1983], ["Conan the Barbarian", 1982], ["Conan the Destroyer", 1984], ["Red Sonja", 1985],
  ["The Beastmaster", 1982], ["Krull", 1983], ["Ladyhawke", 1985], ["Dragonslayer", 1981],
  ["Excalibur", 1981], ["The Sword and the Sorcerer", 1982], ["Deathstalker", 1983], ["Ator, the Fighting Eagle", 1982],
  ["Hawk the Slayer", 1980], ["Clash of the Titans", 1981], ["Jason and the Argonauts", 1963], ["The Golden Voyage of Sinbad", 1973],
  ["The 7th Voyage of Sinbad", 1958], ["The Thief of Bagdad", 1940], ["Prince of Persia: The Sands of Time", 2010], ["Hellboy", 2004],
  ["Hellboy II: The Golden Army", 2008], ["Spawn", 1997], ["The Crow", 1994], ["Darkman", 1990],
  ["Darkman II: The Return of Durant", 1995], ["The Phantom", 1996], ["The Shadow", 1994], ["The Rocketeer", 1991],
  ["Dick Tracy", 1990], ["Batman", 1989], ["Batman Returns", 1992], ["Batman Forever", 1995],
  ["Batman & Robin", 1997], ["Superman", 1978], ["Superman II", 1980], ["Superman III", 1983],
  ["Superman IV: The Quest for Peace", 1987], ["Supergirl", 1984], ["Flash Gordon", 1980], ["Masters of the Universe", 1987],
  ["Captain America", 1990], ["The Punisher", 1989], ["Daredevil", 2003], ["Hulk", 2003],
  ["X-Men", 2000], ["Spider-Man", 2002], ["Fantastic Four", 2005], ["Ghost Rider", 2007],
  ["Constantine", 2005], ["Tomb Raider", 2001], ["Lara Croft Tomb Raider: The Cradle of Life", 2003], ["Mortal Kombat", 1995],
  ["Mortal Kombat Annihilation", 1997], ["Street Fighter", 1994], ["Double Dragon", 1994], ["Super Mario Bros.", 1993],
  ["Wing Commander", 1999], ["Lost in Space", 1998], ["Soldier", 1998], ["Event Horizon", 1997],
  ["Sphere", 1998], ["Deep Rising", 1998], ["Virus", 1999], ["Ghost Ship", 2002],
  ["The Thirteenth Floor", 1999], ["Dark City", 1998], ["The Matrix", 1999], ["The Matrix Reloaded", 2003],
  ["The Matrix Revolutions", 2003], ["Equilibrium", 2002], ["Minority Report", 2002], ["Paycheck", 2003],
  ["I, Robot", 2004], ["Æon Flux", 2005], ["Ultraviolet", 2006], ["Serenity", 2005],
  ["Pitch Black", 2000], ["The Chronicles of Riddick", 2004], ["Alien", 1979], ["Aliens", 1986],
  ["Alien³", 1992], ["Alien Resurrection", 1997], ["Alien vs. Predator", 2004], ["RoboCop 2", 1990],
  ["RoboCop 3", 1993], ["Die Hard 2", 1990], ["Die Hard: With a Vengeance", 1995], ["Lethal Weapon 2", 1989],
  ["Lethal Weapon 3", 1992], ["Beverly Hills Cop", 1984], ["Beverly Hills Cop II", 1987], ["Beverly Hills Cop III", 1994],
  ["48 Hrs.", 1982], ["Another 48 Hrs.", 1990], ["Action Jackson", 1988], ["The Presidio", 1988],
  ["Wanted: Dead or Alive", 1986], ["The Hitcher", 1986], ["Runaway Train", 1985], ["Year of the Dragon", 1985],
  ["Extreme Prejudice", 1987], ["Red Scorpion", 1988], ["Heat", 1995], ["Speed", 1994],
  ["Road House", 1989], ["Lock Up", 1989], ["Face/Off", 1997], ["Con Air", 1997],
  ["The Rock", 1996], ["Broken Arrow", 1996], ["Executive Decision", 1996], ["The Long Kiss Goodnight", 1996],
  ["Bad Boys", 1995], ["Desperado", 1995], ["GoldenEye", 1995], ["Tomorrow Never Dies", 1997],
  ["The World Is Not Enough", 1999], ["Die Another Day", 2002], ["Pulp Fiction", 1994], ["Reservoir Dogs", 1992],
  ["True Romance", 1993], ["Natural Born Killers", 1994], ["From Dusk Till Dawn", 1996], ["El Mariachi", 1992],
  ["Once Upon a Time in Mexico", 2003], ["Kill Bill: Vol. 1", 2003], ["Kill Bill: Vol. 2", 2004], ["Sin City", 2005],
  ["Machete", 2010], ["Planet Terror", 2007], ["Death Proof", 2007], ["Jackie Brown", 1997],
  ["The Boondock Saints", 1999], ["Lock, Stock and Two Smoking Barrels", 1998], ["Snatch", 2000], ["Layer Cake", 2004],
  ["RocknRolla", 2008], ["Léon: The Professional", 1994], ["Nikita", 1990], ["The Crimson Rivers", 2000],
  ["Brotherhood of the Wolf", 2001], ["Taxi", 1998], ["District B13", 2004], ["Wasabi", 2001],
  ["The Transporter", 2002], ["Transporter 2", 2005], ["Transporter 3", 2008], ["Taken", 2008],
  ["From Paris with Love", 2010], ["Colombiana", 2011], ["Hanna", 2011], ["Salt", 2010],
  ["Wanted", 2008], ["Shooter", 2007], ["Sniper", 1993], ["Clear and Present Danger", 1994],
  ["Patriot Games", 1992], ["The Hunt for Red October", 1990], ["The Sum of All Fears", 2002], ["The Bourne Identity", 2002],
  ["The Bourne Supremacy", 2004], ["The Bourne Ultimatum", 2007], ["Mission: Impossible", 1996], ["Mission: Impossible II", 2000],
  ["Mission: Impossible III", 2006], ["xXx", 2002], ["The Fast and the Furious", 2001], ["2 Fast 2 Furious", 2003],
  ["The Fast and the Furious: Tokyo Drift", 2006], ["Gone in Sixty Seconds", 2000], ["The Italian Job", 2003], ["Ocean's Eleven", 2001],
  ["Ocean's Twelve", 2004], ["Swordfish", 2001], ["Enemy of the State", 1998], ["Mercury Rising", 1998],
  ["The Negotiator", 1998], ["U.S. Marshals", 1998], ["The Fugitive", 1993], ["Air Force One", 1997],
  ["Passenger 57", 1992], ["Drop Zone", 1994], ["Terminal Velocity", 1994], ["Money Train", 1995],
  ["Conspiracy Theory", 1997], ["Speed 2: Cruise Control", 1997], ["Turbulence", 1997], ["Dante's Peak", 1997],
  ["Volcano", 1997], ["Twister", 1996], ["Armageddon", 1998], ["Deep Impact", 1998],
  ["Godzilla", 1998], ["Jurassic Park", 1993], ["The Lost World: Jurassic Park", 1997], ["Jurassic Park III", 2001],
  ["King Kong", 2005], ["War of the Worlds", 2005], ["Signs", 2002], ["The Village", 2004],
  ["The Sixth Sense", 1999], ["Unbreakable", 2000], ["Stir of Echoes", 1999], ["What Lies Beneath", 2000],
  ["Gothika", 2003], ["Identity", 2003], ["Se7en", 1995], ["The Silence of the Lambs", 1991],
  ["Hannibal", 2001], ["Red Dragon", 2002], ["The Bone Collector", 1999], ["Kiss the Girls", 1997],
  ["Along Came a Spider", 2001], ["Copycat", 1995], ["Mimic", 1997], ["The Relic", 1997],
  ["Species", 1995], ["Species II", 1998], ["Joe's Apartment", 1996], ["Ernest Scared Stupid", 1991],
  ["Ernest Goes to Camp", 1987], ["Ernest Saves Christmas", 1988], ["Ernest Goes to Jail", 1990], ["Ernest Rides Again", 1993],
  ["Slam Dunk Ernest", 1995], ["Police Academy 2: Their First Assignment", 1985], ["Police Academy 3: Back in Training", 1986], ["Police Academy 4: Citizens on Patrol", 1987],
  ["The Naked Gun 2½: The Smell of Fear", 1991], ["Naked Gun 33⅓: The Final Insult", 1994], ["Airplane II: The Sequel", 1982], ["Hot Shots! Part Deux", 1993],
  ["Loaded Weapon 1", 1993], ["Wrongfully Accused", 1998], ["Spy Hard", 1996], ["History of the World: Part I", 1981],
  ["Blazing Saddles", 1974], ["Young Frankenstein", 1974], ["The Producers", 1967], ["Silent Movie", 1976],
  ["High Anxiety", 1977], ["Life Stinks", 1991], ["Dracula: Dead and Loving It", 1995], ["The Cannonball Run", 1981],
  ["Cannonball Run II", 1984], ["Smokey and the Bandit", 1977], ["Death Race 2000", 1975], ["Used Cars", 1980],
  ["Stripes", 1981], ["Caddyshack", 1980], ["Animal House", 1978], ["Meatballs", 1979],
  ["Porky's", 1981], ["Revenge of the Nerds", 1984], ["Bachelor Party", 1984], ["Moving Violations", 1985],
  ["Fletch", 1985], ["Spies Like Us", 1985], ["Three Amigos!", 1986], ["Summer Rental", 1985],
  ["Who's Harry Crumb?", 1989], ["Armed and Dangerous", 1986], ["Short Time", 1990], ["Opportunity Knocks", 1990],
  ["Career Opportunities", 1991], ["Dutch", 1991], ["Curly Sue", 1991], ["Wayne's World", 1992],
  ["Wayne's World 2", 1993], ["Tommy Boy", 1995], ["Black Sheep", 1996], ["Ace Ventura: When Nature Calls", 1995],
  ["The Cable Guy", 1996], ["Man on the Moon", 1999], ["Yes Man", 2008], ["Fun with Dick and Jane", 2005],
  ["Step Brothers", 2008], ["Talladega Nights: The Ballad of Ricky Bobby", 2006], ["Anchorman: The Legend of Ron Burgundy", 2004], ["Old School", 2003],
  ["Road Trip", 2000], ["EuroTrip", 2004], ["American Pie", 1999], ["American Pie 2", 2001],
  ["American Wedding", 2003], ["Van Wilder", 2002], ["Harold & Kumar Go to White Castle", 2004], ["Superbad", 2007],
  ["Pineapple Express", 2008], ["Tropic Thunder", 2008], ["Zoolander", 2001], ["Starsky & Hutch", 2004],
  ["The Dukes of Hazzard", 2005], ["Blades of Glory", 2007], ["Semi-Pro", 2008], ["Walk Hard: The Dewey Cox Story", 2007],
  ["Get Smart", 2008], ["The Pink Panther", 2006], ["Johnny English", 2003], ["Bean", 1997],
  ["Mr. Bean's Holiday", 2007], ["Austin Powers: International Man of Mystery", 1997], ["Austin Powers: The Spy Who Shagged Me", 1999], ["Austin Powers in Goldmember", 2002],
  ["Undercover Brother", 2002], ["White Chicks", 2004], ["Little Man", 2006], ["Norbit", 2007],
  ["Big Momma's House", 2000], ["The Nutty Professor", 1996], ["Nutty Professor II: The Klumps", 2000], ["Dr. Dolittle", 1998],
  ["Code Name: The Cleaner", 2007], ["The Spy Next Door", 2010], ["Tooth Fairy", 2010], ["The Pacifier", 2005],
  ["The Game Plan", 2007]
];

// Desenhos da TV Globinho (Globo, 2000-2015) e do Bom Dia e Companhia
// (SBT, 1993-2022), curadoria manual por título e ano, maior acervo
// possível sem duplicar dentro da fileira nem entre as duas: desenho
// compartilhado fica na emissora onde virou ícone (Dragon Ball/Digimon/
// Yu-Gi-Oh na Globinho; Naruto/One Piece/Ben 10/X-Men Evolution/Liga da
// Justiça no Bom Dia). Ícones primeiro, depois blocos por origem/era.
// Selo de idade e DUB no pôster como nas outras fileiras (passavam
// dublados na TV aberta).
const TV_GLOBINHO = [
  ["Dragon Ball Z", 1989], ["Digimon Adventure", 1999], ["Yu-Gi-Oh!", 2000], ["Totally Spies!", 2001],
  ["SpongeBob SquarePants", 1999], ["Pokémon", 1997], ["Beyblade", 2001], ["Jackie Chan Adventures", 2000],
  ["Kim Possible", 2002], ["The Fairly OddParents", 2001], ["Danny Phantom", 2004], ["The Adventures of Jimmy Neutron, Boy Genius", 2002],
  ["Dungeons & Dragons", 1983], ["X-Men", 1992], ["Spider-Man", 1994], ["Sakura Card Captors", 1998],
  ["Hamtaro", 2000], ["Bakugan Battle Brawlers", 2007], ["Dragon Ball", 1986], ["Dragon Ball GT", 1996],
  ["Digimon Adventure 02", 2000], ["Digimon Tamers", 2001], ["Digimon Frontier", 2002], ["Digimon Data Squad", 2006],
  ["Yu-Gi-Oh! GX", 2004], ["Zatch Bell!", 2003], ["Shaman King", 2001], ["Medabots", 1999],
  ["MegaMan NT Warrior", 2002], ["InuYasha", 2000], ["Rurouni Kenshin", 1996], ["Astro Boy", 2003],
  ["Doraemon", 1979], ["Sonic X", 2003], ["Kirby: Right Back at Ya!", 2001], ["Viewtiful Joe", 2004],
  ["F-Zero: GP Legend", 2003], ["Beyblade V-Force", 2002], ["Beyblade G-Revolution", 2003], ["Battle B-Daman", 2004],
  ["Idaten Jump", 2005], ["Scan2Go", 2010], ["Monsuno", 2012], ["Redakai: Conquer the Kairu", 2011],
  ["Hot Wheels Battle Force 5", 2009], ["Max Steel", 2000], ["Action Man", 2000], ["Mummies Alive!", 1997],
  ["The Mummy", 2001], ["Ultimate Book of Spells", 2001], ["Galidor: Defenders of the Outer Dimension", 2002], ["Martin Mystery", 2003],
  ["Team Galaxy", 2006], ["The Amazing Spiez!", 2009], ["W.I.T.C.H.", 2004], ["Winx Club", 2004],
  ["A.T.O.M. – Alpha Teens on Machines", 2005], ["Monster Buster Club", 2008], ["RollBots", 2009], ["Huntik: Secrets & Seekers", 2009],
  ["Chaotic", 2006], ["Dinosaur King", 2007], ["Mix Master", 2005], ["Tai Chi Chasers", 2007],
  ["Avatar: The Last Airbender", 2005], ["The Legend of Korra", 2012], ["American Dragon: Jake Long", 2005], ["Lilo & Stitch: The Series", 2003],
  ["The Proud Family", 2001], ["Recess", 1997], ["Pepper Ann", 1997], ["Teacher's Pet", 2000],
  ["Fillmore!", 2002], ["The Weekenders", 2000], ["Lloyd in Space", 2001], ["House of Mouse", 2001],
  ["Mickey Mouse Works", 1999], ["The New Adventures of Winnie the Pooh", 1988], ["DuckTales", 1987], ["Chip 'n' Dale: Rescue Rangers", 1989],
  ["TaleSpin", 1990], ["Darkwing Duck", 1991], ["Goof Troop", 1992], ["Bonkers", 1993],
  ["Aladdin", 1994], ["Timon & Pumbaa", 1995], ["101 Dalmatians: The Series", 1997], ["Hercules", 1998],
  ["Buzz Lightyear of Star Command", 2000], ["The Legend of Tarzan", 2001], ["Dave the Barbarian", 2004], ["Brandy & Mr. Whiskers", 2004],
  ["The Buzz on Maggie", 2005], ["The Emperor's New School", 2006], ["The Replacements", 2006], ["Phineas and Ferb", 2007],
  ["Kick Buttowski: Suburban Daredevil", 2010], ["Fish Hooks", 2010], ["Gravity Falls", 2012], ["The Adventures of Jimmy Neutron", 2002],
  ["Rabbids Invasion", 2013], ["Sanjay and Craig", 2013], ["Breadwinners", 2014], ["Harvey Beaks", 2015],
  ["The Simpsons", 1989], ["Futurama", 1999], ["King of the Hill", 1997], ["Bob's Burgers", 2011],
  ["The Cleveland Show", 2009], ["Spider-Man: The New Animated Series", 2003], ["Street Sharks", 1994], ["SWAT Kats: The Radical Squadron", 1993],
  ["The Adventures of Sam & Max: Freelance Police", 1997], ["Men in Black: The Series", 1997], ["Godzilla: The Series", 1998], ["Roswell Conspiracies: Aliens, Myths and Legends", 1999],
  ["Big Guy and Rusty the Boy Robot", 1999], ["Roughnecks: Starship Troopers Chronicles", 1999], ["Sítio do Picapau Amarelo", 2012], ["O Show da Luna!", 2014],
  ["Mundo Bita", 2011], ["Galinha Pintadinha", 2006], ["Little Lulu", 1995], ["The New Adventures of Madeline", 1995],
  ["Madeline", 1993], ["Babar", 1989], ["The Adventures of Tintin", 1991], ["Where on Earth Is Carmen Sandiego?", 1994],
  ["The Magic School Bus", 1994], ["Arthur", 1996], ["Cyberchase", 2002], ["Fetch! with Ruff Ruffman", 2006],
  ["WordGirl", 2007], ["Martha Speaks", 2008], ["The Cat in the Hat Knows a Lot About That!", 2010], ["Wild Kratts", 2011],
  ["Peg + Cat", 2013], ["Dora the Explorer", 2000], ["Blue's Clues", 1996], ["Little Bill", 1999],
  ["Oswald", 2001], ["Max & Ruby", 2002], ["The Backyardigans", 2004], ["Wonder Pets!", 2006],
  ["Ni Hao, Kai-Lan", 2007], ["Team Umizoomi", 2010], ["Bubble Guppies", 2011], ["PAW Patrol", 2013],
  ["Blaze and the Monster Machines", 2014], ["Shimmer and Shine", 2015], ["Peppa Pig", 2004], ["Pocoyo", 2005],
  ["Mickey Mouse Clubhouse", 2006], ["Jake and the Never Land Pirates", 2011], ["Sofia the First", 2013], ["Doc McStuffins", 2012],
  ["Sheriff Callie's Wild West", 2014], ["Miles from Tomorrowland", 2015], ["The Lion Guard", 2016], ["Elena of Avalor", 2016],
  ["Vampirina", 2017], ["Puppy Dog Pals", 2017]
];

const BOM_DIA_E_COMPANHIA = [
  ["Naruto", 2002], ["One Piece", 1999], ["Ben 10", 2005], ["X-Men: Evolution", 2000],
  ["Justice League", 2001], ["Tom and Jerry", 1940], ["Scooby-Doo, Where Are You!", 1969], ["The Flintstones", 1960],
  ["Woody Woodpecker", 1957], ["Popeye the Sailor", 1960], ["ThunderCats", 1985], ["The Powerpuff Girls", 1998],
  ["Kung Fu Panda: Legends of Awesomeness", 2011], ["Static Shock", 2000], ["Teen Titans", 2003], ["The New Woody Woodpecker Show", 1999],
  ["Looney Tunes", 1930], ["Merrie Melodies", 1931], ["Tiny Toon Adventures", 1990], ["Animaniacs", 1993],
  ["Pinky and the Brain", 1995], ["Freakazoid!", 1995], ["Taz-Mania", 1991], ["The Sylvester & Tweety Mysteries", 1995],
  ["Baby Looney Tunes", 2002], ["Duck Dodgers", 2003], ["Loonatics Unleashed", 2005], ["The Looney Tunes Show", 2011],
  ["Tom and Jerry Kids", 1990], ["Droopy, Master Detective", 1993], ["The Tom and Jerry Show", 2014], ["A Pup Named Scooby-Doo", 1988],
  ["What's New, Scooby-Doo?", 2002], ["Shaggy & Scooby-Doo Get a Clue!", 2006], ["Scooby-Doo! Mystery Incorporated", 2010], ["Be Cool, Scooby-Doo!", 2015],
  ["The New Scooby-Doo Movies", 1972], ["The Scooby-Doo Show", 1976], ["Scooby-Doo and Scrappy-Doo", 1979], ["The 13 Ghosts of Scooby-Doo", 1985],
  ["Wacky Races", 1968], ["The Perils of Penelope Pitstop", 1969], ["Dastardly and Muttley in Their Flying Machines", 1969], ["Jabberjaw", 1976],
  ["Captain Caveman and the Teen Angels", 1977], ["Dynomutt, Dog Wonder", 1976], ["Hong Kong Phooey", 1974], ["Inch High, Private Eye", 1973],
  ["Speed Buggy", 1973], ["Josie and the Pussycats", 1970], ["The Funky Phantom", 1971], ["The Amazing Chan and the Chan Clan", 1972],
  ["Goober and the Ghost Chasers", 1973], ["Clue Club", 1976], ["The Blue Falcon and Dynomutt", 1976], ["Laff-A-Lympics", 1977],
  ["Yogi's Gang", 1973], ["Yogi's Space Race", 1978], ["The Yogi Bear Show", 1961], ["The Huckleberry Hound Show", 1958],
  ["The Quick Draw McGraw Show", 1959], ["Top Cat", 1961], ["The Jetsons", 1962], ["Jonny Quest", 1964],
  ["Space Ghost", 1966], ["Birdman and the Galaxy Trio", 1967], ["The Herculoids", 1967], ["Shazzan", 1967],
  ["Moby Dick and the Mighty Mightor", 1967], ["The Impossibles", 1966], ["Frankenstein Jr. and The Impossibles", 1966], ["Super Friends", 1973],
  ["Challenge of the Super Friends", 1978], ["The World's Greatest Super Friends", 1979], ["Super Friends: The Legendary Super Powers Show", 1984], ["The Super Powers Team: Galactic Guardians", 1985],
  ["The Plastic Man Comedy/Adventure Show", 1979], ["The New Adventures of Batman", 1977], ["The New Adventures of Superman", 1966], ["The Adventures of Superboy", 1966],
  ["Aquaman", 1967], ["The Batman/Superman Hour", 1968], ["Tarzan, Lord of the Jungle", 1976], ["Flash Gordon", 1979],
  ["The Lone Ranger", 1980], ["The Zorro", 1981], ["Blackstar", 1981], ["Thundarr the Barbarian", 1980],
  ["Space Stars", 1981], ["The Gary Coleman Show", 1982], ["The Dukes", 1983], ["The Biskitts", 1983],
  ["The Monchhichis", 1983], ["The Shirt Tales", 1982], ["Pac-Man", 1982], ["Saturday Supercade", 1983],
  ["Pole Position", 1984], ["Turbo Teen", 1984], ["The Get Along Gang", 1984], ["Kidd Video", 1984],
  ["Hulk Hogan's Rock 'n' Wrestling", 1985], ["Paw Paws", 1985], ["The Glo Friends", 1986], ["MoonDreamers", 1986],
  ["Potato Head Kids", 1986], ["The Flintstone Kids", 1986], ["Foofur", 1986], ["Pound Puppies", 1986],
  ["The New Adventures of Jonny Quest", 1986], ["Sky Commanders", 1987], ["Spiral Zone", 1987], ["BraveStarr", 1987],
  ["Denver, the Last Dinosaur", 1988], ["The Completely Mental Misadventures of Ed Grimley", 1988], ["Fantastic Max", 1988], ["Dink, the Little Dinosaur", 1989],
  ["The Karate Kid", 1989], ["Camp Candy", 1989], ["Captain N: The Game Master", 1989], ["The Super Mario Bros. Super Show!", 1989],
  ["The Legend of Zelda", 1989], ["The Adventures of Super Mario Bros. 3", 1990], ["Super Mario World", 1991], ["Adventures of Sonic the Hedgehog", 1993],
  ["Sonic the Hedgehog", 1993], ["Sonic Underground", 1999], ["Donkey Kong Country", 1997], ["Mega Man", 1994],
  ["Earthworm Jim", 1995], ["The Mask: Animated Series", 1995], ["Ace Ventura: Pet Detective", 1995], ["Mortal Kombat: Defenders of the Realm", 1996],
  ["Street Fighter", 1995], ["Double Dragon", 1993], ["Battletoads", 1992], ["Biker Mice from Mars", 1993],
  ["Exosquad", 1993], ["Gargoyles", 1994], ["Mighty Max", 1993], ["Conan the Adventurer", 1992],
  ["Cadillacs and Dinosaurs", 1993], ["Wild C.A.T.s", 1994], ["The Tick", 1994], ["Teenage Mutant Ninja Turtles", 1987],
  ["Teenage Mutant Ninja Turtles", 2003], ["Transformers", 1984], ["Transformers: Generation 2", 1993], ["Beast Wars: Transformers", 1996],
  ["Beast Machines: Transformers", 1999], ["Transformers: Robots in Disguise", 2001], ["Transformers: Armada", 2002], ["Transformers: Energon", 2004],
  ["Transformers: Cybertron", 2005], ["Transformers: Animated", 2007], ["Transformers: Prime", 2010], ["G.I. Joe: A Real American Hero", 1985],
  ["G.I. Joe: Sigma 6", 2005], ["He-Man and the Masters of the Universe", 1983], ["The New Adventures of He-Man", 1990], ["He-Man and the Masters of the Universe", 2002],
  ["She-Ra: Princess of Power", 1985], ["ThunderCats", 2011], ["Voltron: Defender of the Universe", 1984], ["Voltron: The Third Dimension", 1998],
  ["Robotech", 1985], ["Captain Planet and the Planeteers", 1990], ["The Real Ghostbusters", 1986], ["Extreme Ghostbusters", 1997],
  ["M.A.S.K.", 1985], ["C.O.P.S.", 1988], ["Dino-Riders", 1988], ["The Adventures of the Galaxy Rangers", 1986],
  ["Saber Rider and the Star Sheriffs", 1987], ["Ulysses 31", 1981], ["The Mysterious Cities of Gold", 1982], ["Jayce and the Wheeled Warriors", 1985],
  ["Defenders of the Earth", 1986], ["Bionic Six", 1987], ["Galaxy High School", 1986], ["The New Archies", 1987],
  ["Archie's Weird Mysteries", 1999], ["Sabrina: The Animated Series", 1999], ["Sabrina's Secret Life", 2003], ["Josie and the Pussycats in Outer Space", 1972],
  ["The Archie Show", 1968], ["Archie's Funhouse", 1970], ["Everything's Archie", 1973], ["The U.S. of Archie", 1974],
  ["Fat Albert and the Cosby Kids", 1972], ["The New Fat Albert Show", 1979], ["Heathcliff", 1980], ["Heathcliff and the Catillac Cats", 1984],
  ["Inspector Gadget", 1983], ["The Littles", 1983], ["The Care Bears", 1985], ["The Care Bears Family", 1986],
  ["My Little Pony", 1986], ["My Little Pony Tales", 1992], ["Strawberry Shortcake", 1980], ["Rainbow Brite", 1984],
  ["Jem", 1985], ["The World of David the Gnome", 1985], ["The Adventures of the Gummi Bears", 1985], ["The Wuzzles", 1985],
  ["Fluppy Dogs", 1986], ["The Littl' Bits", 1980], ["The Smurfs", 1981], ["Snorks", 1984],
  ["Shirt Tales", 1982], ["Doug", 1991], ["Rugrats", 1991], ["The Ren & Stimpy Show", 1991],
  ["Rocko's Modern Life", 1993], ["Aaahh!!! Real Monsters", 1994], ["Hey Arnold!", 1996], ["KaBlam!", 1996],
  ["The Angry Beavers", 1997], ["CatDog", 1998], ["The Wild Thornberrys", 1998], ["Rocket Power", 1999],
  ["As Told by Ginger", 2000], ["Invader Zim", 2001], ["ChalkZone", 2002], ["My Life as a Teenage Robot", 2003],
  ["All Grown Up!", 2003], ["The X's", 2005], ["Catscratch", 2005], ["El Tigre: The Adventures of Manny Rivera", 2007],
  ["Back at the Barnyard", 2007], ["The Mighty B!", 2008], ["Fanboy & Chum Chum", 2009], ["T.U.F.F. Puppy", 2010],
  ["The Penguins of Madagascar", 2008], ["Monsters vs. Aliens", 2013], ["Dexter's Laboratory", 1996], ["Johnny Bravo", 1997],
  ["Cow and Chicken", 1997], ["I Am Weasel", 1997], ["Ed, Edd n Eddy", 1999], ["Courage the Cowardly Dog", 1999],
  ["Samurai Jack", 2001], ["The Grim Adventures of Billy & Mandy", 2001], ["Codename: Kids Next Door", 2002], ["Foster's Home for Imaginary Friends", 2004],
  ["Hi Hi Puffy AmiYumi", 2004], ["The Life and Times of Juniper Lee", 2005], ["My Gym Partner's a Monkey", 2005], ["Camp Lazlo", 2005],
  ["Class of 3000", 2006], ["Chowder", 2007], ["The Marvelous Misadventures of Flapjack", 2008], ["Adventure Time", 2010],
  ["Regular Show", 2010], ["The Amazing World of Gumball", 2011], ["Steven Universe", 2013], ["Clarence", 2014],
  ["We Bare Bears", 2015], ["Uncle Grandpa", 2013], ["Teen Titans Go!", 2013], ["Ben 10: Alien Force", 2008],
  ["Ben 10: Ultimate Alien", 2010], ["Ben 10: Omniverse", 2012], ["Generator Rex", 2010], ["Sym-Bionic Titan", 2010],
  ["Young Justice", 2010], ["Green Lantern: The Animated Series", 2011], ["Beware the Batman", 2013], ["Justice League Unlimited", 2004],
  ["Batman: The Animated Series", 1992], ["Superman: The Animated Series", 1996], ["Batman Beyond", 1999], ["The Zeta Project", 2001],
  ["Krypto the Superdog", 2005], ["Legion of Super Heroes", 2006], ["The Batman", 2004], ["Batman: The Brave and the Bold", 2008],
  ["The Incredible Hulk", 1996], ["Iron Man", 1994], ["Fantastic Four", 1994], ["Silver Surfer", 1998],
  ["Spider-Man Unlimited", 1999], ["Wolverine and the X-Men", 2008], ["The Spectacular Spider-Man", 2008], ["Ultimate Spider-Man", 2012],
  ["Iron Man: Armored Adventures", 2009], ["The Super Hero Squad Show", 2009], ["The Avengers: Earth's Mightiest Heroes", 2010], ["Hulk and the Agents of S.M.A.S.H.", 2013],
  ["Fantastic Four: World's Greatest Heroes", 2006], ["Naruto: Shippuden", 2007], ["Blue Dragon", 2007], ["El Chavo Animado", 2006],
  ["Turma da Mônica", 2009], ["Peixonauta", 2009], ["Meu Amigãozão", 2010], ["Escola pra Cachorro", 2009],
  ["Historietas Assombradas (para Crianças Malcriadas)", 2013], ["Irmão do Jorel", 2014]
];

const PINNED_TV_CATALOGS = {
  'classificacao-tv-globinho': TV_GLOBINHO,
  'classificacao-bom-dia-e-companhia': BOM_DIA_E_COMPANHIA
};

const PINNED_CATALOGS = {
  'classificacao-sessao-da-tarde-v2': SESSAO_DA_TARDE,
  'classificacao-sessao-da-tarde': SESSAO_DA_TARDE,
  'classificacao-cinema-em-casa-v4': CINEMA_EM_CASA,
  'classificacao-cinema-em-casa-v3': CINEMA_EM_CASA
};

const pinnedCache = new Map();

// Resolução progressiva das curadorias: antes a fileira inteira (100+
// buscas + 100+ detalhes) era montada pra servir a primeira página de 20
// e estourava 60s no Render free, nunca entrando no cache da Cloudflare.
// Agora resolve em blocos de 20 até encher a página pedida e guarda o
// progresso em memória; páginas seguintes continuam de onde parou.
const pinnedProgress = new Map();

async function resolvePinnedChunk(kind, entries, key, origin, fetchImpl, dubbedOverride, detailFilter) {
  const items = await Promise.all(entries.map(async ([title, year]) => {
    const params = kind === 'movie'
      ? { query: title, year: String(year), language: 'pt-BR' }
      : { query: title, first_air_date_year: String(year), language: 'pt-BR' };
    const data = await jsonFetch(tmdbUrl(`/search/${kind}`, key, params), fetchImpl).catch(() => null);
    const results = data?.results || [];
    const dateField = kind === 'movie' ? 'release_date' : 'first_air_date';
    return results.find(item => item.poster_path && (item[dateField] || '').startsWith(String(year)))
      || results.find(item => item.poster_path) || null;
  }));
  const seen = new Set();
  const unique = items.filter(item => item && !seen.has(item.id) && seen.add(item.id));
  return buildMetas(kind === 'movie' ? 'movie' : 'series', unique, key, origin, fetchImpl, '', dubbedOverride, detailFilter);
}

async function getPinnedPage(cacheKey, kind, list, skip, key, origin, fetchImpl, dubbedOverride, detailFilter, annotate) {
  let state = pinnedProgress.get(cacheKey);
  if (!state) { state = { metas: [], ids: new Set(), offset: 0 }; pinnedProgress.set(cacheKey, state); }
  const page = Math.floor((Number(skip) || 0) / PAGE_SIZE);
  const end = (page + 1) * PAGE_SIZE;
  while (state.offset < list.length && state.metas.length < end) {
    // Blocos em paralelo (página de 100 em série estourava o timeout da
    // TV); ordem da curadoria preservada ao juntar os resultados.
    const chunks = [];
    while (chunks.length < 6 && state.offset < list.length
      && state.metas.length + chunks.length * 20 < end) {
      const chunk = list.slice(state.offset, state.offset + 24);
      state.offset += chunk.length;
      chunks.push(chunk);
    }
    const resolved = await Promise.all(chunks.map(chunk =>
      resolvePinnedChunk(kind, chunk, key, origin, fetchImpl, dubbedOverride, detailFilter)));
    for (const metas of resolved) for (const meta of metas) {
      if (annotate) annotate(meta);
      if (state.ids.has(meta.id)) continue;
      state.ids.add(meta.id);
      state.metas.push(meta);
    }
  }
  return state.metas.slice(page * PAGE_SIZE, end);
}

async function getPinned(catalogId, skip, key, origin, fetchImpl = fetch) {
  return getPinnedPage(catalogId, 'movie', PINNED_CATALOGS[catalogId], skip, key, origin, fetchImpl, undefined);
}

async function getPinnedTv(catalogId, skip, key, origin, fetchImpl = fetch) {
  // DUB forçado: desenho de TV aberta passava dublado (igual novelas
  // estrangeiras dubladas); selo de idade vem do detalhe TMDB.
  return getPinnedPage(catalogId, 'tv', PINNED_TV_CATALOGS[catalogId], skip, key, origin, fetchImpl, true);
}

// Novelas estrangeiras dubladas famosas no Brasil, curadoria por título/ano.
const FOREIGN_SOAPS = [
    ['María la del Barrio', 1995],
    ['La Usurpadora', 1998],
    ['Marimar', 1994],
    ['María Mercedes', 1992],
    ['Rosalinda', 1999],
    ['Rubí', 2004],
    ['Teresa', 2010],
    ['Rebelde', 2004],
    ['Carrusel', 1989],
    ['Amigas y Rivales', 2001],
    ['Yo soy Betty, la fea', 1999],
    ['Café con aroma de mujer', 1994],
    ['Pasión de Gavilanes', 2003],
    ['La Madrastra', 2005],
    ['Alborada', 2005],
    ['Corazón Salvaje', 1993],
    ['Esmeralda', 1997],
    ['La Mentira', 1998],
    ['Catalina y Sebastián', 1999],
    ['Soñadoras', 1998],
    ['El Privilegio de Amar', 1998],
    ['Lazos de Amor', 1995],
    ['Tres Mujeres', 1999],
    ['Mujeres Engañadas', 1999],
    ['Abrázame Muy Fuerte', 2000],
    ['Carita de Ángel', 2000],
    ['Cómplices al Rescate', 2002],
    ['¡Vivan los Niños!', 2002],
    ['De Pocas, Pocas Pulgas', 2003],
    ['Alegrijes y Rebujos', 2003],
    ['Misión S.O.S.', 2004],
    ['Pablo y Andrea', 2005],
    ['Código Postal', 2006],
    ['Muchachitas como tú', 2007],
    ['Al Diablo con los Guapos', 2007],
    ['Fuego en la Sangre', 2008],
    ['Cuidado con el Ángel', 2008],
    ['En Nombre del Amor', 2008],
    ['Sortilegio', 2009],
    ['Corazón Salvaje', 2009],
    ['Soy tu Dueña', 2010],
    ['Triunfo del Amor', 2010],
    ['La Fuerza del Destino', 2011],
    ['Abismo de Pasión', 2012],
    ['Amores Verdaderos', 2012],
    ['Corazón Indomable', 2013],
    ['Lo Que la Vida Me Robó', 2013],
    ['Yo No Creo en los Hombres', 2014],
    ['La Gata', 2014],
    ['Que Te Perdone Dios', 2015],
    ['A que no me dejas', 2015],
    ['Corazón que Miente', 2016],
    ['Vino el Amor', 2016],
    ['El Bienamado', 2017],
    ['Mi Marido Tiene Familia', 2017],
    ['Papá a Toda Madre', 2017],
    ['Hijas de la Luna', 2018],
    ['Por Amar sin Ley', 2018],
    ['La Reina Soy Yo', 2019],
    ['Fatmagül\'ün Suçu Ne?', 2010],
    ['Sıla', 2006],
    ['Ezel', 2009],
    ['Binbir Gece', 2006],
    ['Aşk-ı Memnu', 2008],
    ['Kara Sevda', 2015],
    ['Hercai', 2019],
    ['Bir Zamanlar Çukurova', 2018],
    ['Anne', 2016],
    ['Kadın', 2017],
    ['Paramparça', 2014],
    ['Adını Feriha Koydum', 2011],
    ['Alev Alev', 2020],
    ['Yasak Elma', 2018],
    ['İstanbullu Gelin', 2017],
    ['Erkenci Kuş', 2018],
    ['Sen Çal Kapımı', 2020],
    ['Çukur', 2017],
    ['İçerde', 2016],
    ['Söz', 2017],
    ['Diriliş: Ertuğrul', 2014],
    ['Muhteşem Yüzyıl', 2011],
    ['Kurt Seyit ve Şura', 2014],
    ['Karadayı', 2012],
    ['Medcezir', 2013],
    ['Kuzey Güney', 2011],
    ['Öyle Bir Geçer Zaman ki', 2010],
    ['Yaprak Dökümü', 2006],
    ['Aşk ve Ceza', 2010],
    ['Gümüş', 2005],
    ['Ihlamurlar Altında', 2005],
    ['Dudaktan Kalbe', 2007],
    ['Menekşe ile Halil', 2007],
    ['Asi', 2007],
    ['Kavak Yelleri', 2007],
    ['Poyraz Karayel', 2015],
    ['Kiralık Aşk', 2015],
    ['No: 309', 2016],
    ['Hayat Şarkısı', 2016],
    ['Anne', 2016],
    ['Kalp Atışı', 2017],
    ['Siyah Beyaz Aşk', 2017],
    ['Ufak Tefek Cinayetler', 2017],
    ['Avlu', 2018],
    ['Bir Litre Gözyaşı', 2018],
    ['Halka', 2019],
    ['Zalim İstanbul', 2019],
    ['Mucize Doktor', 2019],
    ['Doğduğun Ev Kaderindir', 2019],
    ['Sadakatsiz', 2020],
    ['Masumlar Apartmanı', 2020],
    ['Kırmızı Oda', 2020],
    ['Camdaki Kız', 2021],
    ['Yargı', 2021],
    ['Teşkilat', 2021],
    ['Üç Kız Kardeş', 2022],
    ['Yalı Çapkını', 2022],
    ['Kızılcık Şerbeti', 2022],
    ['Aile', 2023],
    ['Crash Landing on You', 2019],
    ['It\'s Okay to Not Be Okay', 2020],
    ['Vincenzo', 2021],
    ['Hometown Cha-Cha-Cha', 2021],
    ['Business Proposal', 2022],
    ['True Beauty', 2020],
    ['Extraordinary Attorney Woo', 2022],
    ['Queen of Tears', 2024],
    ['King the Land', 2023],
    ['My Demon', 2023],
    ['Guardian: The Lonely and Great God', 2016],
    ['Descendants of the Sun', 2016],
    ['Hotel del Luna', 2019],
    ['Itaewon Class', 2020],
    ['Start-Up', 2020],
    ['Twenty-Five Twenty-One', 2022],
    ['Our Beloved Summer', 2021],
    ['Forecasting Love and Weather', 2022],
    ['Thirty-Nine', 2022],
    ['Twenty Five Twenty One', 2022],
    ['Alchemy of Souls', 2022],
    ['The Glory', 2022],
    ['Doctor Cha', 2023],
    ['Crash Course in Romance', 2023],
    ['See You in My 19th Life', 2023],
    ['Destined with You', 2023],
    ['A Time Called You', 2023],
    ['Doona!', 2023],
    ['Welcome to Samdal-ri', 2023],
    ['My Man Is Cupid', 2023],
    ['Marry My Husband', 2024],
    ['Lovely Runner', 2024],
    ['Hierarchy', 2024],
    ['Miss Night and Day', 2024],
    ['Love Next Door', 2024],
    ['No Gain No Love', 2024],
    ['What Comes After Love', 2024],
    ['When the Phone Rings', 2024],
    ['Squid Game', 2021],
    ['All of Us Are Dead', 2022],
    ['My Name', 2021],
    ['Hellbound', 2021],
    ['Sweet Home', 2020],
    ['The Silent Sea', 2021],
    ['Juvenile Justice', 2022],
    ['Money Heist: Korea', 2022],
    ['Narco-Saints', 2022],
    ['The Frog', 2024],
    ['Gyeongseong Creature', 2023],
    ['A Killer Paradox', 2024],
    ['Boys Over Flowers', 2009],
    ['The Heirs', 2013],
    ['My Love from the Star', 2013],
    ['Pinocchio', 2014],
    ['Healer', 2014],
    ['Kill Me, Heal Me', 2015],
    ['She Was Pretty', 2015],
    ['Reply 1988', 2015],
    ['Signal', 2016],
    ['W: Two Worlds Apart', 2016],
    ['Moon Lovers: Scarlet Heart Ryeo', 2016],
    ['Weightlifting Fairy Kim Bok-joo', 2016],
    ['Strong Woman Do Bong-soon', 2017],
    ['Fight for My Way', 2017],
    ['While You Were Sleeping', 2017],
    ['Prison Playbook', 2017],
    ['My Mister', 2018],
    ['What\'s Wrong with Secretary Kim', 2018],
    ['Mr. Sunshine', 2018],
    ['Memories of the Alhambra', 2018],
    ['Sky Castle', 2018],
    ['The Crowned Clown', 2019],
    ['Her Private Life', 2019],
    ['Romance Is a Bonus Book', 2019],
    ['When the Camellia Blooms', 2019],
    ['Extraordinary You', 2019],
    ['Tale of the Nine Tailed', 2020],
    ['Record of Youth', 2020],
    ['Do You Like Brahms?', 2020],
    ['Flower of Evil', 2020],
    ['The Penthouse', 2020],
    ['Mouse', 2021],
    ['Youth of May', 2021],
    ['Hospital Playlist', 2020]
];

async function getForeignSoaps(skip, key, origin, fetchImpl = fetch) {
  return getPinnedPage('novelas-estrangeiras-dubladas', 'tv', FOREIGN_SOAPS, skip, key, origin, fetchImpl, true);
}

// Coletâneas por gênero/tema: uma fileira só, clicou abre os mais famosos.
const GENRES = {
  slasher: { name: 'Slasher (assassino em série)', keywords: ['slasher'] },
  terror: { name: 'Terror', genres: '27' },
  'pra-chorar': { name: 'Pra Chorar', genres: '18,10749', voteAverage: '7.5' },
  comedia: { name: 'Comédia', genres: '35' },
  acao: { name: 'Ação', genres: '28' },
  suspense: { name: 'Suspense', genres: '53' },
  'ficcao-cientifica': { name: 'Ficção Científica', genres: '878' },
  fantasia: { name: 'Fantasia', genres: '14' },
  animacao: { name: 'Animação', genres: '16' },
  familia: { name: 'Para a Família', genres: '10751' },
  crime: { name: 'Crime e Máfia', genres: '80' },
  guerra: { name: 'Guerra', genres: '10752' },
  faroeste: { name: 'Faroeste', genres: '37' },
  romance: { name: 'Romance', genres: '10749' },
  musical: { name: 'Musical', genres: '10402' },
  documentario: { name: 'Documentários', genres: '99' },
  'super-heroi': { name: 'Super-Heróis', keywords: ['superhero'] },
  zumbi: { name: 'Zumbis', keywords: ['zombie'] },
  vampiro: { name: 'Vampiros', keywords: ['vampire'] },
  'artes-marciais': { name: 'Artes Marciais', keywords: ['martial arts'] },
  'baseado-livro': { name: 'Baseado em Livro', keywords: ['based on novel or book'] },
  'viagem-tempo': { name: 'Viagem no Tempo', keywords: ['time travel'] },
  'fim-do-mundo': { name: 'Fim do Mundo', keywords: ['post-apocalyptic', 'apocalypse'] },
  tubarao: { name: 'Tubarões e Monstros do Mar', keywords: ['shark'] },
  prisao: { name: 'Prisão e Fuga', keywords: ['prison', 'prison escape'] },
  vinganca: { name: 'Vingança', keywords: ['revenge'] },
  'serial-killer': { name: 'Serial Killer', keywords: ['serial killer'] },
  exorcismo: { name: 'Exorcismo e Possessão', keywords: ['exorcism', 'demonic possession'] },
  'casa-mal-assombrada': { name: 'Casa Mal-Assombrada', keywords: ['haunted house'] },
  palhaco: { name: 'Palhaço Assassino', keywords: ['killer clown', 'clown'] },
  'boneco-assassino': { name: 'Boneco Assassino', keywords: ['killer doll', 'evil doll'] },
  dinossauro: { name: 'Dinossauros', keywords: ['dinosaur'] },
  'robo-ia': { name: 'Robôs e Inteligência Artificial', keywords: ['robot', 'artificial intelligence'] },
  alienigena: { name: 'Alienígenas e Invasão', keywords: ['alien invasion', 'extraterrestrial'] },
  pandemia: { name: 'Pandemia e Vírus', keywords: ['pandemic', 'virus outbreak'] },
  assalto: { name: 'Assalto e Roubo', keywords: ['heist', 'bank robbery'] },
  sobrevivencia: { name: 'Sobrevivência', keywords: ['survival'] },
  'ilha-deserta': { name: 'Ilha Deserta e Náufrago', keywords: ['desert island', 'shipwreck'] },
  desastre: { name: 'Desastre Natural', keywords: ['natural disaster', 'earthquake'] },
  'aviao-caindo': { name: 'Avião Caindo', keywords: ['plane crash', 'airplane'] },
  esporte: { name: 'Esporte', keywords: ['sports'] },
  futebol: { name: 'Futebol', keywords: ['soccer', 'football'] },
  cachorro: { name: 'Filmes de Cachorro', keywords: ['dog'] },
  pirata: { name: 'Piratas e Tesouro', keywords: ['pirate', 'treasure hunt'] },
  samurai: { name: 'Samurai', keywords: ['samurai'] },
  colegial: { name: 'Colegial e Adolescente', keywords: ['high school', 'teenager'] },
  'segunda-guerra': { name: 'Segunda Guerra Mundial', keywords: ['world war ii'] },
  'amor-proibido': { name: 'Amor Proibido', keywords: ['forbidden love'] },
  'mae-e-filho': { name: 'Mãe e Filho (pra chorar)', keywords: ['mother son relationship', 'motherhood'] },
  'pai-e-filho': { name: 'Pai e Filho', keywords: ['father son relationship'] },
  superacao: { name: 'Superação', keywords: ['overcoming adversity', 'underdog'] },
  'mente-e-sonho': { name: 'Mente, Sonho e Realidade', keywords: ['dream', 'psychological thriller'] },
  'volta-no-tempo-amor': { name: 'Amor e Tempo', keywords: ['time loop', 'time travel'] },
  halloween: { name: 'Halloween', keywords: ['halloween'] },
  natal: { name: 'Filmes de Natal', keywords: ['christmas'] }
};

async function getGenres(skip, key, origin, fetchImpl = fetch) {
  const entries = Object.entries(GENRES);
  const page = Math.floor((Number(skip) || 0) / PAGE_SIZE);
  const slice = entries.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const metas = await Promise.all(slice.map(async ([slug, genre]) => {
    // Catálogo só precisa da capa: montar as 20 coletâneas inteiras
    // (até 160 detalhes cada) fazia a fileira fria passar de 60s no Render.
    const films = await getGenreCover(slug, key, origin, fetchImpl);
    return {
      id: `genero3:${slug}`,
      type: 'series',
      name: genre.name,
      poster: films[0]?.poster?.replace(/\/w(?:185|342)\//, '/w500/'),
      posterShape: 'poster',
      background: films[0]?.background?.replace('/w780/', '/w1280/'),
      description: `Os filmes mais famosos de ${genre.name.toLowerCase()}, dos mais famosos para os menos conhecidos. Abra para ver a coletânea.`
    };
  }));
  return metas;
}

const genreCache = new Map();
const genreCoverCache = new Map();

async function getGenreCover(slug, key, origin, fetchImpl = fetch) {
  if (genreCache.has(slug)) return genreCache.get(slug);
  if (genreCoverCache.has(slug)) return genreCoverCache.get(slug);
  const genre = GENRES[slug];
  if (!genre) return [];
  const params = {
    language: 'pt-BR', region: 'BR', sort_by: 'vote_count.desc',
    'vote_count.gte': '200', page: '1'
  };
  if (genre.genres) params.with_genres = genre.genres;
  if (genre.voteAverage) params['vote_average.gte'] = genre.voteAverage;
  if (genre.keywords) {
    const ids = await resolveKeywords(`genre-${slug}`, genre.keywords, key, fetchImpl);
    if (ids.length) params.with_keywords = ids.join('|');
  }
  const data = await jsonFetch(tmdbUrl('/discover/movie', key, params), fetchImpl).catch(() => null);
  const results = (data?.results || []).filter(item => item.poster_path).slice(0, 3);
  const metas = await buildMetas('movie', results, key, origin, fetchImpl);
  genreCoverCache.set(slug, metas);
  return metas;
}

async function getGenreFilms(slug, key, origin, fetchImpl = fetch) {
  if (genreCache.has(slug)) return genreCache.get(slug);
  const genre = GENRES[slug];
  if (!genre) return [];
  const params = {
    language: 'pt-BR', region: 'BR', sort_by: 'vote_count.desc',
    'vote_count.gte': '200', page: '1'
  };
  if (genre.genres) params.with_genres = genre.genres;
  if (genre.voteAverage) params['vote_average.gte'] = genre.voteAverage;
  if (genre.keywords) {
    const ids = await resolveKeywords(`genre-${slug}`, genre.keywords, key, fetchImpl);
    if (ids.length) params.with_keywords = ids.join('|');
  }
  const pages = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(page =>
    jsonFetch(tmdbUrl('/discover/movie', key, { ...params, page: String(page) }), fetchImpl).catch(() => null)));
  const seenIds = new Set();
  const results = pages.flatMap(data => data?.results || [])
    .filter(item => item.poster_path && !seenIds.has(item.id) && seenIds.add(item.id));
  const metas = await buildMetas('movie', results, key, origin, fetchImpl);
  genreCache.set(slug, metas);
  return metas;
}

async function getGenreMeta(slug, key, origin, fetchImpl = fetch) {
  const genre = GENRES[slug];
  if (!genre) return null;
  const films = await getGenreFilms(slug, key, origin, fetchImpl);
  return {
    id: `genero3:${slug}`,
    type: 'series',
    name: genre.name,
    poster: films[0]?.poster?.replace(/\/w(?:185|342)\//, '/w500/'),
    posterShape: 'poster',
    background: films[0]?.background?.replace('/w780/', '/w1280/'),
    description: `Coletânea de ${genre.name.toLowerCase()}: os mais famosos primeiro, com selo de classificação indicativa no pôster.`,
    videos: collectionVideos(films)
  };
}

async function getCatalog(type, catalogId, skip, key, origin, fetchImpl = fetch, cfg = parseConfig(''), isPublic = false) {
  if (!key) throw new Error('TMDB_API_KEY não configurada');
  const GROUPED = {
    'classificacao-filmes-idade': Object.fromEntries(CATALOG_BANDS.map(b => [b.name, `classificacao-${b.id}`])),
    'classificacao-series-idade': Object.fromEntries(CATALOG_BANDS.map(b => [b.name, `classificacao-${b.id}`])),
    'classificacao-novelas': { Globo: 'classificacao-novelas-globo-v3', SBT: 'classificacao-novelas-sbt-v2', Record: 'classificacao-novelas-record-v2', 'Estrangeiras Dubladas': 'classificacao-novelas-estrangeiras-dubladas' },
    'classificacao-classicos': { 'Anos 70': 'classificacao-classicos-70-v2', 'Anos 80': 'classificacao-classicos-80-v2', 'Anos 90': 'classificacao-classicos-90-v2', 'Anos 2000': 'classificacao-classicos-2000-v2' },
    'classificacao-nostalgia-tv': { 'Sessão da Tarde': 'classificacao-sessao-da-tarde-v2', 'Cinema em Casa': 'classificacao-cinema-em-casa-v4', 'TV Globinho': 'classificacao-tv-globinho', 'Bom Dia e Companhia': 'classificacao-bom-dia-e-companhia' }
  };
  if (GROUPED[catalogId]) {
    const target = GROUPED[catalogId][skip] || Object.values(GROUPED[catalogId])[0];
    return getCatalog(type, target, '0', key, origin, fetchImpl, cfg);
  }
  if (SOAP_NETWORKS[catalogId]) return getSoapByNetwork(SOAP_NETWORKS[catalogId], skip, key, origin, fetchImpl);
  if (catalogId === 'classificacao-colecoes-v3' || catalogId === 'classificacao-colecoes-v2' || catalogId === 'classificacao-colecoes') return getCollections(skip, key, origin, fetchImpl, isPublic);
  if (catalogId === 'classificacao-generos-v4' || catalogId === 'classificacao-generos-v3' || catalogId === 'classificacao-generos-v2') return getGenres(skip, key, origin, fetchImpl);
  if (PINNED_CATALOGS[catalogId]) return getPinned(catalogId, skip, key, origin, fetchImpl);
  if (PINNED_TV_CATALOGS[catalogId]) return getPinnedTv(catalogId, skip, key, origin, fetchImpl);
  if (catalogId === 'classificacao-novelas-estrangeiras-dubladas') return getForeignSoaps(skip, key, origin, fetchImpl);
  if (SAGAS[catalogId]) return getSaga(SAGAS[catalogId], key, origin, fetchImpl);
  if (catalogId === 'classificacao-malhacao-anos') return getMalhacao(skip, key, origin, fetchImpl);
  const isErotic = ['classificacao-eroticos-18-v12', 'classificacao-eroticos-18-v11',
    'classificacao-eroticos-18-v10',
    'classificacao-eroticos-18-v9', 'classificacao-eroticos-18-v8',
    'classificacao-eroticos-18-v7', 'classificacao-eroticos-18-v6',
    'classificacao-eroticas-18-v11', 'classificacao-eroticas-18-v10',
    'classificacao-eroticas-18-v9', 'classificacao-eroticas-18-v8',
    'classificacao-eroticas-18-v7', 'classificacao-eroticas-18-v6'].includes(catalogId);
  if (isErotic) return getEroticCatalog(type, skip, key, origin, fetchImpl);
  if (catalogId === 'classificacao-pornochanchadas-erotic-18-v14' || catalogId === 'classificacao-pornochanchadas-erotic-18-v13' || catalogId === 'classificacao-pornochanchadas-erotic-18-v12' || catalogId === 'classificacao-pornochanchadas-erotic-18-v11' || catalogId === 'classificacao-pornochanchadas-erotic-18-v10' || catalogId === 'classificacao-pornochanchadas-erotic-18-v9') return getPornochanchadaCatalog(skip, key, origin, fetchImpl);
  if (catalogId === 'classificacao-comedia-erotica-internacional-erotic-18-v19' || catalogId === 'classificacao-comedia-erotica-internacional-erotic-18-v18' || catalogId === 'classificacao-comedia-erotica-internacional-erotic-18-v17' || catalogId === 'classificacao-comedia-erotica-internacional-erotic-18-v16' || catalogId === 'classificacao-comedia-erotica-internacional-erotic-18-v15' || catalogId === 'classificacao-comedia-erotica-internacional-erotic-18-v14') return getIntlSexComedyCatalog(skip, key, origin, fetchImpl);
  if (catalogId === 'classificacao-thriller-erotico-erotic-18-v10' || catalogId === 'classificacao-thriller-erotico-erotic-18-v9' || catalogId === 'classificacao-thriller-erotico-erotic-18-v8' || catalogId === 'classificacao-thriller-erotico-erotic-18-v7' || catalogId === 'classificacao-thriller-erotico-erotic-18-v6' || catalogId === 'classificacao-thriller-erotico-erotic-18-v5') return getEroticThrillerCatalog(skip, key, origin, fetchImpl);
  if (catalogId === 'classificacao-vampiros-eroticos-erotic-18-v12' || catalogId === 'classificacao-vampiros-eroticos-erotic-18-v11' || catalogId === 'classificacao-vampiros-eroticos-erotic-18-v10' || catalogId === 'classificacao-vampiros-eroticos-erotic-18-v9' || catalogId === 'classificacao-vampiros-eroticos-erotic-18-v8' || catalogId === 'classificacao-vampiros-eroticos-erotic-18-v7' || catalogId === 'classificacao-vampiros-eroticos-erotic-18-v6' || catalogId === 'classificacao-vampiros-eroticos-erotic-18-v5') return getEroticVampireCatalog(skip, key, origin, fetchImpl);
  if (catalogId === 'classificacao-cenas-explicitas-erotic-18-v17' || catalogId === 'classificacao-cenas-explicitas-erotic-18-v16' || catalogId === 'classificacao-cenas-explicitas-erotic-18-v15' || catalogId === 'classificacao-cenas-explicitas-erotic-18-v14' || catalogId === 'classificacao-cenas-explicitas-erotic-18-v13' || catalogId === 'classificacao-cenas-explicitas-erotic-18-v12') return getExplicitScenesCatalog(skip, key, origin, fetchImpl);
  if (catalogId === 'classificacao-europeu-erotic-18-v10' || catalogId === 'classificacao-europeu-erotic-18-v9' || catalogId === 'classificacao-europeu-erotic-18-v8' || catalogId === 'classificacao-europeu-erotic-18-v7' || catalogId === 'classificacao-europeu-erotic-18-v6' || catalogId === 'classificacao-europeu-erotic-18-v5') return getNicheCatalog(EUROPEAN_EROTIC_CONFIG, skip, key, origin, fetchImpl);
  if (catalogId === 'classificacao-amantes-erotic-18-v10' || catalogId === 'classificacao-amantes-erotic-18-v9' || catalogId === 'classificacao-amantes-erotic-18-v8' || catalogId === 'classificacao-amantes-erotic-18-v7' || catalogId === 'classificacao-amantes-erotic-18-v6' || catalogId === 'classificacao-amantes-erotic-18-v5') return getNicheCatalog(AFFAIR_CONFIG, skip, key, origin, fetchImpl);
  if (catalogId === 'classificacao-polemicos-erotic-18-v10' || catalogId === 'classificacao-polemicos-erotic-18-v9' || catalogId === 'classificacao-polemicos-erotic-18-v8' || catalogId === 'classificacao-polemicos-erotic-18-v7' || catalogId === 'classificacao-polemicos-erotic-18-v6' || catalogId === 'classificacao-polemicos-erotic-18-v5') return getNicheCatalog(CONTROVERSIAL_SEX_CONFIG, skip, key, origin, fetchImpl);
  const isDubbed = catalogId === 'classificacao-dublado-ptbr';
  const isBrazilian = catalogId === 'classificacao-cinema-brasileiro';
  const isNostalgia = catalogId === 'classificacao-nostalgia-80-90';
  const isFinishedSeries = catalogId === 'classificacao-series-finalizadas';
  const isSoapOpera = catalogId === 'classificacao-novelas-brasileiras';
  const isAnimeDubbed = catalogId === 'classificacao-anime-dublado';
  const isTrueStory = catalogId === 'classificacao-fatos-reais';
  const isDubbedFamily = catalogId === 'classificacao-dublado-familia-12-v3' || catalogId === 'classificacao-dublado-familia-12-v2';
  const isShortFilm = catalogId === 'classificacao-cabe-no-tempo';
  const isNewInBrazil = catalogId === 'classificacao-estreias-brasil-v3' || catalogId === 'classificacao-estreias-brasil-v2' || catalogId === 'classificacao-estreias-brasil';
  const decadeMatch = catalogId.match(/^classificacao-classicos-(70|80|90|2000)(?:-v2)?$/);
  const decadeStart = decadeMatch ? (decadeMatch[1] === '2000' ? 2000 : 1900 + Number(decadeMatch[1])) : null;
  const isSpecial = catalogId === 'classificacao-especial';
  const topRatedBand = catalogId.startsWith('classificacao-bem-avaliados-')
    ? CATALOG_BANDS.find(b => `classificacao-bem-avaliados-${b.id}` === catalogId)
      || CATALOG_BANDS.find(b => b.cert === LEGACY_BAND_IDS[catalogId.replace('classificacao-bem-avaliados-', 'classificacao-')])
    : null;
  const ageBand = CATALOG_BANDS.find(b => `classificacao-${b.id}` === catalogId)
    || CATALOG_BANDS.find(b => b.cert === LEGACY_BAND_IDS[catalogId]);
  const band = isErotic
    ? { id: 'eroticos-18', name: 'Eróticos 18+', cert: '18', mode: 'exact' }
    : isDubbed || isBrazilian || isFinishedSeries || isSoapOpera || isNostalgia || isAnimeDubbed || isTrueStory || isDubbedFamily || isShortFilm || isNewInBrazil || decadeStart || isSpecial
      ? { id: catalogId, name: catalogId, cert: '', mode: 'none' }
      : topRatedBand || ageBand;
  if (!band) return null;
  const kind = type === 'movie' ? 'movie' : 'tv';
  const page = Math.floor((Number(skip) || 0) / PAGE_SIZE) + 1;
  const params = {
    language: 'pt-BR',
    region: 'BR',
    sort_by: 'popularity.desc',
    'vote_count.gte': '50',
    certification_country: 'BR',
    page: String(page)
  };
  if (band.mode === 'lte') params['certification.lte'] = band.cert;
  else if (band.mode === 'exact') params.certification = band.cert;
  if (isDubbed) {
    // O TMDB não registra faixa de áudio; o melhor sinal de dublagem é o
    // título estar em streaming no Brasil com versão PT-BR cadastrada.
    delete params.certification_country;
    params.with_translations = 'pt-BR';
    params.watch_region = 'BR';
    params.with_watch_monetization_types = 'flatrate';
  }
  if (isDubbedFamily) {
    // Identidade do addon num critério só: dublado PT-BR (mesmo sinal da
    // fileira Dublado) + faixa brasileira até 12 anos + bem avaliado.
    params['certification.lte'] = '12';
    params.with_translations = 'pt-BR';
    params.watch_region = 'BR';
    params.with_watch_monetization_types = 'flatrate';
    params['vote_average.gte'] = '6.5';
  }
  if (isShortFilm) {
    // Filme inteiro em até 90 min, sem curta-metragem: para quem tem pouco
    // tempo (ex.: depois do turno) e quer terminar o filme de uma vez.
    delete params.certification_country;
    params['with_runtime.gte'] = '60';
    params['with_runtime.lte'] = '90';
    params['vote_average.gte'] = '6.8';
    params['vote_count.gte'] = '200';
  }
  if (isNewInBrazil) {
    // Lançamentos recentes no Brasil (últimos 60 dias), cinema ou streaming.
    delete params.certification_country;
    const today = new Date();
    const from = new Date(today.getTime() - 60 * 24 * 60 * 60 * 1000);
    params['primary_release_date.gte'] = from.toISOString().slice(0, 10);
    params['primary_release_date.lte'] = today.toISOString().slice(0, 10);
    params.with_release_type = '2|3|4';
    params['vote_count.gte'] = '20';
    // Estreia é recência: lançamento mais novo primeiro (popularidade
    // misturava estreia de 60 dias atrás na frente da de ontem).
    params.sort_by = 'primary_release_date.desc';
  }
  if (isBrazilian) {
    delete params.certification_country;
    params.with_original_language = 'pt';
  }
  if (isNostalgia) {
    delete params.certification_country;
    params['primary_release_date.gte'] = '1980-01-01';
    params['primary_release_date.lte'] = '1999-12-31';
    params['vote_count.gte'] = '200';
  }
  if (isFinishedSeries) {
    delete params.certification_country;
    params.with_status = '3'; // Ended: série encerrada, sem temporada nova
    params.without_genres = '10763,10767'; // fora jornalismo e talk show
    params['vote_count.gte'] = '100';
  }
  if (topRatedBand) {
    params['vote_average.gte'] = '7.5';
    params['vote_count.gte'] = '500';
  }
  if (isSoapOpera) {
    // Novelas de todas as emissoras: sem filtro de rede/canal.
    delete params.certification_country;
    params.with_genres = '10766'; // Soap
    params.with_original_language = 'pt';
    params.with_origin_country = 'BR';
    params['vote_count.gte'] = '5';
  }
  if (isAnimeDubbed) {
    // Animação japonesa em streaming no Brasil com versão PT-BR cadastrada
    // (mesmo sinal de dublagem da fileira Dublado PT-BR).
    delete params.certification_country;
    params.with_genres = '16';
    params.with_original_language = 'ja';
    params.with_translations = 'pt-BR';
    params.watch_region = 'BR';
    params.with_watch_monetization_types = 'flatrate';
    params['vote_count.gte'] = '20';
  }
  if (isTrueStory) {
    delete params.certification_country;
    const keywordIds = await resolveKeywords('true-story', ['based on true story', 'true story', 'based on a true story'], key, fetchImpl);
    if (keywordIds.length) params.with_keywords = keywordIds.join('|');
  }
  if (decadeStart) {
    delete params.certification_country;
    params['primary_release_date.gte'] = `${decadeStart}-01-01`;
    params['primary_release_date.lte'] = `${decadeStart + 9}-12-31`;
    params['vote_count.gte'] = '200';
    params['vote_average.gte'] = '7';
    // Clássico é fama, não tendência do momento: mais votados (mais
    // conhecidos) primeiro, mesma régua das coletâneas de gênero.
    params.sort_by = 'vote_count.desc';
  }
  if (isSpecial) {
    const special = currentSpecial();
    if (special.kids) {
      params.with_genres = '16,10751';
      params['certification.lte'] = '10';
    } else {
      delete params.certification_country;
      const keywordIds = await resolveKeywords(`special-${special.name}`, special.keywords || [], key, fetchImpl);
      if (keywordIds.length) params.with_keywords = keywordIds.join('|');
      params['vote_count.gte'] = '20';
    }
  }
  // Configuração do usuário (v4.45.0) nas fileiras discover: ordenação,
  // nota mínima, idade máxima, só dublado e sem terror viram parâmetros
  // do TMDB (ordem global, página cheia). O pós-filtro no catalogBody
  // confere título a título com os campos internos do meta.
  if (cfg.active) {
    if (cfg.sort === 'pop') params.sort_by = 'popularity.desc';
    else if (cfg.sort === 'rating') { params.sort_by = 'vote_average.desc'; params['vote_count.gte'] = String(Math.max(Number(params['vote_count.gte']) || 0, 200)); }
    else if (cfg.sort === 'date') params.sort_by = kind === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc';
    else if (cfg.sort === 'title') params.sort_by = kind === 'movie' ? 'title.asc' : 'name.asc';
    if (cfg.minRating) params['vote_average.gte'] = String(Math.max(Number(params['vote_average.gte']) || 0, cfg.minRating));
    if (cfg.maxAge !== null && band.mode !== 'exact') {
      params.certification_country = 'BR';
      params['certification.lte'] = cfg.maxAge === 0 ? 'L' : String(cfg.maxAge);
    }
    if (cfg.dub && !isDubbed && !isAnimeDubbed) {
      params.with_translations = 'pt-BR';
      params.watch_region = 'BR';
      params.with_watch_monetization_types = 'flatrate';
    }
    if (cfg.noHorror && kind === 'movie') {
      params.without_genres = [params.without_genres, '27'].filter(Boolean).join(',');
    }
  }
  // Fileiras com promessa de idade: faixa exata (Livre/10/12/14/16/18) ou
  // teto de verdade (Dublado para Família até 12 = L/6/10/12, nunca 14+;
  // especial infantil até 10 = L/6/10). O filtro de certificação do TMDB
  // casa com QUALQUER lançamento do título (ex.: Titanic tem entrada 10 e
  // faixa real 12), então ele só serve de fonte: quem decide é a faixa BR
  // real de cada título, a mesma do selo do pôster, conferida título a
  // título. Sem faixa BR informada, o título não entra (nada de selo
  // presumido). Cada página da fileira consome 3 páginas da fonte, em
  // bloco fixo, para encher os 20 sem repetir entre páginas.
  const exactBand = (ageBand || topRatedBand) ? band : null;
  if (cfg.maxAge !== null && exactBand && CERT_ORDER[exactBand.cert] > cfg.maxAge) return [];
  const maxAge = isDubbedFamily ? 12 : (isSpecial && currentSpecial().kids ? 10 : null);
  if (exactBand || maxAge) {
    const cap = cfg.maxAge !== null ? Math.min(maxAge ?? 18, cfg.maxAge) : maxAge;
    const allowed = exactBand
      ? new Set([exactBand.cert])
      : new Set(['L', '6', '10', '12', '14', '16'].filter(c => CERT_ORDER[c] <= cap));
    const catalogPage = Math.floor((Number(skip) || 0) / PAGE_SIZE);
    const sourcePages = Array.from({ length: 15 }, (_, i) => catalogPage * 15 + i + 1);
    const pagesData = await Promise.all(sourcePages.map(p =>
      jsonFetch(tmdbUrl(`/discover/${kind}`, key, { ...params, page: String(p) }), fetchImpl).catch(() => null)));
    const seenSource = new Set();
    const results = [];
    for (const pageData of pagesData) {
      for (const item of pageData?.results || []) {
        if (!item.poster_path || seenSource.has(item.id)) continue;
        seenSource.add(item.id);
        results.push(item);
      }
    }
    // Detalhes em lotes paralelos de 40: lotes de 20 sequenciais somavam
    // a latência de cada lote (fileira fria de 29s no Render free).
    const seenIds = new Set();
    const metas = [];
    // Lotes de 80 em paralelo (2x40): página de 100 sequencial estourava
    // o timeout do cliente; o teto global de upstream limita a rajada.
    for (let i = 0; i < results.length && metas.length < PAGE_SIZE; i += 80) {
      const chunks = await Promise.all([0, 40].map(off =>
        buildMetas(type, results.slice(i + off, i + off + 40), key, origin, fetchImpl, '',
          isDubbedFamily ? true : undefined,
          detail => allowed.has(certificate(detail, type)))));
      for (const chunk of chunks) for (const meta of chunk) {
        if (!seenIds.has(meta.id)) { seenIds.add(meta.id); metas.push(meta); }
      }
    }
    return metas.slice(0, PAGE_SIZE);
  }
  // Página do catálogo = 100 = 5 páginas do TMDB (20 cada), em paralelo.
  const discoverPages = await Promise.all([0, 1, 2, 3, 4].map(off =>
    jsonFetch(tmdbUrl(`/discover/${kind}`, key, { ...params, page: String((page - 1) * 5 + off + 1) }), fetchImpl).catch(() => null)));
  const todayIso = new Date().toISOString().slice(0, 10);
  const seenDiscover = new Set();
  const results = discoverPages.flatMap(d => d?.results || []).filter(item => item.poster_path
    && !seenDiscover.has(item.id) && seenDiscover.add(item.id)
    && (!isNewInBrazil || (item.release_date || '') <= todayIso));
  const metas = await buildMetas(type, results, key, origin, fetchImpl, band.cert, (isDubbed || isAnimeDubbed) ? true : undefined);
  return metas.slice(0, PAGE_SIZE);
}

function send(res, status, value) {
  res.statusCode = status;
  if (status === 404 && !res.getHeader('Cache-Control')) {
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
  }
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (value === null || value === undefined) return res.end();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(value));
}

// Contagem anônima de acessos e de usuários únicos por dia (fuso
// America/Boa_Vista). Privacidade: IP e user-agent são usados só de forma
// transitória, dentro desta função, e nunca são guardados nem expostos.
// Para contar únicos sem identificar ninguém, o IP vira um hash SHA-256
// com salt secreto (variável STATS_SALT ou sorteado na memória do
// processo) combinado com o dia — o salt efetivo gira todo dia, então o
// mesmo IP gera hashes diferentes em dias diferentes e não dá para
// acompanhar uma pessoa entre dias. Só o total agregado por dia sai no
// /stats.json; os hashes ficam num Set em memória, apagado quando o dia
// vira, e nunca aparecem em resposta ou log. Tudo fica na memória do
// servidor: zera quando ele reinicia ou em novo deploy, e subconta de
// propósito, porque respostas servidas pelo cache da Vercel nem chegam
// aqui. Mesmo IP compartilhado (casa, operadora) conta 1; IP dinâmico
// pode contar a mesma pessoa mais de uma vez no dia.
const STATS_TIMEZONE = 'America/Boa_Vista';
const statsSalt = process.env.STATS_SALT || crypto.randomBytes(32).toString('hex');
const accessStats = {
  startedAt: new Date().toISOString(), timezone: STATS_TIMEZONE, days: {}, uniqueUsers: {},
  // v4.53.0: completa e pública separadas (o total legado acima soma as
  // duas e continua igual pro resumo diário não quebrar).
  variants: {
    full: { days: {}, uniqueUsers: {} },
    public: { days: {}, uniqueUsers: {} }
  }
};
const uniqueHashesByDay = new Map();
const uniqueHashesByVariantDay = { full: new Map(), public: new Map() };
const MAX_UNIQUE_HASHES_PER_DAY = 200000;
const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: STATS_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit'
});

function statsDay(now = new Date()) {
  return dayFormatter.format(now);
}

function clientIp(req) {
  // Atrás do cache da Cloudflare Pages, quem chama a origem é a própria
  // Cloudflare: sem o X-Client-IP que a Function repassa (CF-Connecting-IP
  // de quem acessou), o x-forwarded-for traz só IPs de saída da Cloudflare
  // e a contagem de únicos vira "quantos nós da Cloudflare apareceram"
  // (foi o que aconteceu em 2026-12-22: 7 "usuários" com 6,6 mil leituras
  // de manifest). O IP continua nunca guardado: só o hash do dia.
  const real = String(req.headers['x-client-ip'] || '').trim();
  if (real) return real.replace(/^::ffff:/, '').slice(0, 64);
  const forwarded = req.headers['x-forwarded-for'];
  const first = Array.isArray(forwarded) ? forwarded[0] : String(forwarded || '').split(',')[0];
  const ip = (first || req.headers['x-real-ip'] || req.socket?.remoteAddress || '').trim();
  return ip.replace(/^::ffff:/, '').slice(0, 64);
}

// Bots óbvios não contam como usuário. O user-agent é lido só aqui,
// de forma transitória, e nunca é guardado.
const BOT_UA = /bot|crawler|spider|slurp|headless|facebookexternalhit|bingpreview|curl\/|wget\/|python-requests|go-http-client|uptime|monitor/i;

// Hash anônimo do dia: IP só transitório aqui dentro, nunca guardado
// nem exposto; o salt gira por dia, então não acompanha ninguém entre
// dias. Serve pra únicos e pra correlação curta clique->fileira abaixo.
function anonHash(req, day) {
  if (!req || BOT_UA.test(String(req.headers['user-agent'] || ''))) return null;
  const ip = clientIp(req);
  if (!ip) return null;
  const dailySalt = crypto.createHmac('sha256', statsSalt).update(day).digest('hex');
  return crypto.createHash('sha256').update(`${dailySalt}:${ip}`).digest('hex').slice(0, 32);
}

function countUniqueUser(req, day, variant = 'full') {
  const hash = anonHash(req, day);
  if (!hash) return;
  let hashes = uniqueHashesByDay.get(day);
  if (!hashes) {
    // Dia novo: apaga os hashes de dias anteriores (só o total fica).
    uniqueHashesByDay.clear();
    hashes = new Set();
    uniqueHashesByDay.set(day, hashes);
  }
  if (hashes.size < MAX_UNIQUE_HASHES_PER_DAY) {
    hashes.add(hash);
    accessStats.uniqueUsers[day] = hashes.size;
  }
  const variantMap = uniqueHashesByVariantDay[variant];
  let variantHashes = variantMap.get(day);
  if (!variantHashes) {
    variantMap.clear();
    variantHashes = new Set();
    variantMap.set(day, variantHashes);
  }
  if (variantHashes.size < MAX_UNIQUE_HASHES_PER_DAY) {
    variantHashes.add(hash);
    accessStats.variants[variant].uniqueUsers[day] = variantHashes.size;
  }
}

function countAccess(path, req) {
  const day = statsDay();
  const variant = (path === '/publico' || path.startsWith('/publico/')) ? 'public' : 'full';
  const bucket = accessStats.days[day] || (accessStats.days[day] = {});
  const variantBucket = accessStats.variants[variant].days[day]
    || (accessStats.variants[variant].days[day] = {});
  const key = path
    .replace(/^\/publico(?=\/)/, '')
    .replace(/^\/c\/[^/]+(?=\/)/, '/c')
    .replace(/\/(skip|search)=[^/]+/, '/$1')
    .replace(/^\/meta\/(movie|series)\/tt\d+\.json$/, '/meta/$1')
    .replace(/^\/poster\/.*$/, '/poster');
  bucket[key] = (bucket[key] || 0) + 1;
  variantBucket[key] = (variantBucket[key] || 0) + 1;
  if (req) countUniqueUser(req, day, variant);
}

// Medição de clique por fileira (v4.53.0, pedido do Gerson): o protocolo
// Stremio/Nuvio NÃO informa de qual fileira o título foi aberto — o
// /meta só traz tipo e id, e a home carrega todas as fileiras sozinha.
// Então a atribuição é inferida, e o /stats.json diz isso: a borda avisa
// interações deliberadas (rolar a fileira com skip>0, buscar, abrir
// coletânea de Gêneros/Coleções) e a abertura de título nos 30 min
// seguintes, do mesmo usuário anônimo (hash do dia, memória curta), é
// atribuída à última fileira deliberada da mesma variante. Sem
// interação deliberada recente, a abertura cai em "unknown" — nunca
// inventa fileira. Completa e pública sempre separadas; fileira erótica
// nunca conta na pública. Só agregados saem no /stats.json: sem IP, sem
// user-agent, sem hash, sem título aberto. Zera em deploy, como o resto.
const rowClicks = { full: {}, public: {} };
const rowSessions = new Map(); // hash -> { at, variant, rowKey }
const rowOpenDedupe = new Map(); // hash:type:id -> at (clique repetido <60s conta 1)
const ROW_SESSION_TTL = 30 * 60 * 1000;
const ROW_DEDUPE_TTL = 60 * 1000;
const ROW_SESSION_MAX = 20000;

function rowCatalog(type, catalogId, isPublic) {
  const id = String(catalogId || '').replace(/-p100$/, '');
  if (isPublic && id.includes('erotic')) return null;
  const catalog = manifest.catalogs.find(c => c.type === type && c.id.replace(/-p100$/, '') === id);
  return catalog ? { id, name: catalog.name } : null;
}

function rowDayBucket(variant, day) {
  const days = rowClicks[variant];
  for (const old of Object.keys(days)) {
    if ((Date.parse(day) - Date.parse(old)) / 86400000 > 14) delete days[old];
  }
  return days[day] || (days[day] = { totalOpens: 0, attributedOpens: 0, unknownOpens: 0, rows: {} });
}

function pruneRowMaps(now) {
  for (const [key, session] of rowSessions) {
    if (now - session.at > ROW_SESSION_TTL) rowSessions.delete(key);
  }
  for (const [key, at] of rowOpenDedupe) {
    if (now - at > ROW_DEDUPE_TTL) rowOpenDedupe.delete(key);
  }
}

// Interação deliberada numa fileira (ping /row da borda): conta o uso da
// fileira e arma a sessão curta pra atribuir a próxima abertura.
function recordRowInteraction(type, catalogId, isPublic, kind, req) {
  const catalog = rowCatalog(type, catalogId, isPublic);
  if (!catalog || !['skip', 'search', 'coletanea'].includes(kind)) return false;
  const day = statsDay();
  const hash = anonHash(req, day);
  if (!hash) return false;
  const variant = isPublic ? 'public' : 'full';
  const rowKey = `${type}:${catalog.id}`;
  const bucket = rowDayBucket(variant, day);
  const row = bucket.rows[rowKey] || (bucket.rows[rowKey] = { name: catalog.name, opens: 0, deliberate: 0 });
  row.deliberate += 1;
  const now = Date.now();
  pruneRowMaps(now);
  if (rowSessions.size >= ROW_SESSION_MAX) rowSessions.delete(rowSessions.keys().next().value);
  rowSessions.set(hash, { at: now, variant, rowKey });
  return true;
}

// Abertura de título (ping /open da borda): atribui à última fileira
// deliberada da mesma variante dentro da janela, senão "unknown".
function recordRowOpen(type, id, isPublic, req) {
  if (!/^tt\d+$/.test(String(id || ''))) return false;
  const day = statsDay();
  const hash = anonHash(req, day);
  if (!hash) return false;
  const now = Date.now();
  pruneRowMaps(now);
  const dedupeKey = `${hash}:${type}:${id}`;
  if (rowOpenDedupe.has(dedupeKey)) return false;
  if (rowOpenDedupe.size >= ROW_SESSION_MAX) rowOpenDedupe.delete(rowOpenDedupe.keys().next().value);
  rowOpenDedupe.set(dedupeKey, now);
  const variant = isPublic ? 'public' : 'full';
  const bucket = rowDayBucket(variant, day);
  bucket.totalOpens += 1;
  const session = rowSessions.get(hash);
  if (session && session.variant === variant && now - session.at <= ROW_SESSION_TTL) {
    const catalog = rowCatalog(session.rowKey.split(':')[0], session.rowKey.split(':').slice(1).join(':'), isPublic);
    if (catalog) {
      const row = bucket.rows[session.rowKey]
        || (bucket.rows[session.rowKey] = { name: catalog.name, opens: 0, deliberate: 0 });
      row.opens += 1;
      bucket.attributedOpens += 1;
      session.at = now; // abrir vários da mesma fileira continua atribuindo
      return true;
    }
  }
  bucket.unknownOpens += 1;
  return true;
}

function rowClicksStats() {
  return {
    note: 'Atribuição inferida: abertura de título atribuída à última fileira com interação deliberada (skip>0, busca ou coletânea) do mesmo usuário anônimo em até 30 min, na mesma variante. Sem isso, unknownOpens. O protocolo não informa a fileira de origem; home carregando fileira não conta.',
    full: rowClicks.full,
    public: rowClicks.public
  };
}

// Cache pensado para o plano Hobby da Vercel: CDN segura a resposta o
// máximo seguro (s-maxage + stale-while-revalidate) e o navegador/cliente
// também (max-age), então a função só roda na revalidação. Pôster e
// thumbnail têm URL determinística (arquivo + selo): immutable por 30 dias.
// Catálogo muda devagar (popularidade): 12h de CDN. Meta: 3 dias (onde
// assistir pode mudar). Manifesto: 1h, para versão nova aparecer logo.
const CACHE_MANIFEST = 'public, max-age=0, must-revalidate';
const CACHE_CATALOG = 'public, max-age=0, must-revalidate';
const CACHE_META = 'public, max-age=3600, s-maxage=259200, stale-while-revalidate=604800';
const CACHE_IMAGE = 'public, max-age=2592000, s-maxage=2592000, immutable';

// Cache de resposta em memória (catálogo/meta) com dedupe e
// stale-while-revalidate: na Vercel o CDN segura isso, mas no Render free
// não há CDN — sem este cache cada abertura de fileira reconstruía o
// catálogo inteiro (dezenas de chamadas TMDB) e a instância única saturava
// até estourar timeout. Resposta vencida é servida na hora enquanto uma
// única atualização roda em segundo plano. Vazio/erro nunca é cacheado.
const responseCache = new Map();
const responseInFlight = new Map();
const RESPONSE_CACHE_MAX = 400;
const CATALOG_CACHE_TTL = 3 * 60 * 60 * 1000;
const SEARCH_CACHE_TTL = 60 * 60 * 1000;
const META_CACHE_TTL = 6 * 60 * 60 * 1000;

// Fila global de construção: a home pede dezenas de fileiras de uma vez;
// sem limite, todos os builds frios disputavam CPU/memória/TMDB e a
// instância free saturava (só 3 fileiras carregavam no app, manifest
// estourava timeout). Com 3 builds por vez, as primeiras fileiras
// terminam rápido e as demais entram em seguida, sem derrubar o processo.
// Quem já tem resposta em cache (mesmo vencida) nunca espera na fila.
// Duas pistas: builds pesados (acervos eróticos/pinned/novelas/gêneros,
// centenas de chamadas) rodam 1 por vez e nunca travam as fileiras leves
// da home, que têm pista própria com 4 vagas.
const buildLanes = {
  light: { max: 4, active: 0, waiters: [] },
  heavy: { max: 3, active: 0, waiters: [] }
};
let buildsActive = 0;
function acquireBuildSlot(heavy) {
  const lane = heavy ? buildLanes.heavy : buildLanes.light;
  if (lane.active < lane.max) { lane.active++; buildsActive++; return Promise.resolve(); }
  return new Promise(resolve => lane.waiters.push(resolve));
}
function releaseBuildSlot(heavy) {
  const lane = heavy ? buildLanes.heavy : buildLanes.light;
  const next = lane.waiters.shift();
  if (next) next(); else { lane.active--; buildsActive--; }
}
const HEAVY_CATALOG = /erotic|novelas|colecoes|generos|sessao-da-tarde|cinema-em-casa|tv-globinho|bom-dia-e-companhia/;

async function cachedResponse(key, ttl, builder, shouldCache = value => Boolean(value), heavy = false) {
  const cached = cacheTouch(responseCache, key);
  const fresh = cached && Date.now() - cached.at < ttl;
  if (fresh) return cached.value;
  let pending = responseInFlight.get(key);
  if (!pending) {
    pending = (async () => {
      await acquireBuildSlot(heavy);
      let value;
      try { value = await builder(); } finally { releaseBuildSlot(heavy); }
      if (shouldCache(value)) {
        if (responseCache.size >= RESPONSE_CACHE_MAX) responseCache.delete(responseCache.keys().next().value);
        responseCache.set(key, { at: Date.now(), value });
      }
      return value;
    })().finally(() => responseInFlight.delete(key));
    responseInFlight.set(key, pending);
  }
  if (cached) { pending.catch(() => {}); return cached.value; }
  return pending;
}

// Cache de pôster/thumbnail gerados + dedupe + limite de sharp simultâneo:
// a home pede centenas de pôsteres de uma vez e cada um era buscado e
// composto do zero, disputando a única CPU com os catálogos.
const imageCache = new Map();
const imageInFlight = new Map();
const IMAGE_CACHE_MAX = 150;
const SHARP_MAX_CONCURRENT = 2;
let sharpActive = 0;
const sharpWaiters = [];
function acquireSharpSlot() {
  if (sharpActive < SHARP_MAX_CONCURRENT) { sharpActive++; return Promise.resolve(); }
  return new Promise(resolve => sharpWaiters.push(resolve));
}
function releaseSharpSlot() {
  const next = sharpWaiters.shift();
  if (next) next(); else sharpActive--;
}
async function withSharpSlot(fn) {
  await acquireSharpSlot();
  try { return await fn(); } finally { releaseSharpSlot(); }
}
async function cachedImage(key, builder) {
  const cached = cacheTouch(imageCache, key);
  if (cached) return cached;
  let pending = imageInFlight.get(key);
  if (!pending) {
    pending = (async () => {
      // Slot de sharp NÃO é segurado aqui: o builder inclui fetch de rede
      // (até 10s) e travaria a fila de composição. Quem compõe adquire o
      // slot só ao redor do sharp, via withSharpSlot.
      const buffer = await builder();
      if (buffer) {
        if (imageCache.size >= IMAGE_CACHE_MAX) imageCache.delete(imageCache.keys().next().value);
        imageCache.set(key, buffer);
      }
      return buffer;
    })().finally(() => imageInFlight.delete(key));
    imageInFlight.set(key, pending);
  }
  return pending;
}

async function catalogBody(type, catalogId, skip, origin, cfg = parseConfig(''), isPublic = false) {
  catalogId = String(catalogId).replace(/-p100$/, '');
  const skipNum = Number(skip) || 0;
  const path = `/catalog/${type}/${catalogId}${skipNum > 0 ? `/skip=${skipNum}` : ''}.json`;
  // Só Coleções difere pública×completa (Top da Semana separado);
  // o resto compartilha o cache pra não construir a fileira 2x.
  const cacheKey = `${origin}${isPublic && catalogId.includes('colecoes') ? '/publico' : ''}${cfg.raw ? `/c/${cfg.raw}` : ''}${path}`;
  return cachedResponse(cacheKey, CATALOG_CACHE_TTL, async () => {
    if (cfg.maxAge !== null && cfg.maxAge < 18 && catalogId.includes('erotic')) return { metas: [] };
    if (!cfg.active) {
      const metas = await getCatalog(type, catalogId, skip, process.env.TMDB_API_KEY, origin, fetch, cfg, isPublic);
      if (!metas) return null;
      const seen = new Set();
      return { metas: metas.filter(m => !seen.has(m.id) && seen.add(m.id)).map(cleanMeta) };
    }
    // Com configuração: coleta páginas da fonte até encher a página
    // pedida depois do pós-filtro (idade/nota/dublado/terror conferidos
    // título a título), sem duplicar. Começa do zero em rolagem rasa
    // para a paginação não repetir nem pular; em rolagem profunda parte
    // da página pedida e preenche para frente (teto de 8 páginas).
    const need = skipNum + PAGE_SIZE;
    const startSkip = skipNum <= 100 ? 0 : skipNum;
    const collected = [];
    const seen = new Set();
    for (let page = 0; page < 8 && collected.length < need - startSkip; page++) {
      const metas = await getCatalog(type, catalogId, String(startSkip + page * PAGE_SIZE), process.env.TMDB_API_KEY, origin, fetch, cfg, isPublic);
      if (!metas) return page === 0 ? null : { metas: [] };
      if (!metas.length) break;
      for (const meta of metas) {
        if (seen.has(meta.id) || !metaPassesConfig(meta, cfg)) continue;
        seen.add(meta.id); collected.push(meta);
      }
      if (metas.length < PAGE_SIZE) break;
    }
    const sorted = sortMetas(collected, cfg.sort);
    return { metas: sorted.slice(skipNum - startSkip, skipNum - startSkip + PAGE_SIZE).map(cleanMeta) };
  }, body => Boolean(body && body.metas.length), HEAVY_CATALOG.test(catalogId));
}

async function handler(req, res) {
  if (req.method === 'OPTIONS') return send(res, 204, null);
  if (req.method !== 'GET') return send(res, 405, { error: 'Método não permitido' });
  const rawPath = new URL(req.url, 'http://localhost').pathname;
  // Ping leve da borda (v4.52.2): meta servida pelo cache da Cloudflare
  // não chega à origem, então a borda avisa a abertura pro Top da Semana
  // sem atrasar a resposta. Só id/tipo/contagem; sem IP nem identidade.
  const openMatch = rawPath.match(/^\/open\/(movie|series)\/(tt\d+)$/);
  if (openMatch) {
    const isPublicOpen = new URL(req.url, 'http://localhost').searchParams.get('public') === '1';
    recordTopOpen(openMatch[1], openMatch[2], { name: openMatch[2] }, isPublicOpen, req);
    recordRowOpen(openMatch[1], openMatch[2], isPublicOpen, req);
    return send(res, 204, null);
  }
  // Ping de interação deliberada numa fileira (v4.53.0): só skip>0, busca
  // ou coletânea — home carregando fileira NÃO pinga, senão volta o ruído.
  const rowMatch = rawPath.match(/^\/row\/(movie|series)\/([\w-]+)$/);
  if (rowMatch) {
    const params = new URL(req.url, 'http://localhost').searchParams;
    recordRowInteraction(rowMatch[1], rowMatch[2], params.get('public') === '1', params.get('kind') || '', req);
    return send(res, 204, null);
  }
  if (rawPath === '/stats.json') {
    res.setHeader('Cache-Control', 'no-store');
    const topShape = list => list.slice(0, 10).map(({ type, id, name, count }) => ({ type, id, name, count }));
    return send(res, 200, {
      ...accessStats,
      topWeek: topShape(topWeekList(false)),
      topWeekPublic: topShape(topWeekList(true)),
      rowClicks: rowClicksStats()
    });
  }
  countAccess(rawPath, req);
  // Prefixos: /publico (sem eróticas) e /c/<config> (configuração sem
  // cadastro, pode vir depois de /publico). A configuração nunca libera
  // erótica na pública: a base pública já nasce sem essas fileiras e a
  // rota erótica pública segue 404 com ou sem configuração.
  const isPublic = rawPath === '/publico' || rawPath.startsWith('/publico/');
  let rest = isPublic ? rawPath.replace(/^\/publico/, '') || '/' : rawPath;
  let cfg = parseConfig('');
  const cfgMatch = rest.match(/^\/c\/([a-z0-9._-]{1,400})(?=\/)/i);
  if (cfgMatch) { cfg = parseConfig(cfgMatch[1]); rest = rest.slice(cfgMatch[0].length) || '/'; }
  const path = decodeURIComponent(rest);
  if (path === '/configure' || path === '/configure/') {
    res.statusCode = 200;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.end(configurePage(isPublic, cfg));
  }
  if (isPublic && path.includes('erotic')) return send(res, 404, { error: 'Rota não encontrada' });
  // Quem cola a URL do /configure no Nuvio ganha /configure/manifest.json
  // (normalização do cliente): responde o manifest em vez de 404.
  if (path === '/' || path === '/manifest.json' || path === '/configure/manifest.json') {
    res.setHeader('Cache-Control', CACHE_MANIFEST);
    return send(res, 200, configuredManifest(isPublic ? manifestPublic : manifest, cfg));
  }
  if (path === '/logo.svg') {
    res.statusCode = 200;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', CACHE_IMAGE);
    return res.end(LOGO_SVG);
  }
  const thumbMatch = path.match(/^\/thumb2?\/(L|6|10|12|14|16|18|dub|none)(?:-(dub))?(\/[\w.-]+\.jpg)(\/[\w.-]+\.jpg)$/);
  if (thumbMatch) {
    try {
      const output = await cachedImage(path, async () => {
        const [posterRes, backdropRes] = await Promise.all([
          fetch(`https://image.tmdb.org/t/p/w185${thumbMatch[3]}`, { signal: AbortSignal.timeout(10000) }),
          fetch(`https://image.tmdb.org/t/p/w780${thumbMatch[4]}`, { signal: AbortSignal.timeout(10000) }).catch(() => null)
        ]);
        if (!posterRes.ok) return null;
        const posterBuffer = Buffer.from(await posterRes.arrayBuffer());
        const backdropBuffer = backdropRes?.ok ? Buffer.from(await backdropRes.arrayBuffer()) : null;
        const cert = ['dub', 'none'].includes(thumbMatch[1]) ? '' : thumbMatch[1];
        return withSharpSlot(() => compositeThumbnail(posterBuffer, backdropBuffer, cert, thumbMatch[1] === 'dub' || thumbMatch[2] === 'dub'));
      });
      if (!output) return send(res, 502, { error: 'Pôster indisponível' });
      res.statusCode = 200;
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', CACHE_IMAGE);
      return res.end(output);
    } catch (error) {
      console.error('Falha ao gerar thumbnail:', error.name);
      return send(res, 502, { error: 'Não foi possível gerar a thumbnail.' });
    }
  }
  const posterMatch = path.match(/^\/poster\/(L|6|10|12|14|16|18|dub)(?:-(dub))?\/(w185|w342|w500)(\/[\w.-]+\.jpg)$/);
  if (posterMatch) {
    try {
      const output = await cachedImage(path, async () => {
        const response = await fetch(`https://image.tmdb.org/t/p/${posterMatch[3]}${posterMatch[4]}`, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) return null;
        const buffer = Buffer.from(await response.arrayBuffer());
        return withSharpSlot(() => compositePoster(buffer, posterMatch[1] === 'dub' ? '' : posterMatch[1], posterMatch[1] === 'dub' || posterMatch[2] === 'dub'));
      });
      if (!output) return send(res, 502, { error: 'Pôster indisponível' });
      res.statusCode = 200;
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', CACHE_IMAGE);
      return res.end(output);
    } catch (error) {
      console.error('Falha ao gerar pôster:', error.name);
      return send(res, 502, { error: 'Não foi possível gerar o pôster.' });
    }
  }
  const catalogMatch = path.match(/^\/catalog\/(movie|series)\/([\w-]+)(?:\/(skip|search|genre)=([^/]+))?\.json$/);
  const match = path.match(/^\/meta\/(movie|series)\/(tt\d+)\.json$/);
  const collectionMatch = path.match(/^\/meta\/series\/colecao[23]?:([\w-]+)\.json$/);
  const genreMatch = path.match(/^\/meta\/series\/genero[23]?:([\w-]+)\.json$/);
  if (!catalogMatch && !match && !collectionMatch && !genreMatch) return send(res, 404, { error: 'Rota não encontrada' });
  if (!process.env.TMDB_API_KEY) return send(res, 503, { error: 'TMDB_API_KEY não configurada no servidor' });
  if (catalogMatch) {
    try {
      const proto = req.headers['x-forwarded-proto'] || 'https';
      const origin = `${proto}://${req.headers.host || 'localhost'}`;
      const isSearch = catalogMatch[3] === 'search';
      const body = isSearch
        ? await cachedResponse(`${origin}${isPublic ? '/publico' : ''}${cfg.raw ? `/c/${cfg.raw}` : ''}${path.toLowerCase()}`, SEARCH_CACHE_TTL, async () => {
            const metas = await getSearch(catalogMatch[1], decodeURIComponent(catalogMatch[4]), process.env.TMDB_API_KEY, origin, fetch, cfg, isPublic);
            if (!metas) return null;
            return { metas: metas.map(cleanMeta) };
          }, b => Boolean(b && b.metas.length))
        : await catalogBody(catalogMatch[1], catalogMatch[2], catalogMatch[3] === 'skip' ? catalogMatch[4] : undefined, origin, cfg, isPublic);
      if (!body) return send(res, 404, { error: 'Catálogo não encontrado' });
      res.setHeader('Cache-Control', CACHE_CATALOG);
      return send(res, 200, body);
    } catch (error) {
      console.error('Falha ao consultar catálogo:', error instanceof UpstreamError ? error.message : error.name);
      return send(res, 502, { error: 'Não foi possível consultar o catálogo. Tente novamente.' });
    }
  }
  try {
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const origin = `${proto}://${req.headers.host || 'localhost'}`;
    const isTopWeek = collectionMatch?.[1] === 'top-semana';
    const isRandom = collectionMatch?.[1] === 'aleatorio';
    const isUpcoming = collectionMatch?.[1] === 'sai-em-breve';
    const body = await cachedResponse(`${origin}${isPublic ? '/publico' : ''}${path}`, isRandom ? 0 : isTopWeek ? 10 * 60 * 1000 : isUpcoming ? 60 * 60 * 1000 : META_CACHE_TTL, async () => {
      const meta = collectionMatch
        ? await getCollectionMeta(collectionMatch[1], process.env.TMDB_API_KEY, origin, fetch, isPublic)
        : genreMatch
          ? await getGenreMeta(genreMatch[1], process.env.TMDB_API_KEY, origin)
          : await getMeta(match[1], match[2], process.env.TMDB_API_KEY);
      return meta ? { meta } : null;
    }, isRandom ? () => false : undefined, Boolean(collectionMatch || genreMatch));
    if (!body) return send(res, 404, { error: 'Título não encontrado no TMDB' });
    // Abertura conta só pelo ping /open da borda (senão meta que
    // chega à origem contaria 2x: ping + handler).
    res.setHeader('Cache-Control', (isTopWeek || isRandom || isUpcoming) ? 'public, max-age=0, must-revalidate' : CACHE_META);
    return send(res, 200, body);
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
module.exports.familyVerdict = familyVerdict;
module.exports.worthItVerdict = worthItVerdict;
module.exports.dubbedSignal = dubbedSignal;
module.exports.dubbedLine = dubbedLine;
module.exports.parentsGuide = parentsGuide;
module.exports.upcomingBR = upcomingBR;
module.exports.getRandomMeta = getRandomMeta;
module.exports.getUpcomingMeta = getUpcomingMeta;
module.exports.dubBadgeSvg = dubBadgeSvg;
module.exports.watchProvidersBR = watchProvidersBR;
module.exports.getCatalog = getCatalog;
module.exports.getSearch = getSearch;
module.exports.badgeSvg = badgeSvg;
module.exports.compositePoster = compositePoster;
module.exports.compositeThumbnail = compositeThumbnail;
module.exports.collectionThumbnail = collectionThumbnail;
module.exports.collectionVideos = collectionVideos;
module.exports.pickCollection = pickCollection;
module.exports.getCollections = getCollections;
module.exports.getCollectionMeta = getCollectionMeta;
module.exports.recordTopOpen = recordTopOpen;
module.exports.recordRowInteraction = recordRowInteraction;
module.exports.recordRowOpen = recordRowOpen;
module.exports.rowClicksStats = rowClicksStats;
module.exports.topWeekList = topWeekList;
module.exports.isCuratedSagaName = isCuratedSagaName;
module.exports.cleanSagaName = cleanSagaName;
module.exports.autoSagaPasses = autoSagaPasses;
module.exports.manifest = manifest;
module.exports.manifestPublic = manifestPublic;
module.exports.accessStats = accessStats;
module.exports.statsDay = statsDay;
module.exports.parseConfig = parseConfig;
module.exports.configuredManifest = configuredManifest;
module.exports.configurePage = configurePage;
module.exports.metaPassesConfig = metaPassesConfig;
module.exports.curatedCounts = { sessaoDaTarde: SESSAO_DA_TARDE.length, cinemaEmCasa: CINEMA_EM_CASA.length, tvGlobinho: TV_GLOBINHO.length, bomDiaECompanhia: BOM_DIA_E_COMPANHIA.length };

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  http.createServer(handler).listen(port, () => console.log(`Addon disponível em http://localhost:${port}/manifest.json`));

  // Espelho Render free: a instância dorme após 15 min sem tráfego.
  // Keep-alive só no horário de uso (06h-23h America/Boa_Vista): ~17h/dia
  // fica bem abaixo das 750h/mês do free; de madrugada dorme de propósito.
  // Aquecimento SÓ ocioso, um catálogo por vez com pausa longa: aquecer
  // na subida junto do tráfego real derrubou a instância 2x (503/OOM).
  // Aqui cada passo só roda sem build/upstream ativo e com memória
  // folgada; sob carga ele simplesmente pula o passo.
  const selfUrl = process.env.RENDER_EXTERNAL_URL;
  if (selfUrl) {
    setInterval(() => {
      const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Boa_Vista' }).format(new Date()));
      if (hour >= 6 && hour < 23) fetch(`${selfUrl}/manifest.json`, { signal: AbortSignal.timeout(30000) }).catch(() => {});
    }, 10 * 60 * 1000).unref?.();

    const warmRows = manifest.catalogs.filter(c => !(c.extra || []).some(e => e.name === 'search'));
    // Primeira página de todas, depois a segunda (skip=100): rolar na TV
    // encontra a página seguinte já no cache da origem.
    const warmList = [...warmRows.map(c => ({ ...c, warmSkip: undefined })),
      ...warmRows.map(c => ({ ...c, warmSkip: String(PAGE_SIZE) }))];
    let warmIndex = 0;
    let warming = false;
    const warmTimer = setInterval(async () => {
      if (warming || buildsActive > 0 || upstreamActive > 0) return;
      if (process.memoryUsage().rss > 320 * 1024 * 1024) return;
      const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Boa_Vista' }).format(new Date()));
      if (hour < 6 || hour >= 23) return;
      const target = warmList[warmIndex++ % warmList.length];
      warming = true;
      try { await catalogBody(target.type, target.id, target.warmSkip, selfUrl.replace(/\/$/, '')); }
      catch { /* próximo passo tenta outra fileira */ }
      finally { warming = false; }
    }, 8 * 1000);
    warmTimer.unref?.();
  }
}
