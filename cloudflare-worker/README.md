# Cache na frente do Render (Cloudflare Worker)

> **Aviso (21/12/2026):** este Worker em `*.workers.dev` responde, mas a
> Cache API é no-op nesse domínio (`X-Cache` sempre `MISS`). O caminho
> oficial agora é o Pages: ver `../cloudflare-pages/README.md`. Este arquivo
> fica só como referência da lógica.

O addon roda no Render gratuito, que satura quando a home pede dezenas de
fileiras e pôsteres em paralelo. Este Worker (plano free da Cloudflare)
guarda as respostas prontas e responde por elas; o Render só é acionado
quando o cache vence.

- manifest fresco por 1h · catálogo 12h · meta 3 dias · pôster 30 dias
- vencido continua sendo servido enquanto revalida em segundo plano
- erro e catálogo vazio nunca entram no cache
- URLs de pôster/logo são reescritas para o domínio do Worker

## Como publicar (celular)

1. Criar conta gratuita em dash.cloudflare.com (sem cartão).
2. Menu **Workers & Pages** → **Create** → **Create Worker**.
3. Dar um nome (ex.: `classificacao-indicativa`) → **Deploy**.
4. **Edit code**: apagar o código de exemplo, colar o conteúdo de
   `worker.js` inteiro → **Deploy**.
5. O endereço fica `https://<nome>.<sua-conta>.workers.dev` — os links do
   addon passam a ser `<endereço>/manifest.json` (completo) e
   `<endereço>/publico/manifest.json` (público).

Limite do plano free: 100 mil pedidos/dia — bem acima do uso atual do addon.
