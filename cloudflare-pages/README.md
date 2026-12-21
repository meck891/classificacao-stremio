# Cache na frente do Render (Cloudflare Pages Functions)

O addon roda no Render gratuito, que satura quando a home pede dezenas de
fileiras e pôsteres em paralelo. Esta Function (plano free da Cloudflare)
guarda as respostas prontas no cache da Cloudflare e responde por elas; o
Render só é acionado quando o cache vence.

## Por que Pages, e não o Worker solto

A primeira tentativa foi um Worker em `*.workers.dev`
(`cloudflare-worker/worker.js`). Ele respondia, mas o cache nunca guardava:
`X-Cache` sempre `MISS`. Motivo, segundo a documentação da Cloudflare
(Workers → Cache): operações da Cache API **não têm efeito** em
`*.workers.dev` — só funcionam em domínio próprio **ou** em Pages
Functions, inclusive no domínio gratuito `*.pages.dev`. Por isso o mesmo
código roda aqui como Pages Function, sem precisar comprar domínio.

Alternativa avaliada e descartada: Workers KV. O free dá 1.000 escritas/dia;
uma home pede centenas de pôsteres e os títulos únicos passam de mil fácil,
então o limite estouraria no mesmo dia e o cache pararia de gravar.

- manifest fresco por 1h · catálogo 12h · meta 3 dias · pôster 30 dias
- vencido continua sendo servido enquanto revalida em segundo plano
- erro e catálogo vazio nunca entram no cache
- URLs de pôster/logo são reescritas para o domínio do Pages

## Como publicar (celular, uma vez só)

1. dash.cloudflare.com → menu **Workers & Pages** (Computação).
2. **Create** (Criar) → aba **Pages** → **Connect to Git** / Import an
   existing Git repository.
3. Conectar o GitHub e escolher o repositório
   `meck891/classificacao-stremio` → **Begin setup**.
4. Na tela de build, preencher exatamente:
   - **Project name:** `classificacao-indicativa`
   - **Production branch:** `main`
   - **Framework preset:** None (nenhum)
   - **Build command:** `exit 0`
   - **Build output directory:** `public`
   - **Root directory (advanced) → Path:** `cloudflare-pages`
5. **Save and Deploy**. No fim aparece o endereço
   `https://classificacao-indicativa.pages.dev` (se o nome estiver ocupado,
   a Cloudflare acrescenta um sufixo — vale o endereço que ela mostrar).

Os links do addon passam a ser `<endereço>/manifest.json` (completo) e
`<endereço>/publico/manifest.json` (público). Depois disso, todo push na
`main` republica o Pages sozinho — nada mais pra colar na mão.

## Como verificar que o cache pegou

Pedir a mesma URL duas vezes seguidas (ex.: `<endereço>/manifest.json`):
a primeira vem `X-Cache: MISS`, a segunda tem que vir `X-Cache: HIT`.
Se continuar `MISS`, o cache não está guardando — não trocar os links
oficiais até o `HIT` aparecer.

Limite do plano free: 100 mil pedidos/dia de Functions — bem acima do uso
atual do addon.
