import { expect, test, type Page } from '@playwright/test'
import { addNftToCartViaDetail, loginViaUi, resetAppState } from './helpers'

async function waitForStableVisualState(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
    const images = Array.from(document.querySelectorAll('img')).filter((img) => {
      const rect = img.getBoundingClientRect()
      const style = window.getComputedStyle(img)
      const isVisible =
        style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0
      const isInViewport = rect.top < window.innerHeight && rect.bottom > 0
      return isVisible && (img.loading !== 'lazy' || isInViewport)
    })
    await Promise.all(
      images.map((img) => {
        if (img.complete) return Promise.resolve()
        return new Promise<void>((resolve) => {
          img.addEventListener('load', () => resolve(), { once: true })
          img.addEventListener('error', () => resolve(), { once: true })
        })
      }),
    )
  })
}

test.describe('Regressão Visual Determinística (?clean=1)', () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page)
  })

  test('Início (?clean=1)', async ({ page }) => {
    await page.goto('/?clean=1', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('nft-card-nft-01')).toBeVisible()
    await waitForStableVisualState(page)
    await expect(page).toHaveScreenshot('home.png', { fullPage: false })
  })

  test('Detalhes do NFT (?clean=1)', async ({ page }) => {
    await page.goto('/nfts/emerald-ape-042?clean=1', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { level: 1, name: 'Emerald Ape #042' })).toBeVisible()
    await waitForStableVisualState(page)
    await expect(page).toHaveScreenshot('nft-detail.png', { fullPage: false })
  })

  test('Carrinho (?clean=1)', async ({ page }) => {
    await addNftToCartViaDetail(page, 'emerald-ape-042', {
      editionLabel: '1/50',
      quantity: 1,
      goToCart: true,
    })
    await page.locator('#cart-coupon-input').fill('KURIO10')
    await page.getByRole('button', { name: 'Aplicar' }).click()
    await expect(page.getByTestId('active-coupon-chip')).toBeVisible()

    await page.goto('/cart?clean=1', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('cart-total-eth')).toBeVisible()
    await waitForStableVisualState(page)
    await expect(page).toHaveScreenshot('cart.png', { fullPage: false })
  })

  test('Pagamento (?clean=1)', async ({ page }) => {
    await loginViaUi(page, 'alex@kurio.art', 'Kurio@2026')
    await addNftToCartViaDetail(page, 'emerald-ape-042', {
      editionLabel: '1/50',
      quantity: 1,
      goToCart: true,
    })
    await page.goto('/checkout?clean=1', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('checkout-submit-button')).toBeVisible()
    await waitForStableVisualState(page)
    await expect(page).toHaveScreenshot('checkout.png', { fullPage: false })
  })
})
