# Classificação Indicativa Brasil — addon para Stremio

Addon de metadados para Stremio/Nuvio que mostra, no topo da descrição de
filmes e séries, a classificação indicativa brasileira com o máximo de
detalhe disponível em fontes legítimas:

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

## Configuração

1. Obtenha uma chave de API do TMDB em https://www.themoviedb.org/settings/api.
   Use uma chave nova se alguma chave anterior foi exposta no histórico
   público deste repositório — a chave removida do código continua no
   histórico do Git e precisa ser revogada no TMDB.
2. Na Vercel, importe este repositório, configure `TMDB_API_KEY` nas
   variáveis de ambiente (nunca no código) e faça o deploy.
3. Abra `https://SEU-DOMINIO/manifest.json` e instale esse endereço como
   addon no Stremio/Nuvio.
4. Para rodar localmente (Node.js 20+): `TMDB_API_KEY=sua-chave npm start`
   e `npm test` para os testes.

Ao receber dados do Cinemeta, o addon os preserva, incluindo episódios de
séries. Se os episódios de uma série não estiverem disponíveis no Cinemeta,
o addon retorna um erro temporário em vez de apresentar uma série incompleta.
