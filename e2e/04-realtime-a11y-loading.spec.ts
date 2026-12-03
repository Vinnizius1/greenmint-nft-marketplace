import { expect, test } from '@playwright/test'
import {
  addNftToCartViaDetail,
  dropWsViaMock,
  emitRawEventViaMock,
  isMobileViewport,
  loginViaUi,
  mutateNftViaMock,
  resetAppState,
  setMockScenario,
  settleOrderViaMock,
} from './helpers'

test.describe('Cenários 9, 10, 11 e 12 — Tempo Real Socket.IO, A11y e Resiliência de Rede', () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page)
  })

  test('Cenário 9: alteração de preço/estoque via Socket.IO no carrinho e bloqueio de cotação no checkout', async ({
    page,
  }) => {
    await loginViaUi(page, 'alex@kurio.art', 'Kurio@2026')
    await addNftToCartViaDetail(page, 'emerald-ape-042', {
      editionLabel: '1/50',
      quantity: 1,
      goToCart: true,
    })

    // 1) No carrinho aberto, emitir nft.updated via MSW -> ws-hub -> socket.io-client
    await mutateNftViaMock(page, {
      nftId: 'nft-01',
      editionId: 'nft-01-ed-1of50',
      priceEth: '2.00',
      availableSupply: 8,
    })

    await expect(page.getByTestId('cart-live-update-banner')).toBeVisible()
    await expect(page.getByTestId('cart-live-update-banner')).toContainText('2.00 ETH')
    await expect(page.getByTestId('cart-subtotal-eth')).toHaveText('2.00 ETH')

    // 2) Seguir para /checkout e emitir nova mudança de preço durante o checkout
    await page.getByTestId('cart-checkout-cta').click()
    await expect(page).toHaveURL(/\/checkout/)

    await mutateNftViaMock(page, {
      nftId: 'nft-01',
      editionId: 'nft-01-ed-1of50',
      priceEth: '2.50',
    })

    // Checkout deve bloquear confirmação com cotação desatualizada até usuário aceitar
    await expect(page.getByTestId('stale-quote-banner')).toBeVisible()
    await expect(page.getByTestId('checkout-submit-button')).toBeDisabled()

    await page.getByTestId('accept-updated-quote').click()
    await expect(page.getByTestId('stale-quote-banner')).toBeHidden()
    await expect(page.getByTestId('checkout-submit-button')).toBeEnabled()

    await page.getByTestId('checkout-submit-button').click()
    await page.waitForURL('**/orders/**')
    await expect(page.getByTestId('confirmed-order-receipt')).toBeVisible()
  })

  test('Cenário 10: eventos duplicados/antigos ignorados, queda de WS + refresh e retomada de pedido pendente', async ({
    page,
  }) => {
    // Parte A: Eventos duplicados e obsoletos em /nfts/emerald-ape-042
    await page.goto('/nfts/emerald-ape-042?clean=1', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('detail-edition-price')).toHaveText('1.19 ETH')

    const { event: liveEvent } = await mutateNftViaMock(page, {
      nftId: 'nft-01',
      editionId: 'nft-01-ed-1of50',
      priceEth: '1.95',
      availableSupply: 5,
    })

    await expect(page.getByTestId('detail-edition-price')).toHaveText('1.95 ETH')

    // Reenviar exatamente o mesmo eventId (duplicado) com payload alterado -> deve ser ignorado
    await emitRawEventViaMock(page, {
      ...liveEvent,
      payload: {
        ...liveEvent.payload,
        primaryPriceEth: '0.11',
        editions: liveEvent.payload.editions.map((ed) =>
          ed.id === 'nft-01-ed-1of50' ? { ...ed, priceEth: '0.11' } : ed,
        ),
      },
    })

    // Enviar versão antiga (version <= cached.version) com eventId novo -> também deve ser ignorado
    await emitRawEventViaMock(page, {
      ...liveEvent,
      eventId: 'evt-stale-9999',
      version: Math.max(1, liveEvent.version - 1),
      payload: {
        ...liveEvent.payload,
        primaryPriceEth: '0.22',
        editions: liveEvent.payload.editions.map((ed) =>
          ed.id === 'nft-01-ed-1of50' ? { ...ed, priceEth: '0.22' } : ed,
        ),
      },
    })

    await page.waitForTimeout(300)
    await expect(page.getByTestId('detail-edition-price')).toHaveText('1.95 ETH')

    // Parte B: Pedido pendente, desconexão WS + F5 e liquidação terminal sem duplicar compra
    await loginViaUi(page, 'alex@kurio.art', 'Kurio@2026')
    await addNftToCartViaDetail(page, 'golden-beat-207', {
      editionLabel: '1/50',
      quantity: 1,
      goToCart: true,
    })

    await setMockScenario(page, { orderSettlementMode: 'delayed_confirm', settlementDelayMs: 15_000 })
    await page.getByTestId('cart-checkout-cta').click()
    await expect(page).toHaveURL(/\/checkout/)

    await page.getByTestId('checkout-submit-button').click()
    await expect(page.getByTestId('pending-order-tracker')).toBeVisible()

    const trackerText = await page.getByTestId('pending-order-tracker').textContent()
    const orderIdMatch = trackerText?.match(/ord-\d+-[a-z0-9]+/)
    expect(orderIdMatch).not.toBeNull()
    const pendingOrderId = orderIdMatch![0]

    // Derrubar WS pelo MSW e dar refresh na página
    await dropWsViaMock(page)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('pending-order-tracker')).toBeVisible()
    await expect(page.getByTestId('pending-order-tracker')).toContainText(pendingOrderId)

    // Liquidar o pedido via MSW (emite order.updated pelo Socket.IO real)
    await settleOrderViaMock(page, { orderId: pendingOrderId, status: 'confirmed' })
    await page.waitForURL(`**/orders/${pendingOrderId}`, { timeout: 10_000 })
    await expect(page.getByTestId('confirmed-order-receipt')).toBeVisible()
  })

  test('Cenário 11: navegação por teclado, foco em diálogos/drawers e validação acessível de formulários', async ({
    page,
  }) => {
    // 1) Skip-link e foco por teclado (aguarda React montar após boot do MSW)
    const skipLink = page.getByRole('link', { name: 'Pular para o conteúdo principal' })
    await expect(skipLink).toBeAttached()
    await page.keyboard.press('Tab')
    await expect(skipLink).toBeFocused()

    // 2) Abrir diálogo/drawer por teclado e fechar com Escape restaurando o foco
    if (isMobileViewport(page)) {
      const menuTrigger = page.getByRole('button', { name: 'Abrir menu de navegação' })
      await menuTrigger.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(menuTrigger).toBeFocused()
    } else {
      const creatorsBtn = page.getByRole('button', { name: 'Criadores' })
      await creatorsBtn.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(creatorsBtn).toBeFocused()
    }

    // 3) Validação acessível de formulário em /login
    await page.goto('/login', { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.locator('#login-email')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('#login-email-error')).toBeVisible()
    await expect(page.locator('#login-password')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('#login-password-error')).toBeVisible()
  })

  test('Cenário 12: skeletons durante carregamento lento, feedback de erro HTTP 503 e recuperação', async ({
    page,
  }) => {
    await setMockScenario(page, { latencyMs: 1200 })

    const navPromise = page.goto('/?clean=1', { waitUntil: 'domcontentloaded' })
    await expect(page.getByLabel('Carregando catálogo de NFTs')).toBeVisible({ timeout: 5_000 })
    await navPromise
    await expect(page.getByTestId('nft-card-nft-01')).toBeVisible({ timeout: 10_000 })

    // Simular erro HTTP 503 na próxima consulta de detalhe (3 tentativas para vencer o auto-retry do QueryClient) e recuperar via "Tentar novamente"
    await setMockScenario(page, {
      latencyMs: 0,
      forceNextErrorStatus: 503,
      forceNextErrorCount: 3,
    })
    await page
      .getByTestId('nft-card-nft-01')
      .getByRole('link', { name: 'Emerald Ape #042', exact: true })
      .click()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Erro ao carregar detalhes do NFT' }),
    ).toBeVisible({ timeout: 10_000 })

    await page.getByRole('button', { name: 'Tentar novamente' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Emerald Ape #042' })).toBeVisible()
  })
})
