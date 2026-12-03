import { expect, test, type Locator, type Page } from '@playwright/test'
import { isMobileViewport, resetAppState, setMockScenario } from './helpers'

async function getFiltersScope(page: Page): Promise<{ scope: Locator; isDialog: boolean }> {
  if (isMobileViewport(page)) {
    await page.getByRole('button', { name: 'Filtros' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    return { scope: dialog, isDialog: true }
  }
  return { scope: page.locator('aside[aria-label="Filtros do catálogo"]').first(), isDialog: false }
}

test.describe('Cenários 1 e 2 — Catálogo (URL State) e Detalhes do NFT', () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page)
  })

  test('Cenário 1: busca, filtros combinados, ordenação, paginação, refresh, histórico e busca fora de ordem', async ({
    page,
  }) => {
    await expect(page.getByTestId('nft-card-nft-01')).toBeVisible()

    // 1) Paginação para página 2 e verificação na URL
    await page.getByRole('button', { name: 'Página 2' }).click()
    await expect(page).toHaveURL(/page=2/)
    await expect(page.getByText(/Exibindo 9 de 36/)).toBeVisible()

    // 2) Aplicar filtro combinado (categoria + rede + faixa de preço) e confirmar reset para page=1
    const { scope, isDialog } = await getFiltersScope(page)
    await scope.getByRole('button', { name: /Arte digital/ }).click()
    await scope.getByRole('button', { name: /Ethereum/ }).click()
    await scope.locator('#filter-min-eth').fill('1.00')
    await scope.locator('#filter-max-eth').fill('2.00')
    await scope.getByRole('button', { name: 'Aplicar' }).click()

    if (isDialog) {
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toBeHidden()
    }

    await expect(page).toHaveURL(/categories=.*digital-art/)
    await expect(page).toHaveURL(/networks=.*ethereum/)
    await expect(page).toHaveURL(/minPrice=.*1\.00/)
    await expect(page).toHaveURL(/maxPrice=.*2\.00/)
    await expect(page).not.toHaveURL(/page=2/)

    // Emerald Ape #042 (1.19 ETH), Sage Nomad #009 (1.69 ETH), Copper Ember #077 (1.45 ETH)
    await expect(page.getByTestId('nft-card-nft-01')).toBeVisible()
    await expect(page.getByTestId('nft-card-nft-02')).toBeVisible()
    await expect(page.getByTestId('nft-card-nft-17')).toBeVisible()
    await expect(page.getByText(/Exibindo 3 de 3/)).toBeVisible()

    // 3) Ordenação por maior preço
    await page.locator('#catalog-sort-select').click()
    await page.getByRole('option', { name: 'Maior preço' }).click()
    await expect(page).toHaveURL(/sort=price_desc/)

    const firstPriceText = await page.locator('[data-testid^="nft-price-"]').first().textContent()
    expect(firstPriceText?.trim()).toBe('1.69 ETH')

    // 4) Persistência após F5 / reload
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(/sort=price_desc/)
    await expect(page).toHaveURL(/categories=.*digital-art/)
    await expect(page.getByText(/Exibindo 3 de 3/)).toBeVisible()

    // 5) Restauração pelo histórico do navegador (goBack / goForward)
    await page.goBack()
    await expect(page).not.toHaveURL(/sort=price_desc/)
    await page.goForward()
    await expect(page).toHaveURL(/sort=price_desc/)

    // 6) Limpar filtros e testar busca fora de ordem (outOfOrderSearch: true)
    await page.getByRole('button', { name: 'Limpar filtros' }).click()
    await expect(page.getByText(/Exibindo 9 de 36/)).toBeVisible()

    await setMockScenario(page, { outOfOrderSearch: true })
    const searchInput = page.locator('#catalog-search-input')
    // Digita query curta (500ms delay no MSW) e logo após refina para query completa (30ms delay no MSW)
    await searchInput.fill('em')
    await page.waitForTimeout(300)
    await searchInput.fill('Emerald Ape')

    await expect(page).toHaveURL(/q=Emerald\+Ape|q=Emerald%20Ape/)
    // Espera tempo suficiente para a resposta atrasada da query curta ter chegado e sido abortada/descartada
    await page.waitForTimeout(700)
    await expect(page.getByText(/Exibindo 1 de 1/)).toBeVisible()
    await expect(page.getByTestId('nft-card-nft-01')).toBeVisible()
  })

  test('Cenário 2: acesso direto ao detalhe, edição esgotada, limite de estoque e NFT inexistente (404)', async ({
    page,
  }) => {
    // Sage Nomad #009 possui edição 1/1 esgotada (availableSupply = 0)
    await page.goto('/nfts/sage-nomad-009?clean=1', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { level: 1, name: 'Sage Nomad #009' })).toBeVisible()

    const soldOutEdition = page.getByRole('button', { name: /1\/1.*Esgotada/ })
    await expect(soldOutEdition).toBeDisabled()

    // Seleciona edição 1/10 (no seed idx=1 => availableSupply = (1 % 4) + 3 = 4)
    await page.getByRole('button', { name: /^1\/10/ }).click()
    await expect(page.getByText('4 disponíveis')).toBeVisible()

    const plusBtn = page.getByRole('button', { name: 'Aumentar quantidade' })
    for (let i = 1; i < 4; i += 1) {
      await plusBtn.click()
    }
    await expect(page.getByTestId('detail-quantity-value')).toHaveText('4')
    await expect(plusBtn).toBeDisabled()

    // Troca de miniatura da galeria e aba de avaliações
    await page.getByRole('button', { name: /Visualizar imagem 2/ }).click()
    await page.getByRole('tab', { name: /Avaliações de colecionadores/ }).click()
    await expect(page.getByText(/alex\.eth · Colecionador/)).toBeVisible()

    // Acesso direto a recurso inexistente -> 404 amigável
    await page.goto('/nfts/nft-inexistente-999?clean=1', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { level: 1, name: 'NFT não encontrado' })).toBeVisible()
    await page.getByRole('link', { name: 'Voltar ao catálogo' }).click()
    await expect(page).toHaveURL(/\/(\?|$)/)
  })
})
