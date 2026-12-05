const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {chromium} = require('playwright');
const {createServer} = require('./server.cjs');
const root = path.resolve(__dirname, '..');

async function main() {
  const catalog = {window:{}};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'content/volumes.js'), 'utf8'), catalog);
  const volumes = catalog.window.PEDLING_VOLUMES;
  assert.equal(volumes.length, 32);
  const last = volumes.at(-1);
  const sections = JSON.parse(fs.readFileSync(path.join(root, last.file), 'utf8'));
  const target = sections.flatMap(section => section.blocks)
    .find(block => block.runs.map(run => run.text || '').join('').length > 100);
  const source = target.runs.map(run => run.text || '').join('').normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
  const phrase = source.slice(-60);
  const errors = [];
  const server = createServer({failOnce:'/assets/fonts/EB-Garamond-italic-3.woff2'});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch(process.env.PEDLING_BROWSER_PATH ? {executablePath:process.env.PEDLING_BROWSER_PATH} : {});
  try {
    const context = await browser.newContext({viewport:{width:390,height:844}, hasTouch:true, reducedMotion:'reduce'});
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    const ready = () => page.waitForFunction(() => readerReady && !restoringPosition && !parkFrame);
    const url = 'http://127.0.0.1:' + server.address().port + '/Pedling/';
    await page.goto(url);
    await ready();
    await page.getByRole('button', {name:'Enter — Pedling Choekhor'}).click();
    await page.locator('#welcomeVolume').selectOption(volumes[1].id);
    await page.getByRole('button', {name:'Proceed to the Text'}).click();
    await page.waitForFunction(tab => state.activeTab === tab, volumes[1].id);
    assert.equal(await page.locator('#contentArea .tib').first().isVisible(), true);
    await page.getByRole('button', {name:'Index',exact:true}).click();
    assert.equal(await page.locator('#indexList details').count(), 32);
    const group = page.locator('#indexList details[data-volume="' + last.id + '"]');
    await group.locator('summary').click();
    await group.locator('.index-item').last().click();
    await page.waitForFunction(tab => state.activeTab === tab, last.id);
    await ready();
    await page.locator('#btnPage').click();
    assert.equal(await page.locator('#btnPage').getAttribute('aria-pressed'), 'true');
    const old = await page.evaluate(() => [readingPage.section, readingPage.index]);
    // A short final text can already be on the volume's last screen after reflow.
    await page.keyboard.press(await page.locator('#btnNextPage').isDisabled() ? 'ArrowLeft' : 'ArrowRight');
    const turned = await page.evaluate(() => [readingPage.section, readingPage.index]);
    assert.notDeepEqual(turned,old);
    await page.setViewportSize({width:844,height:390});
    await ready();
    await page.locator('#btnTheme').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await page.locator('#btnFS').click();
    assert.equal(await page.locator('.reader-toolbar .bar-btn:visible').count(),1);
    await page.locator('#btnFS').click();
    await page.locator('#btnPage').click();
    await page.setViewportSize({width:1100,height:780});
    await page.locator('#readerSearch').fill(phrase);
    await page.waitForFunction(tab => searchResults.some(row => row.tab === tab), last.id, {timeout:120000});
    const lastCode = last.id.slice(1) + ' ' + last.tibetan;
    const result = page.locator('.search-result').filter({has:page.locator('.search-result-volume',{hasText:lastCode})}).first();
    await result.click();
    await ready();
    await page.locator('#btnSettings').click();
    await page.locator('#textLayout').selectOption('folios');
    await page.locator('#sourceFolios').check();
    await page.locator('label[for="splitMasterToggle"]').click();
    await page.locator('#settingsClose').click();
    await page.locator('#splitVolumeB').selectOption(volumes[3].id);
    await page.waitForFunction(tab => !!document.querySelector('#splitPaneBodyB [data-split-tab="' + tab + '"] .tib'), volumes[3].id);
    assert.equal(await page.locator('#splitPaneBodyB .source-folio').first().isVisible(),true);
    await page.locator('#btnSplitSwap').click();
    assert.equal(await page.locator('#splitVolumeA').inputValue(),volumes[3].id);
    await page.locator('#btnSplitClose').click();
    console.log('Verified online index, cross-volume search, reader controls, and split panes.');
    await page.waitForFunction(() => !document.getElementById('offlineRetry').hidden, null, {timeout:300000});
    await page.getByRole('button', {name:'Index',exact:true}).click();
    await page.locator('#offlineRetry').click();
    await page.waitForFunction(() => document.getElementById('offlineStatus').textContent.includes('available offline') ||
      !document.getElementById('offlineRetry').hidden, null, {timeout:300000});
    assert.match(await page.locator('#offlineStatus').textContent(), /available offline/);
    await page.getByRole('button', {name:'Index',exact:true}).click();
    await page.evaluate(() => rememberPosition());
    await context.setOffline(true);
    await page.reload();
    await ready();
    assert.equal(await page.evaluate(() => state.activeTab),last.id);
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await page.locator('#currentVolumeBtn').click();
    await page.locator('#collectionMenu button[data-volume="' + volumes[17].id + '"]').click();
    await page.waitForFunction(tab => state.activeTab === tab, volumes[17].id);
    await ready();
    await page.locator('#readerSearch').fill(phrase);
    await page.waitForFunction(tab => searchResults.some(row => row.tab === tab), last.id, {timeout:120000});
    await page.getByRole('link', {name:'Catalogue',exact:true}).click();
    await page.getByRole('combobox', {name:'Volume'}).selectOption(last.id);
    const offlineTitle = last.index[2].bid;
    await page.locator('a[href="./#' + offlineTitle + '"] .english').click();
    await page.waitForFunction(bid => readerReady && document.activeElement?.id === bid &&
      state.activeTab === bid.slice(0,3), offlineTitle);
    assert.deepEqual(errors,[]);
    console.log('Verified entrance, 32-volume index, search, page navigation, rotation, theme, fullscreen, split panes, source folios, saved volume, and offline switching and search.');
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
