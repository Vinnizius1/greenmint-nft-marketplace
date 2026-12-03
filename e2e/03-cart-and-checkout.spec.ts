import { expect, test } from '@playwright/test'
import {
  addNftToCartViaDetail,
  getCartItemContainer,
  loginViaUi,
  mutateNftViaMock,
  resetAppState,
  setMockScenario,
} from './helpers'

test.describe('Cenários 5, 6 e 7 — Carrinho, Cupom, Compra Completa, Falhas e Idempotência', () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page)
  })

  test('Cenário 5: carrinho visitante, quantidades, remoção, cupons, refresh e merge no login', async ({
    page,
  }) => {
    // Visitante adiciona 2 itens diferentes
    await addNftToCartViaDetail(page, 'emerald-ape-042', { editionLabel: '1/50', quantity: 1 })
    await addNftToCartViaDetail(page, 'golden-beat-207', {
      editionLabel: '1/50',
      quantity: 1,
      goToCart: true,
    })

    // Editar quantidade do primeiro item (Emerald Ape #042)
    const apeContainer = getCartItemContainer(page, 'nft-01')
    await apeContainer.getByRole('button', { name: 'Aumentar quantidade de Emerald Ape #042' }).click()
    await expect(apeContainer).toContainText('2')

    // Remover segundo item (Golden Beat #207)
    const beatContainer = getCartItemContainer(page, 'nft-07')
    await beatContainer.getByRole('button', { name: /Remover Golden Beat #207/ }).click()
    await expect(beatContainer).toHaveCount(0)

    // Testar cupom inválido e expirado
    await page.locator('#cart-coupon-input').fill('INVALID99')
    await page.getByRole('button', { name: 'Aplicar' }).click()
    await expect(page.getByTestId('cart-coupon-error')).toBeVisible()

    await page.locator('#cart-coupon-input').fill('EXPIRED50')
    await page.getByRole('button', { name: 'Aplicar' }).click()
    await expect(page.getByTestId('cart-coupon-error')).toContainText(/expirado/i)

    // Aplicar cupom válido KURIO10 (2 * 1.19 = 2.38 ETH; 10% = 0.238 ETH; taxa Ethereum 0.016 => total 2.158 ETH)
    await page.locator('#cart-coupon-input').fill('KURIO10')
    await page.getByRole('button', { name: 'Aplicar' }).click()
    await expect(page.getByTestId('active-coupon-chip')).toContainText('KURIO10')
    await expect(page.getByTestId('cart-subtotal-eth')).toHaveText('2.38 ETH')
    await expect(page.getByTestId('cart-discount-eth')).toHaveText('-0.238 ETH')
    await expect(page.getByTestId('cart-total-eth')).toHaveText('2.158 ETH')

    // Refresh preserva carrinho e cupom do visitante
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('active-coupon-chip')).toContainText('KURIO10')
    await expect(page.getByTestId('cart-total-eth')).toHaveText('2.158 ETH')

    // Clicar em Conectar e finalizar -> redireciona para /login?redirect=/checkout -> ao logar, mescla carrinho
    await page.getByTestId('cart-checkout-cta').click()
    await expect(page).toHaveURL(/\/login\?redirect=%2Fcheckout/)
    await page.locator('#login-email').fill('alex@kurio.art')
    await page.locator('#login-password').fill('Kurio@2026')
    await page.getByRole('button', { name: 'Entrar' }).click()

    await expect(page).toHaveURL(/\/checkout/)
    await expect(page.getByTestId('checkout-total-eth')).toHaveText('2.158 ETH')
  })

  test('Cenário 6: compra completa do catálogo ao recibo imutável (pós-mutação de preço)', async ({
    page,
  }) => {
    await loginViaUi(page, 'alex@kurio.art', 'Kurio@2026')
    await addNftToCartViaDetail(page, 'emerald-ape-042', { editionLabel: '1/50', quantity: 1 })
    await addNftToCartViaDetail(page, 'golden-signal-160', {
      editionLabel: '1/50',
      quantity: 1,
      goToCart: true,
    })

    // Seguir para /checkout
    await page.getByTestId('cart-checkout-cta').click()
    await expect(page).toHaveURL(/\/checkout/)

    // Selecionar rede Polygon e preencher observação
    await page.getByTestId('checkout-network-select').click()
    await page.getByRole('option', { name: 'Polygon' }).click()
    await page.locator('#chk-note').fill('Entrega verificada E2E')

    // Confirmar compra
    const totalBeforeOrder = (await page.getByTestId('checkout-total-eth').textContent())?.trim()
    await page.getByTestId('checkout-submit-button').click()

    await page.waitForURL('**/orders/**')
    await expect(page.getByTestId('confirmed-order-receipt')).toBeVisible()
    await expect(page.getByTestId('receipt-item-nft-01')).toBeVisible()
    await expect(page.getByTestId('receipt-item-nft-08')).toBeVisible()
    await expect(page.getByTestId('receipt-total-eth')).toHaveText(totalBeforeOrder ?? '')

    // Modal simulado Ver no Etherscan
    await page.getByTestId('view-etherscan-button').click()
    await expect(page.getByRole('dialog')).toContainText('Explorador de Transações Simulado')
    await page.keyboard.press('Escape')

    // Mutar preço do nft-01 no catálogo posteriormente -> recibo imutável NÃO pode alterar!
    await mutateNftViaMock(page, { nftId: 'nft-01', priceEth: '9.99' })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('receipt-total-eth')).toHaveText(totalBeforeOrder ?? '')
    await expect(page.getByTestId('header-cart-badge')).toHaveText('0')
  })

  test('Cenário 7: recusa/desconexão preservando carrinho, clique repetido e timeout com recuperação por idempotência', async ({
    page,
  }) => {
    await loginViaUi(page, 'alex@kurio.art', 'Kurio@2026')
    await addNftToCartViaDetail(page, 'emerald-ape-042', {
      editionLabel: '1/50',
      quantity: 1,
      goToCart: true,
    })

    await page.getByTestId('cart-checkout-cta').click()
    await expect(page).toHaveURL(/\/checkout/)

    // 1) Simular recusa na carteira -> erro visível e item preservado no carrinho
    await page.getByTestId('wallet-sim-reject').click()
    await page.getByTestId('checkout-submit-button').click()
    await expect(page.getByTestId('checkout-error-alert')).toContainText('Assinatura recusada')
    await expect(page.getByTestId('header-cart-badge')).toHaveText('1')

    // 2) Simular desconexão -> erro + botão Reconectar carteira
    await page.getByTestId('wallet-sim-disconnect').click()
    await page.getByTestId('checkout-submit-button').click()
    await expect(page.getByTestId('checkout-error-alert')).toContainText('desconectada')
    await page
      .getByTestId('checkout-error-alert')
      .getByRole('button', { name: 'Reconectar carteira' })
      .click()

    // 3) Timeout após criação do pedido (Idempotency-Key preservada) + clique repetido protegido
    await setMockScenario(page, {
      latencyMs: 250,
      orderSettlementMode: 'timeout_after_create',
      settlementDelayMs: 15_000,
    })
    const submitBtn = page.getByTestId('checkout-submit-button')
    await submitBtn.dblclick()

    await expect(page.getByTestId('timeout-recovery-banner')).toBeVisible()
    await expect(page.getByTestId('header-cart-badge')).toHaveText('1')

    // Reenviar com segurança usando a mesma Idempotency-Key (também protegido em cliques repetidos)
    await setMockScenario(page, { latencyMs: 200 })
    await page.getByTestId('retry-idempotent-order').dblclick()
    await expect(page.getByTestId('pending-order-tracker')).toBeVisible()

    // Verificar na lista de pedidos que existe apenas 1 pedido criado (zero duplicação)
    await page.goto('/profile?section=orders', { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Meus Pedidos (1)')).toBeVisible()
  })
})
