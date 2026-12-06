const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {chromium, webkit} = require('playwright');
const {createServer} = require('./server.cjs');

async function main() {
  const source = {window:{}};
  const root = path.resolve(__dirname, '..');
  vm.runInNewContext(fs.readFileSync(path.join(root, 'content/volumes.js'), 'utf8'), source);
  const volumes = Array.from(source.window.PEDLING_VOLUMES);
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const reader = process.env.PEDLING_TEST_URL || 'http://127.0.0.1:' + server.address().port + '/Pedling/';
  const engine = process.env.PEDLING_TEST_ENGINE === 'webkit' ? webkit : chromium;
  const browser = await engine.launch(process.env.PEDLING_BROWSER_PATH ? {executablePath:process.env.PEDLING_BROWSER_PATH} : {});
  try {
    const page = await browser.newPage({viewport:{width:1150,height:850}, serviceWorkers:'block', reducedMotion:'reduce'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const catalogue = new URL('catalogue.html', reader).href;
    await page.goto(catalogue);
    const published = await page.locator('details.volume').evaluateAll(groups => groups.map(group => ({
      id:group.id, subject:group.querySelector('.subject [lang="bo"]').textContent,
      english:group.querySelector('.subject [lang="en"]').textContent,
      texts:[...group.querySelectorAll('a.text-link')].map(link => [
        link.getAttribute('href'), link.querySelector('[lang="bo"]').textContent, link.querySelector('[lang="en"]').textContent
      ])
    })));
    assert.equal(published.length, volumes.length);
    for (const [i, volume] of volumes.entries()) {
      const en = JSON.parse(fs.readFileSync(path.join(root, 'content/catalogue/en-' + volume.id + '.json'), 'utf8'));
      assert.deepEqual(published[i], {
        id:volume.id, subject:volume.subject, english:en.subject,
        texts:Array.from(volume.index, entry => ['./#' + entry.bid, entry.title, en.titles[entry.bid]])
      });
    }
    const whispers = page.locator('a[href="./#v06-p0503"]');
    assert.equal(await whispers.locator('[lang=en]').textContent(), 'The Secret Whispers of the Dakinis');
    assert.match(await whispers.locator('.edition-note').textContent(), /English translation by Andrzej/);
    assert.match(await page.locator('a[href="./#v23-p0397"] .edition-note').textContent(), /Sections translated/);
    const english = page.getByRole('checkbox', {name:'Show English'});
    assert.equal(await english.isChecked(), true);
    await page.getByRole('combobox', {name:'Volume'}).selectOption('v31');
    const title = page.locator('a[href="./#v31-p0145"]');
    assert.equal(await title.locator('.english').isVisible(), true);
    const columns = () => title.evaluate(link => {
      const [bo,en] = link.children;
      return {side:en.offsetLeft >= bo.offsetLeft + bo.offsetWidth - 1, stacked:en.offsetTop >= bo.offsetTop + bo.offsetHeight - 1};
    });
    assert.equal((await columns()).side, true);
    await page.setViewportSize({width:375,height:812});
    assert.equal((await columns()).stacked, true);
    await english.uncheck();
    assert.equal(await page.locator('#v31 .subject .english').isVisible(), false);
    assert.equal(await title.locator('.english').isVisible(), false);
    assert.equal(await title.locator('[lang=bo]').isVisible(), true);
    await page.reload();
    assert.equal(await english.isChecked(), false);
    await english.check();

    async function expectDestination(bid) {
      await page.waitForFunction(bid => {
        if (!window.TABS_DATA || !readerReady || restoringPosition || parkFrame || pageLayoutFrame) return false;
        const block = document.getElementById(bid);
        if (document.activeElement !== block || state.activeTab !== bid.split('-')[0]) return false;
        const bounds = block.getBoundingClientRect();
        return bounds.bottom > readerLine() - 3 && bounds.top < innerHeight &&
          (state.readingMode === 'pages' || Math.abs(bounds.top - readerLine()) < 4);
      }, bid, {timeout:60000});
      assert.equal(await page.locator('#ykLoader, #welcomeCard.open').count(), 0);
    }

    await title.locator('.english').click();
    await expectDestination('v31-p0145');
    await page.goBack();
    assert.equal(await title.isVisible(), true);
    // A returning reader can arrive in paged mode with another volume saved.
    await page.evaluate(() => {
      const key = 'pedling-reader-settings';
      const settings = JSON.parse(localStorage.getItem(key));
      Object.assign(settings, {activeTab:'v01',readingMode:'pages',isDark:true});
      localStorage.setItem(key, JSON.stringify(settings));
    });
    await page.goto(catalogue + '#v06');
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    const other = volumes[5].index[3].bid;
    await page.locator('a[href="./#' + other + '"] [lang=bo]').click();
    await expectDestination(other);
    assert.equal(await page.evaluate(() => readingPage.section), 3);
    await page.goto(reader + '#v31-p0145');
    await expectDestination('v31-p0145');
    const header = page.locator('#appHeader .header-lead');
    const intro = header.getByRole('button', {name:'Introduction',exact:true});
    const headerCatalogue = header.getByRole('link', {name:'Catalogue',exact:true});
    assert.equal(await headerCatalogue.isVisible(), true);
    await intro.click();
    const dialog = page.getByRole('dialog', {name:'Introduction',exact:true});
    const introCatalogue = dialog.getByRole('link', {name:'Browse the catalogue'});
    assert.equal(await introCatalogue.isVisible(), true);
    await introCatalogue.click();
    assert.equal(new URL(page.url()).hash, '#v31');
    await page.goto(reader + '#v31-p0145');
    await expectDestination('v31-p0145');
    await headerCatalogue.click();
    assert.equal(new URL(page.url()).hash, '#v31');
    assert.equal(await page.locator('#v31').getAttribute('open'), '');
    assert.deepEqual(errors, []);
    console.log('Verified 32 bilingual subjects and 1,112 title links, both language settings, mobile and desktop layouts, fresh and returning reader links, page mode and Back.');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
