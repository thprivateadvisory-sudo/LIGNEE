// Génère le carnet des modèles de doudous : node catalogue/generer-doudous.js
// Sortie : catalogue/Lignee-choisir-son-doudou.pdf (A4), à envoyer après la commande. Nécessite Playwright et Chromium.
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const ici = __dirname;
  const nav = await chromium.launch();
  const page = await nav.newPage();
  await page.goto('file://' + path.join(ici, 'doudous.html'), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const sortie = path.join(ici, 'Lignee-choisir-son-doudou.pdf');
  await page.pdf({ path: sortie, format: 'A4', printBackground: true, preferCSSPageSize: true });
  if (process.argv.includes('--apercu')) {
    await page.setViewportSize({ width: 820, height: 1200 });
    const pages = await page.$$('section.page');
    for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: path.join(process.argv[process.argv.indexOf('--apercu') + 1], `p${i + 1}.png`) });
  }
  await nav.close();
  console.log(sortie);
})();
