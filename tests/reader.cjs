const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {chromium} = require('playwright');
const {createServer} = require('./server.cjs');
const root = path.resolve(__dirname, '..');

async function checkOlderArtwork(browser, url) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(url + 'manifest.webmanifest');
    await page.evaluate(async scope => {
      const old = await caches.open('pedling-reader:' + scope + ':legacy-test');
      const sections = await (await fetch('content/v16.json')).json();
      const block = sections.flatMap(s => s.blocks).find(b => b.illustration);
      const image = await fetch(block.illustration.src);
      block.illustration.src = 'assets/illustrations/v16/retired-portrait.webp';
      await old.put(block.illustration.src, image);
      await old.put('content/v16.json', new Response(JSON.stringify(sections), {headers:{'Content-Type':'application/json'}}));
      await navigator.serviceWorker.register('sw.js');
      await navigator.serviceWorker.ready;
    }, url);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.evaluate(() => new Promise((resolve, reject) => {
      navigator.serviceWorker.addEventListener('message', function finished({data}) {
        if (data.type !== 'offline-inventory') return;
        navigator.serviceWorker.removeEventListener('message', finished);
        if (data.failed) reject(new Error('Volume download failed'));
        else resolve();
      });
      navigator.serviceWorker.controller.postMessage({type:'offline-save', id:'v32'});
    }));
    await context.setOffline(true);
    const magic = await page.evaluate(async () => {
      const older = await (await fetch('content/v16.json')).json();
      const image = older.flatMap(s => s.blocks).find(b => b.illustration).illustration.src;
      const bytes = await (await fetch(image)).arrayBuffer();
      return new TextDecoder().decode(bytes.slice(8, 12));
    });
    assert.equal(magic, 'WEBP');
    console.log('Verified that updating one volume preserves retired artwork referenced by another saved edition.');
  } finally { await context.close(); }
}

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
  const sharedArtwork = '/assets/illustrations/v21/p0703.webp';
  const server = createServer({failOnce:sharedArtwork});
  const volumeRequests = new Set();
  server.on('request', req => {
    const volume = req.url.match(/\/content\/(v\d\d)\.json/);
    if (volume) volumeRequests.add(volume[1]);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch(process.env.PEDLING_BROWSER_PATH ? {executablePath:process.env.PEDLING_BROWSER_PATH} : {});
  try {
    const context = await browser.newContext({viewport:{width:390,height:844}, hasTouch:true, reducedMotion:'reduce'});
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    const ready = () => page.waitForFunction(() => typeof readerReady !== 'undefined' && readerReady && !restoringPosition && !parkFrame);
    const url = 'http://127.0.0.1:' + server.address().port + '/Pedling/';
    await page.goto(url);
    await ready();
    await page.waitForFunction(() => !document.getElementById('offlineVolume').disabled);
    assert.deepEqual([...volumeRequests], ['v01']);
    assert.equal(await page.evaluate(async () => (await (await caches.open('pedling-reader:' +
      (await navigator.serviceWorker.ready).scope + ':downloads')).keys()).length), 0);
    await page.getByRole('button', {name:'Enter — Pedling Choekhor'}).click();
    await page.locator('#welcomeVolume').selectOption(volumes[1].id);
    await page.getByRole('button', {name:'Proceed to the Text'}).click();
    await page.waitForFunction(tab => state.activeTab === tab, volumes[1].id);
    assert.equal(await page.locator('#contentArea .tib').first().isVisible(), true);
    await page.getByRole('button', {name:'Offline reading',exact:true}).click();
    const choices = page.getByRole('combobox', {name:'Offline download'});
    assert.match(await choices.locator('option[value=all]').textContent(), /Entire collection · [\d.,]+ MB/);
    await choices.selectOption('v22');
    assert.match(await page.locator('#offlineSize').textContent(), /MB including reader, fonts and images/);
    await page.locator('#offlineSave').click();
    await page.getByRole('button', {name:'Retry download'}).click({timeout:90000});
    await page.waitForFunction(() => document.getElementById('offlineStatus').textContent.includes('1 of 32 volumes available'), null, {timeout:120000});
    assert.deepEqual([...volumeRequests].sort(), ['v01','v02','v22']);
    assert.match(await choices.locator('option[value=v22]').textContent(), /saved/);
    assert.ok(await page.evaluate(async file => !!await caches.match(new URL('.' + file, location.href), {ignoreSearch:true}), sharedArtwork));

    // With only v22 saved, an offline launch can recover from a last-online
    // place in v28 and still search the available text and load its artwork.
    await page.evaluate(() => {
      const key = 'pedling-reader-settings';
      const settings = JSON.parse(localStorage.getItem(key));
      settings.activeTab = 'v28';
      localStorage.setItem(key, JSON.stringify(settings));
    });
    await context.setOffline(true);
    const single = await context.newPage();
    await single.goto(url);
    await single.waitForFunction(() => typeof readerReady !== 'undefined' && readerReady && state.activeTab === 'v22');
    const imageOK = await single.evaluate(async file => (await fetch('.' + file)).ok, sharedArtwork);
    assert.ok(imageOK);
    await single.locator('#readerSearch').fill('རྡོ་རྗེ');
    await single.waitForFunction(() => searchResults.some(row => row.tab === 'v22') &&
      document.getElementById('searchStatus').textContent.includes('of 32 volumes'), null, {timeout:90000});
    await single.close();
    await context.setOffline(false);
    console.log('Verified opt-in defaults, per-volume sizes, resumable single-volume download, shared artwork and partial offline search.');
    await page.getByRole('button', {name:'Index',exact:true}).click();
    assert.equal(await choices.isVisible(), false);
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
    await page.getByRole('button', {name:'Offline reading',exact:true}).click();
    await choices.selectOption('all');
    assert.match(await page.locator('#offlineSize').textContent(), /to download/);
    await page.locator('#offlineSave').click();
    await page.locator('#offlineProgress').waitFor({state:'visible'});
    await page.locator('[data-tab=OFFLINE]').click();
    assert.match(await page.locator('#offlinePercent').innerText(), /^\d+%$/);
    await page.locator('[data-tab=OFFLINE]').click();
    await page.waitForFunction(() => document.getElementById('offlineStatus').textContent.includes('All 32 volumes'), null, {timeout:300000});
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-tab=OFFLINE]').evaluate(button => button === document.activeElement), true);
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
    await page.waitForFunction(bid => typeof readerReady !== 'undefined' && readerReady && document.activeElement?.id === bid &&
      state.activeTab === bid.slice(0,3), offlineTitle);
    assert.deepEqual(errors,[]);
    console.log('Verified entrance, 32-volume index, search, page navigation, rotation, theme, fullscreen, split panes, source folios, saved volume, and offline switching and search.');
    await checkOlderArtwork(browser, url);
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
