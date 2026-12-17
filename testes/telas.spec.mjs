// Abre o app como pessoas diferentes (admin e membro), com um servidor falso,
// passa por todas as abas e falha se aparecer qualquer erro de JavaScript. Roda no GitHub antes de publicar.
import { test, expect } from '@playwright/test';
import { servidorFalso, PESSOAS } from './falso.mjs';

const desconhecidas = new Set();

async function preparar(page, pessoa) {
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')));
  page.on('console', (m) => { if (m.type() === 'error' && /(TypeError|ReferenceError|SyntaxError|is not defined|is not a function|Cannot read)/.test(m.text())) erros.push('console: ' + m.text().slice(0, 300)); });
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await servidorFalso(page, desconhecidas);
  if (pessoa) await page.addInitScript((cod) => { if (!sessionStorage.getItem('teste')) { sessionStorage.setItem('teste', '1'); localStorage.setItem('fin_cod', JSON.stringify(cod)); } }, PESSOAS[pessoa].codigo);
  return erros;
}
const calma = (page) => page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {}).then(() => page.waitForTimeout(400));

test.afterAll(() => { if (desconhecidas.size) console.log('Ações que o servidor falso ainda não conhece: ' + [...desconhecidas].sort().join(', ')); });

test('entrar com o código mostra as contas do mês', async ({ page }) => {
  const erros = await preparar(page, null);
  await page.goto('index.html');
  await expect(page.locator('#cod')).toBeVisible();
  await page.fill('#cod', PESSOAS.admin.codigo);
  await page.click('#entrar');
  await expect(page.locator('#app')).toBeVisible();
  await expect(page.locator('#main')).toContainText('Luz');
  expect(erros).toEqual([]);
});

test('código errado avisa e não entra', async ({ page }) => {
  const erros = await preparar(page, null);
  await page.goto('index.html');
  await page.fill('#cod', '0000');
  await page.click('#entrar');
  await expect(page.locator('#lerr')).toContainText('Código');
  await expect(page.locator('#app')).toBeHidden();
  expect(erros).toEqual([]);
});

for (const pessoa of Object.keys(PESSOAS)) {
  test(`${pessoa}: todas as abas abrem sem erro`, async ({ page }) => {
    const erros = await preparar(page, pessoa);
    await page.goto('index.html');
    await expect(page.locator('#app')).toBeVisible();
    await calma(page);
    for (const b of await page.locator('nav button:visible').all()) {
      const v = await b.getAttribute('data-v');
      await b.click();
      await calma(page);
      if (v !== 'mercado') expect(await page.locator('#main').innerText(), `aba ${v} vazia`).not.toEqual('');
    }
    await page.click('nav button[data-v="pagar"]');  // o mês só aparece nas abas do mês
    await calma(page);
    await page.click('#mAnt');
    await calma(page);
    await page.click('#mTit');
    await calma(page);
    expect(erros).toEqual([]);
  });
}

test('admin: abrir uma conta e a busca sem erro', async ({ page }) => {
  const erros = await preparar(page, 'admin');
  await page.goto('index.html');
  await expect(page.locator('#main')).toContainText('Luz');
  await calma(page);
  await page.locator('#main').getByText('Luz').first().click();
  await calma(page);
  await page.keyboard.press('Escape');
  await page.click('#busca');
  await calma(page);
  expect(erros).toEqual([]);
});
