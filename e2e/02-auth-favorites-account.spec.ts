import { expect, test } from '@playwright/test'
import {
  isMobileViewport,
  loginViaUi,
  logoutViaUi,
  resetAppState,
  setMockScenario,
} from './helpers'

test.describe('Cenários 3, 4 e 8 — Autenticação, Isolamento, Favoritos Otimistas, Perfil e Carteiras', () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page)
  })

  test('Cenário 3: cadastro com conflito 409, login, expiração 401 com retomada e troca de usuário isolada', async ({
    page,
  }) => {
    // 1) Cadastro: tentar e-mail já existente -> HTTP 409
    await page.goto('/register', { waitUntil: 'domcontentloaded' })
    await page.locator('#reg-display-name').fill('Alex Clone')
    await page.locator('#reg-username').fill('alexclone')
    await page.locator('#reg-email').fill('alex@kurio.art')
    await page.locator('#reg-password').fill('Kurio@2026')
    await page.getByRole('button', { name: 'Criar conta' }).click()

    await expect(page.getByRole('alert')).toContainText('já está cadastrado')

    // Corrigir para conta nova válida e criar
    const uniqueSuffix = Date.now().toString().slice(-5)
    await page.locator('#reg-username').fill(`novocolecionador${uniqueSuffix}`)
    await page.locator('#reg-email').fill(`novo${uniqueSuffix}@kurio.art`)
    await page.getByRole('button', { name: 'Criar conta' }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/register'))

    // Sair da conta recém-criada
    await logoutViaUi(page)

    // 2) Login como Alex Rivera -> navegar para /profile e simular expiração 401
    await loginViaUi(page, 'alex@kurio.art', 'Kurio@2026', '/profile?section=favorites')
    await expect(page).toHaveURL(/\/profile/)
    await expect(page.getByText('Lista de Interesse (2)')).toBeVisible()

    // Armar expiração 401 na próxima requisição autenticada e recarregar /profile
    await setMockScenario(page, { expireNextAuthRequest: true })
    await page.reload({ waitUntil: 'domcontentloaded' })

    // Deve redirecionar para /login preservando redirect=/profile... e reason=session_expired
    await expect(page).toHaveURL(/\/login/)
    await expect(page).toHaveURL(/reason=session_expired/)
    await expect(
      page.getByRole('alert').filter({ hasText: 'Sua sessão expirou' }).first(),
    ).toBeVisible()

    // Reautenticar como Alex e retomar fluxo automaticamente
    await page.locator('#login-email').fill('alex@kurio.art')
    await page.locator('#login-password').fill('Kurio@2026')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).toHaveURL(/\/profile/)
    await expect(page.getByText('Lista de Interesse (2)')).toBeVisible()

    // 3) Logout e troca para Maya Lin: dados de Alex NÃO podem vazar
    await logoutViaUi(page)
    await loginViaUi(page, 'maya@kurio.art', 'Kurio@2026', '/profile?section=favorites')
    await expect(page.getByText('Lista de Interesse (1)')).toBeVisible()
    await expect(page.getByText('Azure Horizon #112')).toBeVisible()
    await expect(page.getByText('Emerald Ape #042')).toHaveCount(0)
  })

  test('Cenário 4: favoritos otimistas, persistência pós-refresh, rollback em HTTP 500 e recuperação', async ({
    page,
  }) => {
    await loginViaUi(page, 'alex@kurio.art', 'Kurio@2026')

    // nft-02 (Sage Nomad #009) não é favorito de Alex no seed
    const favBtn = page
      .getByTestId('nft-card-nft-02')
      .getByRole('button', { name: /Sage Nomad #009.*favoritos/ })

    await expect(favBtn).toHaveAttribute('aria-pressed', 'false')

    // Favoritar com sucesso e validar persistência após reload
    await favBtn.click()
    await expect(favBtn).toHaveAttribute('aria-pressed', 'true')

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(
      page
        .getByTestId('nft-card-nft-02')
        .getByRole('button', { name: /Sage Nomad #009.*favoritos/ }),
    ).toHaveAttribute('aria-pressed', 'true')

    // Armar HTTP 500 e tentar desfavoritar -> rollback automático para true
    await setMockScenario(page, { forceNextErrorStatus: 500 })
    const favBtnAfterReload = page
      .getByTestId('nft-card-nft-02')
      .getByRole('button', { name: /Sage Nomad #009.*favoritos/ })

    await favBtnAfterReload.click()
    await expect(page.getByText(/Não foi possível atualizar favorito de/)).toBeVisible()
    await expect(favBtnAfterReload).toHaveAttribute('aria-pressed', 'true')

    // Nova tentativa após erro transitório -> sucesso
    await favBtnAfterReload.click()
    await expect(favBtnAfterReload).toHaveAttribute('aria-pressed', 'false')
  })

  test('Cenário 8: edição de perfil, avatar, senha e carteiras com erros de validação', async ({
    page,
  }) => {
    await loginViaUi(page, 'alex@kurio.art', 'Kurio@2026', '/profile')
    await expect(page.getByRole('heading', { level: 1, name: 'Perfil do Colecionador' })).toBeVisible()

    // 1) Atualizar nome de exibição, ENS, bio e avatar
    await page.locator('#prof-display').fill('Alex Kurio Pro')
    await page.locator('#prof-ens').fill('alexpro.eth')
    await page.locator('#prof-bio').fill('Colecionador focado em séries gênesis e arte 3D.')
    await page.getByRole('button', { name: 'Avatar Cyber Kurio' }).click()
    await page.getByRole('button', { name: 'Salvar alterações' }).click()
    await expect(page.getByText('Perfil atualizado com sucesso.')).toBeVisible()

    // Validar persistência após F5
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.locator('#prof-display')).toHaveValue('Alex Kurio Pro')
    await expect(page.locator('#prof-ens')).toHaveValue('alexpro.eth')

    // 2) Alterar senha: erro de senha atual incorreta + sucesso com senha válida
    await page.locator('#pw-current').fill('SenhaErrada123')
    await page.locator('#pw-new').fill('NovaKurio@2026')
    await page.locator('#pw-confirm').fill('NovaKurio@2026')
    await page.getByRole('button', { name: 'Atualizar senha' }).click()
    await expect(page.getByRole('alert')).toContainText('incorreta')

    await page.locator('#pw-current').fill('Kurio@2026')
    await page.getByRole('button', { name: 'Atualizar senha' }).click()
    await expect(page.getByText('Senha alterada com sucesso.')).toBeVisible()

    // 3) Carteiras: erro de endereço inválido, adicionar carteira, promover e validar regra da última carteira
    if (isMobileViewport(page)) {
      await page.getByRole('link', { name: 'Gerenciar carteiras' }).click()
    } else {
      await page.getByRole('link', { name: 'Gerenciar carteiras' }).click()
    }
    await page.waitForURL('**/wallets')
    await expect(page.getByRole('heading', { level: 1, name: 'Carteiras Conectadas' })).toBeVisible()

    await page.getByRole('button', { name: 'Adicionar carteira' }).click()
    const walletDialog = page.getByRole('dialog')
    await walletDialog.locator('#wallet-label').fill('Hardware Vault')
    await walletDialog.locator('#wallet-address').fill('endereco-invalido')
    await walletDialog.getByRole('button', { name: 'Salvar carteira' }).click()
    await expect(walletDialog.getByText(/Informe um endereço Ethereum válido/)).toBeVisible()

    await walletDialog.locator('#wallet-address').fill('0x1122334455667788990011223344556677889900')
    await walletDialog.getByRole('button', { name: 'Salvar carteira' }).click()
    await expect(page.getByText('Hardware Vault')).toBeVisible()

    // Promover a nova carteira para principal e persistir após reload
    const vaultCard = page.locator('.rounded-xl', { hasText: 'Hardware Vault' })
    await vaultCard.getByRole('button', { name: 'Tornar principal' }).click()
    await expect(page.getByText(/definida como carteira principal/)).toBeVisible()

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByText('Hardware Vault')).toBeVisible()

    // Remover até restar apenas 1 carteira e validar bloqueio do botão Remover
    const removeButtons = page.getByRole('button', { name: 'Remover' })
    let count = await removeButtons.count()
    while (count > 1) {
      await removeButtons.last().click()
      await expect(removeButtons).toHaveCount(count - 1)
      count = await removeButtons.count()
    }
    await expect(removeButtons.first()).toBeDisabled()
  })
})
