# KURIO — GreenMint NFT Marketplace

Marketplace de NFTs construído em React 19, TypeScript (`strict`), TanStack Router, TanStack Query v5, Axios, Socket.IO, Tailwind CSS v4, shadcn/ui e MSW v2, seguindo fielmente a identidade visual Kurio do Figma across Desktop (`1440px`), Tablet (`768px`) e Mobile (`390px`).

- **Aplicação publicada (Vercel):** https://greenmint-nft-marketplace-five.vercel.app
- **Documentação de Arquitetura & Contratos:** [ARCHITECTURE.md](./ARCHITECTURE.md)
- **Relatórios Lighthouse (HTML/JSON):** [reports/lighthouse/summary.json](./reports/lighthouse/summary.json)

---

## 1. Stack Obrigatória & Funcionalidades

- **Roteamento & Estado na URL:** TanStack Router (file-based routes, guards `beforeLoad`, validação Zod em `validateSearch` para busca, filtros combinados, abas, ordenação e paginação).
- **Estado Remoto & HTTP:** TanStack Query v5 + Axios (`adapter: 'fetch'`) com forwarding de `AbortSignal`, cache isolado por `userId`, retry seletivo e atualização otimista com rollback em **Favoritos**.
- **Tempo Real:** `socket.io-client` conectado via `RuntimeWebSocketTransport` ao interceptor `@mswjs/socket.io-binding` para eventos `nft.updated` e `order.updated`, com deduplicação por `eventId`, ordenação por `version` e reconciliação REST após reconexão.
- **Precisão Financeira ETH:** Toda aritmética de preços, taxas de rede e descontos em cupom utiliza `BigInt` em `wei` ($10^{18}$) em `src/shared/lib/eth-math.ts` (sem ponto flutuante `number`).
- **Mocking Determinístico na Rede:** MSW v2 (`setupWorker`) ativo em dev, testes e produção simulada (configurável por `VITE_ENABLE_MSW`), mantendo estado persistido em `localStorage` com reset integral e injeção de falhas.

---

## 2. Setup em Checkout Limpo

Pré-requisitos: **Node.js >= 20** e **pnpm** (`corepack enable`).

```bash
# 1. Instalar dependências
pnpm install

# 2. Copiar variáveis de ambiente (valores padrão já ativam o MSW)
cp .env.example .env

# 3. Instalar Chromium do Playwright (apenas para rodar E2E localmente)
pnpm exec playwright install chromium

# 4. Iniciar servidor de desenvolvimento com MSW + Socket.IO simulados
pnpm run dev
```

### Variáveis de Ambiente (`.env.example`)

| Variável | Padrão | Descrição |
| :--- | :--- | :--- |
| `VITE_ENABLE_MSW` | `true` | Ativa o Service Worker MSW + Socket.IO simulado no navegador (inclusive no build de demonstração). |
| `VITE_API_BASE_URL` | `/api/v1` | Prefixo das requisições REST do Axios. |
| `VITE_WS_PATH` | `/socket.io` | Caminho usado pelo cliente Socket.IO e pelo handler `@mswjs/socket.io-binding`. |

---

## 3. Credenciais Fictícias & Cupons de Teste

### Contas de Colecionador (também disponíveis com 1 clique na tela `/login`)

| Colecionador | E-mail | Senha | Estado Inicial no Seed |
| :--- | :--- | :--- | :--- |
| **Alex Rivera** | `alex@kurio.art` | `Kurio@2026` | 2 carteiras (`MetaMask Principal` + `Coinbase Vault`), 2 favoritos (`nft-01`, `nft-03`). |
| **Maya Lin** | `maya@kurio.art` | `Kurio@2026` | 1 carteira (`MetaMask Studio`), 1 favorito (`nft-16`). |

### Cupons Promocionais (`/cart`)

| Código | Comportamento |
| :--- | :--- |
| `KURIO10` | Válido — aplica **10%** (`1000 bps`) de desconto sobre o subtotal. |
| `GENESIS20` | Válido — aplica **20%** (`2000 bps`) de desconto sobre o subtotal. |
| `EXPIRED50` | Expirado — rejeitado pela API com erro `422 COUPON_EXPIRED` inline. |

---

## 4. Comandos Disponíveis

| Comando | Finalidade |
| :--- | :--- |
| `pnpm run dev` | Sobe aplicação Vite em desenvolvimento com MSW REST + Socket.IO ativos. |
| `pnpm run build` | Compila TypeScript e gera bundle otimizado em `dist/`. |
| `pnpm run preview` | Serve o build `dist/` localmente na porta `4173`. |
| `pnpm run typecheck` | Gera `src/routeTree.gen.ts` e valida TypeScript (`strict: true`) em `src/` e `e2e/`. |
| `pnpm run lint` | Executa ESLint (incluindo `eslint-plugin-jsx-a11y` e `react-hooks`). |
| `pnpm run test:unit` | Executa testes unitários e de integração (Vitest + MSW + Socket.IO). |
| `pnpm run test:e2e` | Executa os 12 cenários E2E + regressão visual em Desktop `1440px` e Mobile `390px` (32 testes). |
| `pnpm run test:e2e:ui` | Abre a interface interativa do Playwright. |
| `pnpm run test:e2e:update-snapshots` | Atualiza os baselines visuais determinísticos em `e2e/__screenshots__/`. |
| `pnpm run audit:lighthouse` | Executa a auditoria Lighthouse (3x mediana) em `/?clean=1` e `/nfts/emerald-ape-042?clean=1` (Mobile e Desktop). |

---

## 5. Painel de Cenários MSW, Reset & Reprodução de Falhas

Um botão flutuante **"Cenários MSW"** no canto inferior esquerdo permite controlar condições reais de rede na camada MSW sem modificar o código da aplicação.  
*(Dica: adicione `?clean=1` à URL para ocultar o painel durante capturas visuais ou auditorias.)*

### Como Resetar o Estado
- **Pela interface:** Abra **Cenários MSW** → clique em **Resetar Seed MSW**.
- **Por API de controle MSW (Console/Testes):** `await fetch('/__mock/reset', { method: 'POST' })` + limpar `localStorage`.

### Como Reproduzir Cada Fluxo de Falha e Tempo Real
1. **Skeletons & Rede Lenta:** Em **Cenários MSW**, selecione *Latência simulada* `1800 ms` e navegue/filtre no catálogo.
2. **Erro HTTP 500/503 + Recuperação:** Selecione *Forçar HTTP 503* (dispara erro persistente mesmo após os retries automáticos do TanStack Query) ou *Forçar HTTP 500* (ex.: clique em Favoritar para observar o **rollback otimista**).
3. **Respostas Fora de Ordem:** Ative *Ativar busca fora de ordem* e digite `"em"` seguido de `"Emerald Ape"` na busca do catálogo — o `AbortSignal` cancela/descarta a resposta atrasada.
4. **Expiração de Sessão (`401`):** Autenticado (ex.: no `/profile` ou `/checkout`), clique em *Armar expiração 401 no próximo auth* e atualize/dispare uma ação autenticada → redireciona para `/login?reason=session_expired&redirect=...` e retoma o fluxo ao entrar novamente.
5. **Alteração ao Vivo (`nft.updated`) no Carrinho e Checkout:** Com `Emerald Ape #042` no carrinho ou checkout, use *Emitir nft.updated ao vivo* no painel → o Socket.IO atualiza o preço em tela e o checkout bloqueia confirmação até clicar em **Aceitar nova cotação**.
6. **Carteira Recusada / Desconectada:** No `/checkout`, alterne *Simulação de Carteira Web3* entre **Simular recusa** e **Simular desconexão** (preserva itens no carrinho).
7. **Timeout após Criação + Recuperação Idempotente:** Selecione *Timeout após criação (Idempotência)* no painel, finalize em `/checkout` → erro `503` exibe **Reenviar com segurança**, reutilizando a mesma `Idempotency-Key` sem duplicar o pedido.
8. **Pedido Pendente, Queda WebSocket & Liquidação (`order.updated`):** Selecione *Pendente → Confirmado (WS)* ou *Pendente → Recusado (WS)*, finalize o pedido, clique em **Simular Reconexão WS** ou dê `F5`, e liquide ou aguarde o evento `order.updated`.

---

## 6. Cobertura de Testes (Vitest + Playwright E2E + Regressão Visual)

- **Vitest (`pnpm run test:unit`):** 8 suítes / 24 testes cobrindo `eth-math.ts`, schema de busca na URL, integração REST MSW + `@mswjs/socket.io-binding`, isolamento de sessão, favoritos otimistas com rollback, carrinho `BigInt`/cupons/merge e checkout idempotente.
- **Playwright (`pnpm run test:e2e`):** **32/32 testes aprovados** em Chromium Desktop (`1440×900`) e Mobile (`390×844`) trafegando pelos handlers MSW e cliente Socket.IO real:
  - `e2e/01-catalog-and-detail.spec.ts` — Cenários 1 e 2 (busca, filtros combinados, ordenação, paginação, refresh, histórico, busca fora de ordem, detalhe direto, edição esgotada, teto de estoque e 404).
  - `e2e/02-auth-favorites-account.spec.ts` — Cenários 3, 4 e 8 (cadastro com 409, login, expiração 401 + retomada, troca `Alex` ↔ `Maya` isolada, favoritos otimistas + rollback em 500, edição de perfil/avatar/senha e carteiras com validações).
  - `e2e/03-cart-and-checkout.spec.ts` — Cenários 5, 6 e 7 (carrinho visitante + cupons + refresh + merge no login, compra completa até recibo imutável pós-mutação de catálogo, recusa/desconexão, clique duplo e recuperação idempotente pós-timeout).
  - `e2e/04-realtime-a11y-loading.spec.ts` — Cenários 9, 10, 11 e 12 (`nft.updated` no carrinho e trava de cotação no checkout, eventos duplicados/antigos ignorados, queda WS + F5 + liquidação `order.updated`, teclado/foco/ESC/ARIA e skeletons + erro 503 + recuperação).
  - `e2e/05-visual-regression.spec.ts` — 8 baselines PNG versionadas em `e2e/__screenshots__/` (`Início`, `Detalhes do NFT`, `Carrinho` e `Pagamento` em `desktop-1440` e `mobile-390` com `?clean=1`).

---

## 7. Auditoria Lighthouse (Mediana de 3 Medições)

Executada com `pnpm run audit:lighthouse` (configuração versionada em `lighthouse.config.json`, build otimizado `vite preview`, cenário padrão MSW e `?clean=1`).

- **Ambiente:** `win32 10.0.26300 (x64)` · Node `v22.13.0` · `Chrome/158.0.8127.89` · `lighthouse ^13.6.0`
- **Relatórios versionados:** `reports/lighthouse/summary.json` e relatórios individuais `.report.{html,json}`.

| Rota & Perfil | Performance (Meta ≥ 90) | Accessibility (Meta ≥ 95) | Best Practices (Meta ≥ 95) | SEO (Meta ≥ 90) | LCP | CLS | TBT |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Início — Desktop (`1440px`)** | **98** | **100** | **100** | **100** | `1105 ms` | `0.0005` | `0 ms` |
| **Detalhes do NFT — Desktop (`1440px`)** | **98** | **100** | **100** | **100** | `1059 ms` | `0.0004` | `0 ms` |
| **Início — Mobile (`390px`)** | **84** | **100** | **100** | **100** | `3921 ms` | `0.0169` | `88 ms` |
| **Detalhes do NFT — Mobile (`390px`)** | **86** | **100** | **100** | **100** | `3977 ms` | `0.0003` | `114 ms` |

> **Análise dos resultados Mobile (`84` / `86`):** Acessibilidade, Boas Práticas, SEO (`100/100/100`), CLS (`<= 0.0169`) e TBT (`88–114 ms`) superam todas as metas. A diferença no Mobile Performance decorre exclusivamente da inicialização obrigatória do MSW Service Worker antes da montagem do React (`await enableMocking()`, carregando `browser-*.js` de `117.41 kB` gzip + registro do `mockServiceWorker.js` para garantir interceptação de rede em produção), o que adiciona ~2.5s ao FCP sob a simulação *Slow 4G + 4x CPU* do Lighthouse. Veja os detalhes completos em [ARCHITECTURE.md](./ARCHITECTURE.md#8-auditoria-lighthouse-3x-mediana--otimizações-aplicadas).
