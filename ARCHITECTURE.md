# Arquitetura & Decisões de Engenharia — KURIO (GreenMint NFT Marketplace)

Este documento detalha a arquitetura técnica, contratos REST e Socket.IO, política de sessão/isolamento, estratégia de cache do TanStack Query, precisão aritmética em ETH (`BigInt`), aderência ao Figma, acessibilidade e análise de performance Lighthouse.

---

## 1. Visão Geral & Organização de Camadas

A aplicação segue uma arquitetura orientada a funcionalidades (*feature-sliced*), mantendo separação rígida entre UI, estado remoto, transporte HTTP/WebSocket, contratos tipados (Zod) e simulação de rede (MSW).

```text
src/
├── main.tsx                    # Bootstrap determinístico: enableMocking() -> bootstrapAuthSession() -> React
├── routes/                     # Roteamento file-based (TanStack Router) + validateSearch + beforeLoad guards
├── features/                   # Domínios funcionais isolados (auth, catalog, nft-detail, favorites, cart, checkout, scenario)
├── components/                 # Shell global (SiteHeader, SiteFooter, OutOfScopeDialog) e primitivos shadcn/ui
├── shared/
│   ├── api/                    # Axios (adapter: 'fetch'), QueryClient, queryKeys, socket-client, socket-transport
│   ├── config/                 # Variáveis de ambiente tipadas e credenciais/avatares de demonstração
│   ├── contracts/              # Schemas Zod compartilhados entre UI, Axios e handlers MSW
│   └── lib/                    # eth-math.ts (BigInt wei) e utilitários
└── mocks/                      # Camada de rede MSW (browser.ts, db.ts, seed.ts, scenarios.ts, ws-hub.ts, handlers/)
```

### Princípio de Zero Mock na UI
- Componentes, hooks, `httpClient` e `realtimeSocket` **não** contêm dados simulados nem atalhos locais.
- Todas as operações REST atravessam o Axios (`adapter: 'fetch'`) e são interceptadas na borda de rede pelo Service Worker do MSW (`public/mockServiceWorker.js`).
- Todos os eventos em tempo real trafegam pelo `socket.io-client` conectado ao interceptor WebSocket do MSW (`ws.link` + `@mswjs/socket.io-binding`).

---

## 2. Contratos REST & Semântica de Erros

Base URL configurável via `VITE_API_BASE_URL` (padrão `/api/v1`). Todos os payloads de entrada e saída são validados com Zod em `src/shared/contracts/`.

### 2.1 Recursos Principais

| Recurso | Método & Rota | Autenticação | Responsabilidade & Contratos |
| :--- | :--- | :--- | :--- |
| **Saúde** | `GET /api/v1/health` | Pública | Verificação de disponibilidade da API simulada. |
| **Sessão & Conta** | `POST /api/v1/auth/register` | Pública | Cadastro com hash determinístico (`hashMockPassword`), criação de carteira inicial e conflito `409` por e-mail/username duplicado. |
| | `POST /api/v1/auth/login` | Pública | Autenticação retornando `SessionResponse` (`user`, `accessToken`, `expiresAt`). |
| | `GET /api/v1/auth/session` | Bearer | Valida token persistido na retomada após `F5`. |
| | `POST /api/v1/auth/logout` | Bearer | Revoga token ativo no banco simulado. |
| **NFTs** | `GET /api/v1/nfts` | Pública | Busca (`q`), filtros combináveis (`categories`, `networks`, `minPrice`, `maxPrice`, `tab`), ordenação (`sort`), paginação (`page`, 9 itens/página) e facetas agregadas. |
| | `GET /api/v1/nfts/:idOrSlug` | Pública | Detalhe completo do NFT por `id` ou `slug` + até 5 itens relacionados; retorna `404` quando inexistente. |
| **Favoritos** | `GET /api/v1/favorites` | Bearer | Lista de `favoriteIds` e `items` do usuário autenticado. |
| | `POST /api/v1/favorites/:nftId` | Bearer | Adiciona NFT aos favoritos (exercita atualização otimista com rollback em erro). |
| | `DELETE /api/v1/favorites/:nftId` | Bearer | Remove NFT dos favoritos. |
| **Carrinho** | `GET /api/v1/cart` | Guest / Bearer | Escopado pelo cabeçalho `X-Guest-Session-Id` ou `Bearer` do usuário autenticado. |
| | `PUT /api/v1/cart/items` | Guest / Bearer | Inclusão/alteração (`mode: 'increment' | 'set'`) validando edição existente e limite de `availableSupply`. |
| | `DELETE /api/v1/cart/items/:nftId/:editionId` | Guest / Bearer | Remoção de edição específica do carrinho. |
| | `POST /api/v1/cart/merge` | Bearer + Guest ID | Mescla automática dos itens do visitante na conta autenticada respeitando teto de estoque. |
| **Cotação** | `POST /api/v1/cart/quote` | Guest / Bearer | Calcula em `BigInt` (`wei`): `subtotalEth`, `discountEth`, `networkFeeEth`, `totalEth`, validade de cupom (`KURIO10`, `GENESIS20`, `EXPIRED50`), `hasPriceChange`, `hasStockConflict` e `quoteHash`. |
| **Pedidos** | `POST /api/v1/orders` | Bearer + `Idempotency-Key` | Revalida cotação ao vivo (`QUOTE_STALE` / `OUT_OF_STOCK` `409`), simula assinatura/recusa/desconexão e garante idempotência (`409 IDEMPOTENCY_CONFLICT` se chave reutilizada com conteúdo distinto). |
| | `GET /api/v1/orders` | Bearer | Lista pedidos do usuário autenticado (nunca expõe pedidos de terceiros). |
| | `GET /api/v1/orders/:orderId` | Bearer | Consulta recibo/estado do pedido; retorna `403` para pedido de outro usuário e `404` se inexistente. |
| **Perfil** | `GET /api/v1/profile` | Bearer | Consulta dados do colecionador autenticado. |
| | `PATCH /api/v1/profile` | Bearer | Atualiza `displayName`, `username`, `email`, `profileBio`, `ensName`, `avatarUrl` (conflito `409` se e-mail/username em uso). |
| | `POST /api/v1/profile/password` | Bearer | Valida senha atual e atualiza hash sem armazenar senha em claro. |
| **Carteiras** | `GET /api/v1/wallets` | Bearer | Lista carteiras do colecionador autenticado. |
| | `POST /api/v1/wallets` | Bearer | Cadastra nova carteira EVM (`0x` + 40 hex) com provedor, rede e opção principal. |
| | `PATCH /api/v1/wallets/:walletId` | Bearer | Edita carteira ou promove a principal (desmarcando a anterior atomicamente). |
| | `DELETE /api/v1/wallets/:walletId` | Bearer | Remove carteira secundária; bloqueia exclusão da última carteira (`422`). |

### 2.2 Controle da Camada MSW (`/__mock/*`)
- `GET /__mock/scenario` & `POST /__mock/scenario`: Lê/atualiza latência, jitter, busca fora de ordem, erro HTTP forçado (`500`/`503` com contador `forceNextErrorCount`), expiração `401` e modo de liquidação (`instant_confirm`, `delayed_confirm`, `delayed_reject`, `timeout_after_create`).
- `POST /__mock/reset`: Restaura integralmente catálogo, usuários, carteiras, carrinhos, pedidos e cenário para o seed determinístico.
- `POST /__mock/mutate-nft`: Altera preço/estoque no banco MSW, incrementa `nft.version` e transmite `nft.updated` via Socket.IO real.
- `POST /__mock/settle-order`: Liquida pedido `pending` para `confirmed` ou `rejected`, incrementa `order.version` e transmite `order.updated`.
- `POST /__mock/emit-event` & `POST /__mock/drop-ws`: Emite eventos arbitrários validados por Zod e simula queda da conexão WebSocket pelo lado do servidor mock (usados para validar deduplicação, rejeição de eventos obsoletos e reconciliação).

### 2.3 Envelope Padrão de Erros (`ApiErrorEnvelopeSchema`)
Todas as falhas retornam:
```json
{
  "code": "QUOTE_STALE",
  "message": "Preço, cupom ou taxas foram atualizados durante o checkout.",
  "fieldErrors": { "email": ["..."] },
  "retryable": false
}
```
Códigos suportados: `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `OUT_OF_STOCK`, `QUOTE_STALE`, `COUPON_INVALID`, `COUPON_EXPIRED`, `WALLET_REJECTED`, `WALLET_DISCONNECTED`, `IDEMPOTENCY_CONFLICT`, `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE`.

---

## 3. Tempo Real (Socket.IO), Transporte Simulado & Reconciliação

### 3.1 Eventos Implementados
- **`nft.updated`** (`NftUpdatedEventSchema`): Carrega `eventId`, `entityId`, `version` monotônica, `occurredAt` e `payload` (`nftId`, `primaryPriceEth`, `editions`, `updatedAt`). Atualiza imediatamente caches `['nfts']` e `['nft-detail']`, invalida `['cart-quote']`, dispara banner acessível (`role="status"` / `role="alert"`) no Carrinho e ativa a trava de cotação desatualizada no Checkout.
- **`order.updated`** (`OrderUpdatedEventSchema`): Carrega `eventId`, `entityId`, `targetUserId`, `version`, `occurredAt` e `payload` (`orderId`, `status`, `txHash`, `explorerUrl`, `failureReason`, `updatedAt`). Atualiza `['orders', userId, orderId]` e, quando `status === 'confirmed'`, invalida carrinho, cotação e catálogo para refletir dedução de estoque e itens comprados.

### 3.2 `RuntimeWebSocketTransport` e Limitações do Ambiente MSW
- A biblioteca `engine.io-client` captura a referência de `globalThis.WebSocket` no momento de avaliação do módulo. Em ambientes com MSW (`ws.link` + `@mswjs/socket.io-binding`), isso pode fazer o cliente usar a classe original antes do interceptor ser ativado (especialmente em testes Vitest ou boot assíncrono).
- **`src/shared/api/socket-transport.ts`** estende a classe base de transporte WebSocket e resolve `globalThis.WebSocket` **preguiçosamente dentro de `createSocket()`**, garantindo que 100% das conexões do `socket.io-client` passem pelo `@mswjs/socket.io-binding`.
- **Limitações documentadas do transporte simulado:**
  1. Em `src/mocks/ws-hub.ts`, WebSockets que não começam com `/socket.io` (como o HMR do Vite em `dev`) são explicitamente repassados via `connection.server.connect()`.
  2. O transporte roda inteiramente na aba/processo local com *heartbeat* Engine.IO v4 (`'2'` → `'3'`) simulado no `ws-hub.ts`; portanto, eventos emitidos em uma aba não são propagados para outra aba distinta do navegador.
  3. O filtro por `targetUserId` em `order.updated` é reforçado tanto no cliente (`RealtimeSocketManager.processIncomingOrderEvent`) quanto na autorização REST.

### 3.3 Deduplicação, Ordenação & Reconexão
1. **Deduplicação (`eventId`):** `RealtimeSocketManager` mantém um histórico limitado (`MAX_EVENT_HISTORY = 500`) de `eventId`s processados; duplicatas são descartadas sem reaplicar efeitos ou notificações.
2. **Proteção contra regressão (`version`):** `entityVersions` registra a última versão conhecida por entidade (semeada inclusive pelas respostas REST de catálogo e detalhe). Eventos com `incoming.version <= knownVersion` são ignorados.
3. **Reconciliação pós-reconexão:** Quando `socket.on('connect')` dispara após uma desconexão prévia (`hasConnectedBefore === true`), `reconcileActiveResources()` invalida `nfts`, `nft-detail`, `cart`, `cart-quote` e `orders` do usuário ativo para sincronizar via REST qualquer mudança perdida enquanto desconectado.

---

## 4. Política de Sessão, Isolamento de Cache & Carrinho

- **Persistência & Retomada:** Sessão autenticada armazenada em `localStorage` (`kurio.auth.session.v1`) e validada no boot (`bootstrapAuthSession` -> `GET /api/v1/auth/session`).
- **Isolamento estrito por usuário:** Todas as `queryKeys` privadas carregam `userId` (`['favorites', userId]`, `['orders', userId]`, `['profile', userId]`, `['wallets', userId]`, `['cart', userId]`). O visitante utiliza `['cart', 'guest']` associado ao cabeçalho `X-Guest-Session-Id`.
- **Limpeza em Logout / Troca de Conta:** `performLogout()` e `finalizeAuthenticatedTransition()` desconectam o socket anterior, limpam `sessionStore`, executam `clearPrivateSessionCache(queryClient)` (`removeQueries` em todos os roots privados e carrinhos não-guest), limpam rascunhos de checkout do usuário anterior e rotacionam o `guestSessionId` no logout.
- **Expiração `401` durante navegação ou checkout:** O interceptor de resposta do Axios em `src/shared/api/http-client.ts` detecta `401` em rotas autenticadas (excluindo mutações de login/registro/logout), limpa o cache privado e redireciona para `/login?reason=session_expired&redirect=<url_atual>`. Rascunhos do formulário de checkout são salvos por `userId` em `sessionStorage` (`checkout-storage.ts`) para retomada transparente após reautenticação.

---

## 5. Estratégia TanStack Query & TanStack Router

- **TanStack Router:** Rotas file-based em `src/routes/` (`__root.tsx`, `index.tsx`, `nfts.$nftId.tsx`, `cart.tsx`, `checkout.tsx`, `orders.$orderId.tsx`, `login.tsx`, `register.tsx`, `profile.tsx`, `wallets.tsx`) com `beforeLoad` guards (`requireAuthenticatedSession`), `notFoundComponent` global e `validateSearch` tipado por Zod para o catálogo (`q`, `categories`, `networks`, `tab`, `minPrice`, `maxPrice`, `sort`, `page`, `clean`).
- **Política de Cache & Retry (`src/shared/api/query-client.ts`):**
  - `staleTime`: `30_000 ms` (30s) | `gcTime`: `300_000 ms` (5min) | `refetchOnWindowFocus`: `false`.
  - `queries.retry`: até 2 novas tentativas (`failureCount < 2`) apenas para falhas transitórias (`5xx` / erro de rede); nunca repete requisições canceladas (`axios.isCancel`) ou erros `400`, `401`, `403`, `404`, `409`, `422`.
  - `mutations.retry`: `false` (evita duplicar efeitos colaterais; checkout usa `Idempotency-Key` explícita).
- **Cancelamento de respostas obsoletas:** Todas as `queryFn` encaminham o `AbortSignal` do TanStack Query para o Axios (`{ signal }`), descartando buscas antigas mais lentas no catálogo.
- **Atualização Otimista com Rollback:** `useToggleFavoriteMutation` (`src/features/favorites/use-favorites.ts`) cancela queries em voo, salva snapshot `previous`, aplica o estado otimista no cache `['favorites', userId]` imediatamente e executa rollback integral + `toast.error` no `onError` se a API falhar.

---

## 6. Precisão Financeira ETH (`BigInt`) & Idempotência no Checkout

- Todos os valores monetários trafegam como **strings decimais** na API (ex.: `"1.19"`, `"2.158"`).
- **`src/shared/lib/eth-math.ts`** converte strings decimais para `BigInt` em escala de `wei` ($10^{18}$), realizando adição, multiplicação inteira por quantidade, comparação e aplicação de cupons em *basis points* (`applyDiscountBps`) sem jamais usar `number` ou `parseFloat`.
- **Fluxo de Checkout (`/checkout`):**
  - Revalida `quoteHash` e `expectedTotalEth` no servidor MSW antes de criar o pedido. Se `nft.updated` alterar preço/estoque enquanto o usuário revisa a compra, o botão de envio é bloqueado até o aceite explícito em *"Aceitar nova cotação"*.
  - Envia `Idempotency-Key` derivada de um fingerprint determinístico do pedido (`buildOrderFingerprint`). Cliques repetidos ou reenvios após `timeout_after_create` (`503`) reutilizam a mesma chave e recuperam o mesmo pedido sem duplicação.
  - Pedidos `pending` sobrevivem a desconexões WebSocket e `F5` via reconciliação REST + `order.updated`.
  - O recibo em `/orders/$orderId` só é liberado quando `status === 'confirmed'` e lê exclusivamente de `order.itemsSnapshot`, permanecendo imutável mesmo após futuras alterações de preço no catálogo.

---

## 7. Fidelidade ao Figma, Assets, Acessibilidade & Escopo

- **Identidade Visual:** Tokens exatos extraídos do Figma (`#140D0A` Ink, `#241612` Surface Card, `#2F1D15` Surface Raised, `#38220F` Surface Dark, `#D28A4C` Primary, `#E89B55` Accent Text, `#F5F1EB` Foreground, `#CFB28C` Secondary Text, `#3F2319` Border) configurados em `src/styles/globals.css`.
- **Assets Locais & Fontes:** Para garantir execução 100% offline/determinística sem depender de CDNs externos do Figma ou Google Fonts:
  - 19 ilustrações vetoriais determinísticas geradas localmente em `public/assets/nfts/` (`hero-showcase.svg` e `nft-01.svg`..`nft-18.svg`).
  - 4 avatares locais em `public/assets/avatars/`.
  - Fonte `Roboto Mono` empacotada via `@fontsource/roboto-mono` nos subsets `latin` e `latin-ext` (`400`, `500`, `700`).
- **Acessibilidade:**
  - *Skip-link* (`Pular para o conteúdo principal`), foco visível global (`:focus-visible`), restauração de foco via teclado em diálogos (`OutOfScopeDialog` com `onCloseAutoFocus`) e `Sheet`s móveis, `aria-invalid` + `aria-describedby` nos formulários, regiões `role="status"` / `role="alert"` para eventos em tempo real e skeletons com `shimmer-skeleton` respeitando `@media (prefers-reduced-motion: reduce)`.
- **Ações Fora de Escopo (Comportamento Honesto):**
  - Links editoriais (*Criadores*, *Central de ajuda*, *Atividade*, *Estúdio do criador*, *Newsletter* e *Ver no Etherscan* no recibo) abrem diálogos/avisos informativos transparentes em vez de simular sucesso falso.

---

## 8. Auditoria Lighthouse (3x Mediana) & Otimizações Aplicadas

### Otimizações Reais Aplicadas (Fatia 8)
1. **Code-splitting de DevTools e Painel de Cenários (`src/routes/__root.tsx`):** `ReactQueryDevtools` e `TanStackRouterDevtools` carregados apenas em `import.meta.env.DEV`; `EvaluatorScenarioPanel` carregado via `React.lazy` somente quando `?clean=1` não está ativo. Redução do chunk de entrada `dist/assets/index-*.js` de **760.02 kB** (`238.74 kB` gzip) para **728.06 kB** (`229.60 kB` gzip), mantendo o *code-splitting* seguro por rota (`autoCodeSplitting: true` do TanStack Router) sem introduzir `manualChunks` que possam causar ciclos de inicialização ESM entre pacotes React em builds Linux.
2. **Subsetting de Fonte (`src/main.tsx`):** Substituição dos bundles completos de `@fontsource/roboto-mono` (36 arquivos incluindo cirílico/grego/vietnamita) pelos 12 arquivos necessários para `latin` e `latin-ext` (`400`, `500`, `700`).
3. **Estabilidade de Layout no Detalhe (`src/routes/nfts.$nftId.tsx`):** Alinhamento da altura do skeleton de carregamento ao layout completo (abas + grade de 5 itens relacionados), reduzindo o **CLS** de Detalhes no Desktop de **`0.1402`** para **`0.0002`** e elevando Performance Desktop de **93** para **99**.
4. **SEO (`public/robots.txt`):** Adição de `robots.txt` válido liberando indexação.

### Resultados Medidos (Mediana de 3 Execuções em `vite preview` com MSW Ativo + `?clean=1`)
Ambiente: `win32 10.0.26300 (x64)` · Node `v22.13.0` · `Chrome/158.0.8127.89` · `lighthouse ^13.6.0`.

| Matriz | Performance | Accessibility | Best Practices | SEO | LCP | CLS | TBT |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Início — Desktop (`1440px`)** | **98** | **100** | **100** | **100** | `1011 ms` | `0.0006` | `0 ms` |
| **Detalhes do NFT — Desktop (`1440px`)** | **99** | **100** | **100** | **100** | `972 ms` | `0.0002` | `0 ms` |
| **Início — Mobile (`390px`)** | **84** | **100** | **100** | **100** | `3641 ms` | `0.0169` | `141 ms` |
| **Detalhes do NFT — Mobile (`390px`)** | **87** | **100** | **100** | **100** | `4065 ms` | `0.0003` | `63 ms` |

### Diagnóstico Transparente do Mobile Performance (`84` / `87` vs. Meta `90`)
- **Accessibility (100)**, **Best Practices (100)**, **SEO (100)**, **CLS (`<= 0.0169`)** e **TBT (`63–141 ms`)** atingiram excelência em todos os perfis.
- A pontuação de Performance Mobile ficou em **84** (Início) e **87** (Detalhes) exclusivamente pelo requisito arquitetural de inicializar o MSW Service Worker (`await enableMocking()` + download/avaliação de `browser-*.js` de `117.37 kB` gzip + registro do `mockServiceWorker.js`) **antes de montar o React** para que nenhuma requisição inicial escape da camada simulada. Sob a simulação Mobile do Lighthouse (*Slow 4G* + *4x CPU slowdown*), esse bootstrap pré-render adiciona ~2.5s ao FCP e posiciona o LCP em `3.64s–4.06s`. Em um ambiente com backend real (`VITE_ENABLE_MSW=false`), o chunk `browser-*.js` e o registro do Service Worker são totalmente omitidos do fluxo crítico inicial.
