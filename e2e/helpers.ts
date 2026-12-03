import { expect, type Locator, type Page } from '@playwright/test'
import type { MockScenarioState, NftUpdatedEvent, OrderUpdatedEvent } from '../src/shared/contracts'

export function isMobileViewport(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1440) < 768
}

/**
 * Ensures the MSW service worker is registered and controlling the page,
 * clears browser storage, resets the MSW database to its deterministic seed,
 * and reloads cleanly.
 */
export async function resetAppState(page: Page, initialPath = '/?clean=1'): Promise<void> {
  await page.goto(initialPath, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), undefined, {
    timeout: 15_000,
  })

  await page.evaluate(async () => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    const res = await fetch('/__mock/reset', { method: 'POST' })
    if (!res.ok) {
      throw new Error(`Failed to reset MSW mock DB: ${res.status}`)
    }
  })

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), undefined, {
    timeout: 15_000,
  })
}

export async function setMockScenario(
  page: Page,
  patch: Partial<MockScenarioState>,
): Promise<MockScenarioState> {
  return page.evaluate(async (scenarioPatch) => {
    const res = await fetch('/__mock/scenario', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(scenarioPatch),
    })
    if (!res.ok) {
      throw new Error(`Failed to update scenario: ${res.status}`)
    }
    return res.json() as Promise<MockScenarioState>
  }, patch)
}

export async function mutateNftViaMock(
  page: Page,
  payload: {
    nftId: string
    editionId?: string
    priceEth?: string
    availableSupply?: number
  },
): Promise<{ event: NftUpdatedEvent }> {
  return page.evaluate(async (body) => {
    const res = await fetch('/__mock/mutate-nft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) {
      throw new Error(`Failed to mutate NFT: ${res.status}`)
    }
    return res.json() as Promise<{ event: NftUpdatedEvent }>
  }, payload)
}

export async function emitRawEventViaMock(
  page: Page,
  event: NftUpdatedEvent | OrderUpdatedEvent,
): Promise<void> {
  await page.evaluate(async (payload) => {
    const res = await fetch('/__mock/emit-event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      throw new Error(`Failed to emit raw Socket.IO event: ${res.status}`)
    }
  }, event)
}

export async function dropWsViaMock(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const res = await fetch('/__mock/drop-ws', { method: 'POST' })
    if (!res.ok) {
      throw new Error(`Failed to drop WS clients: ${res.status}`)
    }
    const data = (await res.json()) as { closed: number }
    return data.closed
  })
}

export async function settleOrderViaMock(
  page: Page,
  payload: { orderId: string; status: 'confirmed' | 'rejected'; failureReason?: string },
): Promise<void> {
  await page.evaluate(async (body) => {
    const res = await fetch('/__mock/settle-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) {
      throw new Error(`Failed to settle order: ${res.status}`)
    }
  }, payload)
}

export async function loginViaUi(
  page: Page,
  email: string,
  password: string,
  redirectPath?: string,
): Promise<void> {
  const url = redirectPath ? `/login?redirect=${encodeURIComponent(redirectPath)}` : '/login'
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.waitForURL((current) => !current.pathname.startsWith('/login'), { timeout: 10_000 })
}

export async function logoutViaUi(page: Page): Promise<void> {
  if (isMobileViewport(page)) {
    await page.getByRole('button', { name: 'Abrir menu de navegação' }).click()
    const drawer = page.getByRole('dialog')
    await drawer.getByRole('button', { name: 'Sair da conta' }).click()
  } else {
    await page.getByTestId('header-user-menu-trigger').click()
    await page.getByRole('menuitem', { name: 'Sair' }).click()
  }
}

export async function addNftToCartViaDetail(
  page: Page,
  slug: string,
  options?: { editionLabel?: string; quantity?: number; goToCart?: boolean },
): Promise<void> {
  await page.goto(`/nfts/${slug}`, { waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('detail-edition-price')).toBeVisible()

  if (options?.editionLabel) {
    await page.getByRole('button', { name: new RegExp(`^${options.editionLabel}`) }).click()
  }

  const targetQty = options?.quantity ?? 1
  for (let i = 1; i < targetQty; i += 1) {
    await page.getByRole('button', { name: 'Aumentar quantidade' }).click()
  }

  if (options?.goToCart) {
    await page.getByRole('button', { name: 'COMPRAR', exact: true }).click()
    await page.waitForURL('**/cart')
  } else {
    await page.getByRole('button', { name: 'Adicionar ao carrinho', exact: true }).click()
    await expect(page.getByTestId('header-cart-badge')).not.toHaveText('0')
  }
}

export function getCartItemContainer(page: Page, nftId: string): Locator {
  return isMobileViewport(page)
    ? page.getByTestId(`cart-card-mobile-${nftId}`)
    : page.getByTestId(`cart-row-${nftId}`)
}
