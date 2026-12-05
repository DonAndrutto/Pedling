const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const {createServer} = require('./server.cjs');

// The dagger sits beside prose, the illustrated pecha is wide, and the stupa is tall.
const folios = ['v03-p0677', 'v04-p0650', 'v20-p0835'];

async function verifyInlineGlyph(page, bid) {
  const lettering = page.locator('#' + bid + ' .lettering-link img').first();
  const glyph = await lettering.evaluate(async image => {
    image.loading = 'eager';
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let transparent = false, ink = false;
    for (let i = 0; i < pixels.length; i += 4) {
      transparent ||= pixels[i + 3] === 0;
      ink ||= pixels[i + 3] > 128 && pixels[i] < 128;
    }
    return {transparent, ink, em:image.getBoundingClientRect().height / parseFloat(getComputedStyle(image).fontSize)};
  });
  assert.ok(glyph.transparent && glyph.ink, 'the inline glyph should have transparent paper and visible ink');
  assert.ok(glyph.em > 0 && glyph.em <= 1.16, 'the inline glyph should fit the Tibetan line');
}

async function verifyReportedFolio(page) {
  await verifyInlineGlyph(page, 'v04-p0650');
  const portrait = page.locator('#v04-p0650 .source-illustration, [data-figure-for="v04-p0650"] .source-illustration');
  const inlineSource = await portrait.locator('img').evaluate(async image => {
    image.loading = 'eager';
    await image.decode();
    return {url:image.currentSrc, ratio:image.naturalWidth / image.naturalHeight};
  });
  assert.ok(inlineSource.ratio < 1, 'the figure at this folio should display the complete portrait');
  const opened = page.waitForEvent('popup');
  await portrait.click();
  const scan = await opened;
  try {
    await scan.waitForLoadState();
    assert.notEqual(scan.url(), inlineSource.url);
    const ratio = await scan.locator('img').evaluate(async image => {
      await image.decode();
      return image.naturalWidth / image.naturalHeight;
    });
    assert.ok(ratio > 4.5 && ratio < 5.1, 'the portrait should open its full pecha folio');
  } finally {
    await scan.close();
  }
}

async function measureFigure({bid, mode}) {
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const tab = bid.slice(0, 3);
  const split = mode === 'split';
  if (split) await jumpSplitPaneToBlock('A', tab, bid);
  else await switchTab(tab);
  await nextFrame();
  const area = document.getElementById(split ? 'splitPaneBodyA' : 'contentArea');
  const id = split ? 'split-A-' + bid : bid;
  const image = area.querySelector('#' + id + ' .source-illustration img, [data-figure-for="' + id + '"] .source-illustration img');
  if (!image) throw new Error('Missing illustration for ' + bid);
  image.loading = 'eager';
  await image.decode();
  await document.fonts.ready;
  if (mode === 'pages') {
    // The folio text and the accompanying figure may occupy different columns.
    layoutReadingPage({block:image});
    await nextFrame();
    const left = area.getBoundingClientRect().left + 16;
    const offset = Math.floor((image.getBoundingClientRect().left - left + 1) / readingPage.stride);
    if (offset) {
      readingPage.index += offset;
      if (readingPage.index < 0 || readingPage.index >= readingPage.count) throw new Error('Figure outside page range: ' + bid);
      showReadingPage();
    }
  } else {
    image.scrollIntoView({block:'center', behavior:'instant'});
    await nextFrame();
  }
  const bounds = area.getBoundingClientRect().toJSON();
  if (mode === 'scroll') {
    bounds.top = document.getElementById('stickyStack').getBoundingClientRect().bottom;
    bounds.bottom = document.querySelector('.bottom-bar').getBoundingClientRect().top;
  }
  if (mode !== 'pages') {
    const box = image.getBoundingClientRect();
    const delta = (box.top + box.bottom - bounds.top - bounds.bottom) / 2;
    if (split) area.scrollTop += delta;
    else window.scrollBy({top:delta, behavior:'instant'});
  }
  const box = image.getBoundingClientRect();
  return {
    overflow:Math.max(bounds.left - box.left, box.right - bounds.right, bounds.top - box.top, box.bottom - bounds.bottom),
    width:box.width, height:box.height, ratio:image.naturalWidth / image.naturalHeight
  };
}

async function main() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const engine = process.env.PEDLING_TEST_ENGINE === 'webkit' ? webkit : chromium;
  const browser = await engine.launch(process.env.PEDLING_BROWSER_PATH ? {executablePath:process.env.PEDLING_BROWSER_PATH} : {});
  try {
    for (const [width, height] of [[320,568], [700,330], [1100,800]]) {
      const page = await browser.newPage({viewport:{width,height}, reducedMotion:'reduce', serviceWorkers:'block'});
      await page.goto('http://127.0.0.1:' + server.address().port + '/Pedling/#v04-p0001');
      await page.waitForFunction(() => readerReady && !restoringPosition && !parkFrame);
      if (width === 320) {
        await verifyReportedFolio(page);
        await page.evaluate(() => switchTab('v16'));
        await verifyInlineGlyph(page, 'v16-p0428');
      }
      for (const layout of ['continuous','folios']) {
        await page.evaluate(value => setTextLayout(value), layout);
        for (const mode of ['scroll','pages','split']) {
          if (mode === 'pages') await page.evaluate(() => toggleReadingMode());
          if (mode === 'split') await page.evaluate(() => { toggleReadingMode(); openSplitMode(); });
          for (const bid of folios) {
            const size = await page.evaluate(measureFigure, {bid,mode});
            const sample = [bid,layout,mode,width,height].join(' ');
            assert.ok(size.width > 0 && size.height > 0, sample + ' should be visible');
            assert.ok(size.overflow <= 2, sample + ' extends beyond the reader by ' + size.overflow + ' px');
            assert.ok(Math.abs(size.width / size.height / size.ratio - 1) < .015, sample + ' should retain its aspect ratio');
          }
        }
        await page.evaluate(() => closeSplitMode());
      }
      await page.close();
    }
    console.log('Verified full folio, stupa and inset figures in scroll, page and split modes at three viewport sizes.');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(err => { console.error(err); process.exitCode = 1; });
