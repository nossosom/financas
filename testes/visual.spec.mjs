// Comparação de visual: tira foto das telas principais (tema claro e escuro) e compara com as fotos
// da versão anterior do site. Serve para mudança de código que não deveria mexer no visual (limpezas, divisões).
// Só roda com VISUAL=1 (fluxo "Comparar visual"); no teste normal fica de fora.
import { test, expect } from '@playwright/test';
import { servidorFalso, PESSOAS } from './falso.mjs';

test.skip(!process.env.VISUAL, 'só na comparação de visual');

const AGORA = new Date(Number(process.env.VISUAL_AGORA || 0) * 1000 || Date.now());
const aba = (v) => async (page) => { await page.click(`nav button[data-v="${v}"]`); };
const TELAS = [
  ['entrar', null],
  ['pagar', 'admin'],
  ['resumo', 'admin', aba('resumo')],
  ['saldo', 'admin', aba('saldo')],
  ['fixas', 'admin', aba('fixas')],
  ['mais', 'admin', aba('mais')],
  ['conta', 'admin', async (page) => { await page.locator('#main').getByText('Luz').first().click(); }],
  ['membro', 'membro'],
];

for (const tema of ['dark', 'light']) {
  for (const [nome, pessoa, extra] of TELAS) {
    test(`${nome} (${tema})`, async ({ page }) => {
      await page.clock.setFixedTime(AGORA);
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: tema });
      await servidorFalso(page, new Set());
      await page.addInitScript((cod) => {
        let semente = 7;
        Math.random = () => ((semente = (semente * 16807) % 2147483647) - 1) / 2147483646;
        if (cod && !sessionStorage.getItem('teste')) { sessionStorage.setItem('teste', '1'); localStorage.setItem('fin_cod', JSON.stringify(cod)); }
      }, pessoa ? PESSOAS[pessoa].codigo : null);
      await page.goto('index.html');
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      if (extra) { await page.waitForTimeout(500); await extra(page); await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {}); }
      await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });
      await page.waitForTimeout(1500);
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(300);
      await expect(page).toHaveScreenshot(`${nome}-${tema}.png`, { fullPage: true, animations: 'disabled', caret: 'hide', maxDiffPixels: 0 });
    });
  }
}
