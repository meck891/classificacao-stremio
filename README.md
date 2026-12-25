# Classificação Indicativa Brasil — addon para Stremio

Addon de catálogo e metadados para Stremio/Nuvio que mostra, no topo da
descrição de filmes e séries, a classificação indicativa brasileira com o
máximo de detalhe disponível em fontes legítimas, além de 39 fileiras na
versão pública: filmes e séries por idade em fileiras separadas por faixa
exata (Livre, 10, 12, 14, 16 e 18 anos, sem mistura), com selo
no pôster; dublado para família (até 12 anos), filmes curtinhos que cabem
no seu tempo (até 90 min) e estreias recentes no Brasil; uma fileira de
filmes por gênero em coletâneas (55 temas,
clicou no tema, abre até 100 filmes); uma fileira de coleções com 49
sagas completas (clicou na saga, abre a coletânea toda em ordem de
lançamento); novelas da Globo, do SBT e da Record em fileiras separadas
e organizadas por ano (a Malhação separada por ano dentro da Globo), e
novelas estrangeiras dubladas, com 193 novelas mexicanas, turcas,
coreanas e latinas famosas no Brasil; Sessão da Tarde e Cinema em Casa reorganizados em 25/12/2026, com os
clássicos de cada programa em acervo amplo (centenas de títulos, campeões
de reprise primeiro, sem duplicar entre as duas); e Domínio Público no
Pluto TV/YouTube, só com títulos cuja oferta gratuita no Brasil é
confirmada no TMDB/JustWatch (catálogo de plataforma muda);
clássicos dos anos 70, 80, 90 e 2000 em fileiras separadas por década;
dublado PT-BR e anime dublado PT-BR (filmes e séries); cinema brasileiro, séries finalizadas e
baseado em fatos reais (filmes e séries); uma fileira de datas especiais
que muda com a época do ano; e busca com selo de classificação no
pôster.

> Este addon é apenas um catálogo: não contém, não hospeda e não transmite
> filmes ou séries. As fontes de reprodução vêm dos outros addons que você
> já tem instalados.

- **Faixa etária brasileira** (Livre, 6, 10, 12, 14, 16 ou 18 anos), buscada
  no TMDB pelo ID IMDb.
- **Motivo oficial (descritores de conteúdo)** do Ministério da Justiça,
  quando a fonte consultada fornece os descritores para o título.
- **Explicação detalhada da faixa**: o que aquela idade pode conter de
  violência, sexo/nudez e drogas, resumida dos critérios oficiais da
  Classificação Indicativa. É a explicação da faixa em geral, não o motivo
  específico da obra.
- **Temas de conteúdo traduzidos**: etiquetas de conteúdo da comunidade do
  TMDB (violência, nudez, uso de drogas, palavrões etc.) filtradas e
  traduzidas para português. São etiquetas da comunidade, não o motivo
  oficial.
- **Selo duplo no pôster**: idade no canto e selo **DUB** quando o título
  tem o sinal de dublagem PT-BR (streaming no Brasil + tradução PT-BR
  cadastrada no TMDB). É um sinal, não garantia de faixa de áudio dublada.
- **Vale a pena?**: veredito rápido derivado só de nota/votos do TMDB,
  duração ou temporadas e faixa brasileira — sem inventar qualidade.
- **Veredito família**: uma frase direta sobre ver com crianças ou não,
  derivada só da faixa brasileira e dos temas de conteúdo — sem inventar
  cena nem motivo.
- **Onde assistir no Brasil**: streaming, aluguel e compra disponíveis no
  país (dados TMDB/JustWatch, que podem mudar nas plataformas), mais nota
  do TMDB, duração e temporadas na ficha rápida.
- **Link do Guia para Pais do IMDb** daquele título, onde as cenas são
  descritas uma a uma (em inglês).

## Limites honestos

- Descrição cena a cena dentro do addon não é possível: quem tem esse nível
  de detalhe (Guia para Pais do IMDb, Common Sense Media) não libera acesso
  automático a outros programas. Por isso o addon entrega o link direto.
- O TMDB informa a faixa brasileira, mas nem sempre os descritores oficiais.
  Quando eles não vêm na fonte, o addon não inventa motivo: mostra a faixa,
  a explicação dela e os temas de conteúdo.
- Outros addons, inclusive o Cinemeta, podem ser priorizados pelo Stremio:
  instalar este addon não garante que a descrição dele seja a exibida.
  Confira a ordem dos addons no aplicativo.
- O servidor mantém uma contagem anônima de acessos e de usuários únicos
  por dia (fuso America/Boa_Vista) em `/stats.json`, só com totais
  agregados: nenhum IP, user-agent ou dado pessoal é guardado ou exposto
  (o IP vira um hash irreversível com salt que gira todo dia, apagado na
  virada do dia). A contagem fica na memória do servidor, zera em
  reinício/deploy e subconta, porque respostas do cache não chegam ao
  servidor.

## Configuração sem cadastro

Na instalação, o Stremio e o Nuvio mostram o botão **Configurar** ao lado
de Instalar (a instalação direta continua liberada). Ele abre
https://classificacao-stremio.pages.dev/publico/configure
(versão completa: https://classificacao-stremio.pages.dev/configure):
esconder/reordenar fileiras, idade máxima, só dublado, nota mínima, ocultar
terror e ordenação dos títulos. Quem já tem o addon instalado abre o
Configurar, muda o que quiser e clica em **Salvar** — a nova configuração
substitui a atual, sem desinstalar antes e sem perder nada (na primeira vez,
Salvar também instala). Sem conta — as escolhas vão no próprio link
do manifest e nada fica guardado no servidor. A busca também entende ator,
diretor, saga e ID IMDb/TMDB colado.

## Como instalar

1. Copie o link do addon (endereço principal, com cache na Cloudflare):
   - Versão pública: `https://classificacao-stremio.pages.dev/publico/manifest.json`
   - Versão completa (18+): `https://classificacao-stremio.pages.dev/manifest.json`

   > Os endereços no Render (`classificacao-stremio.onrender.com`) e na
   > Vercel (`classificacao-stremio.vercel.app`) são reserva e podem ficar
   > lentos ou pausar por limite do plano gratuito. Se você instalou por
   > um deles, reinstale por um dos links acima.
2. No Stremio ou no Nuvio, abra a área de addons e escolha instalar por
   link/URL.
3. Cole o link copiado e confirme a instalação.
4. Deixe este addon no topo da lista de addons, para a classificação
   aparecer na página dos filmes e séries. No Nuvio, ative também a opção
   de preferir os metadados de addon externo nas configurações da página
   de detalhes.
5. Feche e reabra o aplicativo. As fileiras do catálogo aparecem na tela
   inicial.

Não precisa de conta, senha nem configuração: é só instalar e usar.

### Para desenvolvedores

Quem quiser rodar uma cópia própria precisa de uma chave de API do TMDB
(https://www.themoviedb.org/settings/api), configurada na variável de
ambiente `TMDB_API_KEY` do servidor — nunca no código. Localmente
(Node.js 20+): `TMDB_API_KEY=sua-chave npm start`, e `npm test` para os
testes. Se alguma chave antiga foi exposta no histórico público de um
repositório, revogue-a no TMDB e gere uma nova.

## Apoie o projeto

Este addon é gratuito e vai continuar sendo. Ele é mantido nas horas
vagas, e os custos de servidor e das consultas de dados saem do meu bolso.

Se ele te ajudou a escolher um filme em família, a saber a idade certa
para as crianças ou a reencontrar uma novela antiga, considere apoiar com
qualquer valor via Pix. Não é pagamento pelo addon — é só um café para
quem mantém ele no ar.

**Chave Pix:** `a51dea70-8237-4f3a-9ac3-d040fda78770`

E se tiver uma ideia de fileira nova, uma novela que faltou ou qualquer
sugestão de melhoria, abra uma issue aqui no repositório — estou aberto a
sugestões e leio todas. Várias fileiras daqui nasceram de pedidos assim.

Obrigado por usar e por compartilhar com quem possa gostar.
