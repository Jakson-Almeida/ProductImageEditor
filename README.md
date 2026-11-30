<p align="center">
  <img src="public/logo.svg" alt="AI Studio" width="264">
</p>

# AI Studio

Editor de imagens com IA, feito em React. A interface lembra a de um editor tradicional (menus, ferramentas à esquerda, painéis à direita), mas o trabalho é feito por modelos de imagem: você gera uma imagem a partir de um texto, altera a imagem inteira ou só a região que selecionou.

Os modelos de geração/edição são acessados pela [OpenRouter](https://openrouter.ai). A remoção de fundo usa a [Replicate](https://replicate.com) (`lucataco/remove-bg`).

![Tela do AI Studio](docs/screenshot.png)

## Recursos

- **Gerar do zero**: escreva um prompt e escolha modelo, proporção, resolução e qualidade.
- **Editar com IA**: descreva a alteração; sem seleção, a IA altera a imagem inteira.
- **Editar só uma região**: selecione com retângulo, laço ou pincel. O resultado é recomposto sobre a imagem original, então os pixels fora da seleção ficam idênticos.
- **Imagens de referência**: cole (`Ctrl+V`) ou arraste imagens para o prompt, inclusive estados do Histórico, para a IA usar um produto, um logo ou um estilo. O limite segue o modelo escolhido.
- **Remover fundo**: via Replicate (`lucataco/remove-bg`), na imagem inteira ou só na seleção. O resultado pode ir para a imagem principal ou para uma **camada** sobreposta, que você move com a ferramenta Mão sem alterar o fundo.
- **Ampliar imagem (upscale)**: via Replicate (`nightmareai/real-esrgan`), com fator à escolha (2×, 3×, 4× ou personalizado até 10×) e opção de melhorar rostos.
- **Histórico de edições**: cada imagem aberta, gerada ou editada vira um estado. `Ctrl+Z` desfaz, `Ctrl+Y` (ou `Ctrl+Shift+Z`) refaz, e o painel Histórico permite pular para qualquer estado.
- **Salvamento automático**: o projeto é gravado no navegador a cada alteração e reaberto na próxima visita.
- **Arquivo de projeto** (`.aistudio`): salvar, salvar como e abrir, com todo o histórico e a seleção.
- **Exportação**: PNG, JPEG ou WebP, com qualidade, dimensões e cor de fundo.
- **Configurações**: escolha quais modelos aparecem no editor, veja capacidades e preços de cada um e acompanhe tokens e custo por geração.

## Como rodar

Requisitos: [Node.js](https://nodejs.org) 20 ou mais recente e uma chave da OpenRouter com créditos.

```bash
git clone https://github.com/Jakson-Almeida/ProductImageEditor.git
cd ProductImageEditor
npm install
```

Crie o arquivo `.env` na raiz do projeto (há um modelo em `.env.example`) com a sua chave:

```
OPEN_ROUTER_API_KEY=sk-or-v1-...
REPLICATE_API_KEY=r8_...
```

`REPLICATE_API_KEY` é opcional: sem ela, a geração pela OpenRouter continua funcionando; só a remoção de fundo fica indisponível.

Inicie em modo de desenvolvimento:

```bash
npm run dev
```

Abra <http://127.0.0.1:5180>. O comando sobe a interface (Vite, porta 5180) e o servidor local da API (porta 8787). A porta 5180 é fixa de propósito: a 5173, padrão do Vite, fica ocupada com facilidade por outro projeto.

Para usar a versão compilada, com tudo servido pelo mesmo servidor:

```bash
npm run build
npm start
```

Nesse caso, abra <http://127.0.0.1:8787>.

| Variável do `.env` | Padrão | Para que serve |
| --- | --- | --- |
| `OPEN_ROUTER_API_KEY` | (obrigatória) | Chave da OpenRouter. `OPENROUTER_API_KEY` também é aceita. |
| `PORT` | `8787` | Porta do servidor local. |
| `HOST` | `127.0.0.1` | Endereço em que o servidor escuta. |

## Como usar

1. **Comece com uma imagem.** Abra um arquivo (`Ctrl+O`), arraste-o para a área de trabalho, cole com `Ctrl+V` ou gere uma imagem em **Imagem > Gerar imagem do zero** (`Ctrl+G`).
2. **Selecione uma região, se quiser.** Use o retângulo (`M`), o laço (`L`) ou o pincel de seleção (`B`). `Shift` soma à seleção, `Alt` subtrai e a borracha (`E`) apaga partes dela.
3. **Descreva a alteração** no painel **Edição com IA** e clique em **Gerar** (`Ctrl+Enter`). Com seleção, só a região muda; sem seleção, a imagem inteira.
   Para guiar a IA com outras imagens, cole-as (`Ctrl+V`) no prompt, arraste-as até ele (arquivos ou itens do Histórico) ou use o botão de imagem abaixo do texto. Elas aparecem numeradas e podem ser citadas no prompt como "referência 1", "referência 2"... Cada modelo aceita um número máximo de imagens por pedido. A imagem aberta e, na edição de região, a guia da seleção ocupam vagas desse total. Se houver referências demais, as excedentes ficam marcadas em vermelho e o botão Gerar fica bloqueado até você removê-las ou trocar de modelo. As referências ficam só na memória: não entram no projeto nem no histórico.
4. **Ajuste o modelo e as opções** no botão ao lado de Gerar: modelo, resolução, qualidade e a suavização da borda da região.
5. **Navegue pelo histórico** com `Ctrl+Z` e `Ctrl+Y`, ou clicando em um estado no painel Histórico.
6. **Salve ou exporte.** `Ctrl+S` grava o projeto em um arquivo `.aistudio`; `Ctrl+E` exporta a imagem atual.

Todos os atalhos estão em **Ajuda > Atalhos de teclado**.

## Modelos de IA

A lista de modelos vem da API de imagens da OpenRouter, e cada modelo informa quais parâmetros aceita. O editor só envia os parâmetros que o modelo escolhido declara aceitar.

Estes modelos vêm habilitados. Foram escolhidos em novembro de 2026, com base no ranking de uso da OpenRouter, na capacidade de edição e no custo:

| Modelo | Indicado para | Preço da imagem gerada |
| --- | --- | --- |
| Nano Banana 2.1 (`google/gemini-nano-banana-2.1`) | Padrão do editor. Edição por região e geração geral, até 4K. | US$ 30 por milhão de tokens |
| GPT Image 2.6 Sunburst (`openai/gpt-image-2.6-sunburst`) | Detalhes finos e texto dentro da imagem. | US$ 30 por milhão de tokens |
| Seedream 5.5 (`bytedance-seed/seedream-5-5`) | Geração e edição com custo fixo por imagem. | US$ 0,02 por imagem (US$ 0,035 em alta resolução) |
| Seedream 5.0 Flash (`bytedance-seed/seedream-5-0-flash`) | O mais barato e rápido; bom para testar ideias. | US$ 0,018 por imagem |
| FLUX 3 Image (`black-forest-labs/flux-3-image`) | Modelo principal da Black Forest Labs, com edição por várias referências. | de US$ 0,041 a US$ 0,607 por imagem, conforme a resolução |
| Nano Banana Pro (`google/gemini-3-pro-image`) | O modelo mais avançado do Google, para composições complexas. | US$ 120 por milhão de tokens |

Em **Editar > Configurações** (`Ctrl+,`) você habilita qualquer outro modelo do catálogo, escolhe os padrões para gerar e para editar e vê o preço atual de cada um. Os preços mudam; o editor sempre mostra o valor informado pela OpenRouter.

A resolução "Automática" acompanha o tamanho do documento e nunca passa de 2K. Em alguns modelos, 4K custa bem mais; escolha essa resolução só quando precisar.

### Custos

- Cada geração concluída é cobrada pela OpenRouter. Gerações que falham ou são canceladas não são cobradas.
- A aba **Uso e custos** das configurações mostra o gasto da chave (hoje, no mês e no total, além do limite restante) e o registro local de cada geração, com tokens e custo.
- O valor ao lado da engrenagem, no topo, é a soma das gerações feitas neste navegador.

### Como funciona a edição por região

1. O editor envia a imagem e uma segunda cópia com a região destacada, junto com a instrução de alterar só aquela área.
2. O resultado é redimensionado para o tamanho do documento.
3. O resultado é misturado à imagem original usando a seleção como máscara, com uma transição suave para dentro da borda. Fora da seleção, nenhum pixel muda.

As imagens enviadas são reduzidas para no máximo 2048 px no lado maior.

## Projeto e arquivos

- O **salvamento automático** usa o IndexedDB do navegador. Ele vale para aquele navegador e aquele endereço; limpar os dados do site apaga o projeto.
- O **arquivo `.aistudio`** é um zip com `manifest.json`, as imagens de cada estado do histórico e a máscara de seleção. Guarde-o para levar o projeto a outro computador ou navegador.
- O histórico guarda até 50 estados por projeto.

## Privacidade e segurança

- A chave da OpenRouter fica só no servidor local (arquivo `.env`, que não entra no git). Ela nunca é enviada ao navegador.
- O servidor escuta apenas em `127.0.0.1` e recusa chamadas vindas de páginas de outros sites.
- As imagens e os prompts são enviados à OpenRouter e ao provedor do modelo escolhido para a geração.

## Desenvolvimento

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Interface e servidor da API com recarga automática. |
| `npm run build` | Verifica os tipos e gera a versão de produção em `dist/`. |
| `npm start` | Servidor da API; também serve `dist/` quando existe. |
| `npm test` | Testes unitários (Vitest). |
| `npm run lint` | ESLint. |
| `npm run typecheck` | Verificação de tipos. |

Organização do código:

```
server/           Proxy da OpenRouter (Express)
src/actions/      Operações do editor: documento, seleção, IA, projeto
src/canvas/       Desenho da área de trabalho e gestos de seleção
src/components/   Interface (React)
src/lib/          Funções de apoio: máscara, composição, arquivo de projeto, exportação, API
src/store/        Estado (Zustand): editor, histórico, modelos, configurações, uso
public/           Logo e favicon
```

Rotas do servidor local:

| Rota | Função |
| --- | --- |
| `GET /api/health` | Informa se as chaves OpenRouter e Replicate estão configuradas. |
| `GET /api/models` | Catálogo de modelos de imagem. |
| `GET /api/models/:autor/:modelo/endpoints` | Provedores e preços de um modelo. |
| `POST /api/images` | Gera ou edita uma imagem. |
| `POST /api/replicate/remove-bg` | Remove o fundo (Replicate, `lucataco/remove-bg`). |
| `POST /api/replicate/upscale` | Amplia a imagem (Replicate, `nightmareai/real-esrgan`). |
| `GET /api/key` | Uso e limite da chave. |

## Limitações desta versão

- O documento tem uma única camada; não há pintura, texto nem ajustes de cor manuais.
- A seleção não entra no histórico: `Ctrl+Z` desfaz alterações na imagem, não na seleção.
- Na edição por região, o resultado depende de o modelo manter o enquadramento da imagem. Se o modelo mover o conteúdo, a emenda pode aparecer; nesse caso, tente de novo ou use outro modelo.
- Depois de reabrir o navegador, o primeiro `Ctrl+S` pede o local do arquivo de novo.
