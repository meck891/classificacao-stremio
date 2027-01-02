// Classificação Indicativa Brasil — cache na frente do Render (Cloudflare Pages Functions).
//
// Por que Pages e não Worker solto: a Cache API é no-op em *.workers.dev
// (X-Cache sempre MISS, confirmado ao vivo em 2026-12-21); em Pages
// Functions ela funciona também no domínio gratuito *.pages.dev
// (docs Cloudflare Workers > Cache). Mesma lógica de
// cloudflare-worker/worker.js — manter os dois em sincronia.
//
//
// Classificação Indicativa Brasil — cache na frente do Render (Cloudflare Worker, plano free).
//
// O addon roda no Render gratuito (instância única, sem CDN): a home pede
// dezenas de fileiras + pôsteres em paralelo e a instância satura. Este
// Worker guarda as respostas prontas no cache da Cloudflare e responde por
// ele; o Render só é acionado quando o cache vence.
//
// Regras:
// - manifest: SEM cache (sempre origem; cópia guardada só como fallback se a origem cair)
// - catálogo: fresco por 12h, velho por até 7 dias
// - busca: fresco por 1h, velho por até 1 dia
// - meta: fresco por 3 dias, velho por até 7 dias
// - pôster/thumbnail/logo: 30 dias (URL determinística, immutable)
// - erro (não-200) e catálogo vazio NUNCA entram no cache
// - /stats.json passa direto, sem cache
// - URLs de pôster/logo dentro do JSON são reescritas para o domínio do
//   Worker, senão o app buscaria as imagens direto no Render e furaria o cache

const ORIGIN = 'https://classificacao-stremio.onrender.com';
// Endereços antigos que podem aparecer dentro do JSON (logo/background).
const REWRITE_FROM = [ORIGIN, 'https://classificacao-stremio.vercel.app'];

const RULES = [
  { test: p => p.endsWith('/manifest.json') || p === '/' || p === '/publico' || p === '/publico/' || p.endsWith('/configure'),
    fresh: 0, stale: 86400, bypass: true, client: 'public, max-age=0, must-revalidate' },
  { test: p => p.includes('/search='),
    fresh: 3600, stale: 86400, client: 'public, max-age=0, must-revalidate' },
  // Coleções muda com Top da Semana e sagas automáticas, e correção
  // nela precisa chegar rápido (29/12: cópia de antes da correção de
  // duplicadas ficou servindo na borda): fresco só 10min, igual ao Top.
  { test: p => p.includes('/catalog/') && p.includes('colecoes'),
    fresh: 600, stale: 604800, client: 'public, max-age=0, must-revalidate' },
  { test: p => p.includes('/catalog/'),
    // Fresco 1h (era 12h): cópia antiga serve na hora e revalida em
    // segundo plano, então correção de página/formato chega no mesmo dia
    // sem esperar meio dia; a origem segura o build no cache dela (3h).
    fresh: 3600, stale: 604800, client: 'public, max-age=0, must-revalidate' },
  // Top da Semana muda conforme o pessoal abre: fresco só 10min.
  { test: p => p.includes('colecao3%3Atop-semana') || p.includes('colecao3:top-semana'),
    fresh: 600, stale: 86400, client: 'public, max-age=0, must-revalidate' },
  // Aleatório embaralha a cada abertura: sem cache na borda.
  { test: p => p.includes('colecao3%3Aaleatorio') || p.includes('colecao3:aleatorio'),
    fresh: 0, stale: 86400, bypass: true, client: 'public, max-age=0, must-revalidate' },
  // Sai em breve muda com o calendário: fresco só 1h.
  { test: p => p.includes('colecao3%3Asai-em-breve') || p.includes('colecao3:sai-em-breve'),
    fresh: 3600, stale: 86400, client: 'public, max-age=0, must-revalidate' },
  { test: p => p.includes('/meta/'),
    fresh: 259200, stale: 604800, client: 'public, max-age=3600, s-maxage=259200, stale-while-revalidate=604800' },
  { test: p => p.startsWith('/poster/') || p.startsWith('/thumb/') || p.startsWith('/thumb2/') || p === '/logo.svg',
    fresh: 2592000, stale: 2592000, client: 'public, max-age=2592000, s-maxage=2592000, immutable' },
];

function ruleFor(pathname) {
  return RULES.find(r => r.test(pathname)) || null;
}

function corsHeaders(headers) {
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type');
  return headers;
}

// Headers pra origem. O X-Client-IP leva o IP de quem acessou
// (CF-Connecting-IP): sem ele a origem só enxerga IPs da Cloudflare e a
// contagem anônima de usuários únicos do /stats.json fica errada. A origem
// usa o IP só pra gerar o hash do dia; nada é guardado.
function originHeaders(request) {
  const headers = {
    'Accept': request.headers.get('Accept') || '*/*',
    'User-Agent': request.headers.get('User-Agent') || 'cloudflare-worker-cache',
  };
  const clientIp = request.headers.get('CF-Connecting-IP');
  if (clientIp) headers['X-Client-IP'] = clientIp;
  return headers;
}

// Busca no Render e prepara a resposta para guardar/servir.
// Retorna null quando não deve cachear (erro ou catálogo vazio).
async function fetchFromOrigin(request, url, rule) {
  const originUrl = ORIGIN + url.pathname + url.search;
  const res = await fetch(originUrl, {
    method: 'GET',
    headers: originHeaders(request),
  });
  if (res.status !== 200) return { response: res, cacheable: false };

  const contentType = res.headers.get('Content-Type') || '';
  const headers = new Headers();
  if (contentType) headers.set('Content-Type', contentType);
  corsHeaders(headers);
  headers.set('Cache-Control', rule.client);
  headers.set('X-Worker-Cached-At', String(Date.now()));

  if (contentType.includes('application/json')) {
    let text = await res.text();
    // Catálogo vazio não cacheia: pode ser o Render acordando ou TMDB fora.
    try {
      const data = JSON.parse(text);
      if (Array.isArray(data.metas) && data.metas.length === 0) {
        return { response: new Response(text, { status: 200, headers }), cacheable: false };
      }
    } catch { /* JSON inválido: serve como veio, sem cachear */ 
      return { response: new Response(text, { status: 200, headers }), cacheable: false };
    }
    for (const from of REWRITE_FROM) text = text.split(from).join(url.origin);
    return { response: new Response(text, { status: 200, headers }), cacheable: true };
  }

  const body = await res.arrayBuffer();
  if (body.byteLength === 0) {
    return { response: new Response(body, { status: 200, headers }), cacheable: false };
  }
  return { response: new Response(body, { status: 200, headers }), cacheable: true };
}

// Cópia para guardar: max-age longo para a Cache API não descartar a entrada
// antes do fim da janela "velho" — quem controla frescor é o X-Worker-Cached-At.
function storeCopy(response, rule) {
  const copy = new Response(response.clone().body, response);
  copy.headers.set('Cache-Control', `public, max-age=${rule.stale}`);
  return copy;
}

async function handle(request, ctx) {
  const url = new URL(request.url);

  // Top da Semana: abertura de título conta mesmo quando a meta vem do
  // cache da borda — ping leve pra origem, sem atrasar a resposta.
  const openMatch = url.pathname.match(/^\/(publico\/)?(?:c\/[^/]+\/)?meta\/(movie|series)\/(tt\d+)\.json$/);
  if (openMatch && request.method === 'GET') {
    ctx.waitUntil(fetch(`${ORIGIN}/open/${openMatch[2]}/${openMatch[3]}${openMatch[1] ? '?public=1' : ''}`, {
      headers: originHeaders(request)
    }).catch(() => {}));
  }

  // Medição de clique por fileira (v4.53.0): o /meta não diz de qual
  // fileira o título saiu, então a borda avisa só interação DELIBERADA —
  // rolar a fileira (skip>0), buscar, abrir coletânea — e a origem
  // atribui a abertura seguinte do mesmo usuário anônimo a essa fileira.
  // Home carregando fileira (skip=0/sem extra) NÃO pinga: é automático
  // e era o ruído que achatava o ranking. Sem IP guardado: o
  // X-Client-IP vai como nos outros pings e a origem só faz o hash do dia.
  if (request.method === 'GET') {
    const pingRow = (type, id, isPublic, kind) => ctx.waitUntil(
      fetch(`${ORIGIN}/row/${type}/${id}?kind=${kind}${isPublic ? '&public=1' : ''}`, {
        headers: originHeaders(request)
      }).catch(() => {}));
    const catalogPing = url.pathname.match(/^\/(publico\/)?(?:c\/[^/]+\/)?catalog\/(movie|series)\/([\w-]+)\/(skip|search)=([^/]+)\.json$/);
    if (catalogPing && (catalogPing[4] === 'search' || Number(catalogPing[5]) > 0)) {
      pingRow(catalogPing[2], catalogPing[3], Boolean(catalogPing[1]), catalogPing[4]);
    }
    const coletaneaPing = url.pathname.match(/^\/(publico\/)?(?:c\/[^/]+\/)?meta\/series\/(colecao|genero)[23]?(?::|%3A)[\w-]+\.json$/i);
    if (coletaneaPing) {
      pingRow('series',
        coletaneaPing[2].toLowerCase() === 'genero' ? 'classificacao-generos-v4' : 'classificacao-colecoes-v3',
        Boolean(coletaneaPing[1]), 'coletanea');
    }
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(new Headers()) });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return fetch(ORIGIN + url.pathname + url.search, request);
  }

  const rule = ruleFor(url.pathname);
  if (!rule || url.pathname === '/stats.json') {
    // Sem regra de cache: passa direto, só garantindo CORS.
    const res = await fetch(ORIGIN + url.pathname + url.search, {
      headers: originHeaders(request),
    });
    const headers = corsHeaders(new Headers(res.headers));
    if (url.pathname === '/stats.json') headers.set('Cache-Control', 'no-store');
    return new Response(res.body, { status: res.status, headers });
  }

  const cache = caches.default;
  // v4.49.0: ordem por intensidade do tema nas eróticas — chave interna
  // nova pras cópias com a ordem antiga (popularidade) não servirem.
  const cacheSuffix = url.pathname.includes('/catalog/') && url.pathname.includes('erotic')
    ? (url.search ? '&' : '?') + 'ord=intensidade4' : '';
  const cacheKey = new Request(url.origin + url.pathname + url.search + cacheSuffix, { method: 'GET' });
  // Fileira removida em 2026-12-25: apaga a cópia guardada e responde 404,
  // para o cache de catálogo (12h) não continuar servindo a fileira antiga.
  if (url.pathname.includes('classificacao-dominio-publico-pluto-youtube')) {
    await cache.delete(cacheKey);
    return new Response(JSON.stringify({ error: 'Rota não encontrada' }), {
      status: 404,
      headers: corsHeaders(new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })),
    });
  }
  const cached = await cache.match(cacheKey);

  if (cached && !rule.bypass) {
    const cachedAt = Number(cached.headers.get('X-Worker-Cached-At') || 0);
    const ageSeconds = (Date.now() - cachedAt) / 1000;
    if (ageSeconds < rule.fresh) {
      const hit = new Response(cached.body, cached);
      hit.headers.set('Cache-Control', rule.client);
      hit.headers.set('X-Cache', 'HIT');
      return hit;
    }
    if (ageSeconds < rule.stale) {
      // Serve o velho na hora e revalida em segundo plano.
      ctx.waitUntil((async () => {
        try {
          const { response, cacheable } = await fetchFromOrigin(request, url, rule);
          if (cacheable) await cache.put(cacheKey, storeCopy(response, rule));
        } catch { /* mantém o velho */ }
      })());
      const stale = new Response(cached.body, cached);
      stale.headers.set('Cache-Control', rule.client);
      stale.headers.set('X-Cache', 'STALE');
      return stale;
    }
  }

  try {
    let { response, cacheable } = await fetchFromOrigin(request, url, rule);
    // Sem cópia guardada e origem reiniciando (503): uma nova tentativa
    // curta salva a primeira abertura na região do usuário (TV 2026-12-23).
    if (response.status >= 500 && !cached) {
      await new Promise(r => setTimeout(r, 2500));
      ({ response, cacheable } = await fetchFromOrigin(request, url, rule));
    }
    // Origem reiniciando/dormindo responde 503 (não lança exceção): sem
    // isto o 503 vazava pro app mesmo com cópia guardada do manifest.
    if (response.status >= 500 && cached) {
      const stale = new Response(cached.body, cached);
      stale.headers.set('Cache-Control', rule.client);
      stale.headers.set('X-Cache', 'STALE-ERROR');
      return stale;
    }
    if (cacheable) ctx.waitUntil(cache.put(cacheKey, storeCopy(response, rule)));
    const out = new Response(response.body, response);
    out.headers.set('X-Cache', cacheable ? 'MISS' : 'BYPASS');
    return out;
  } catch (err) {
    // Render fora do ar: se tiver qualquer cópia guardada, serve ela.
    if (cached) {
      const stale = new Response(cached.body, cached);
      stale.headers.set('Cache-Control', rule.client);
      stale.headers.set('X-Cache', 'STALE-ERROR');
      return stale;
    }
    return new Response(JSON.stringify({ error: 'Addon temporariamente indisponível' }), {
      status: 502,
      headers: corsHeaders(new Headers({ 'Content-Type': 'application/json' })),
    });
  }
}

export { handle };
