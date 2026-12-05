const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {createServer} = require('./server.cjs');

const gaa = '03 ག - ཟབ་ཆོས་བླ་མ་ནོར་བུ་རྒྱ་མཚོའི་ཆོས་སྐོར་སྨད་ཆ་';
const chaa = '06 ཆ - རྫོགས་ཆེན་ཀུན་བཟང་དགོངས་འདུས་ཀྱི་ཆོས་སྡེ་སྨད་ཆ་';
const daa = '11 ད - ཚེ་ཁྲིད་རྡོ་རྗེའི་ཕྲེང་བའི་ཆོས་སྡེ་དང་ ཚེ་སྒྲུབ་ནོར་བུ་ལམ་ཁྱེར་དང༌། རྟ་མགྲིན་དམར་པོ་དྲེགས་པ་ཟིལ་གནོན། རྟ་མགྲིན་ནག་པོ་ལྕགས་རལ་ཅན་གྱི་ཆོས་སྡེ་བཅས།';
const title = '༄༅། །བཀའ་འགྱུར་རིན་པོ་ཆེའི་བཀླག་ལུང་གི་ཐོབ་ཡིག་སྐལ་བཟང་འབྲས་བུའི་དགའ་སྟོན་བཞུགས་སོ།།';
const joined = 'མི་ཡང་འཛམ་བུའི་གླིང་པ།';

async function main() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch(process.env.PEDLING_BROWSER_PATH ? {executablePath:process.env.PEDLING_BROWSER_PATH} : {});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(process.env.PEDLING_TEST_URL || 'http://127.0.0.1:' + server.address().port + '/Pedling/');
    const ready = () => page.waitForFunction(() => readerReady && !restoringPosition && !parkFrame && !pageLayoutFrame);
    const chooseVolume = async id => {
      await page.locator('#currentVolumeBtn').click();
      await page.locator('#collectionMenu [data-volume="' + id + '"]').click();
      await page.waitForFunction(tab => state.activeTab === tab, id);
      await ready();
    };
    await ready();
    await page.getByRole('button', {name:'Enter — Pedling Choekhor'}).click();
    const picker = page.locator('#welcomeVolume');
    assert.equal(await picker.locator('option[value=v03]').textContent(), gaa);
    assert.equal(await picker.locator('option[value=v06]').textContent(), chaa);
    assert.equal(await picker.locator('option[value=v11]').textContent(), daa);
    await picker.selectOption('v06');
    await page.getByRole('button', {name:'Proceed to the Text'}).click();
    await page.waitForFunction(() => state.activeTab === 'v06');
    assert.equal(await page.locator('#volumeLabel').innerText(), chaa);
    assert.equal(await page.locator('#introAboutBody a').getAttribute('href'), 'https://ewam.arybszleger.com');
    await page.getByRole('button', {name:'Index',exact:true}).click();
    assert.equal(await page.locator('details[data-volume=v03] summary').innerText(), gaa);
    const index = page.locator('details[data-volume=v31]');
    await index.locator('summary').click();
    await index.getByRole('button', {name:title,exact:true}).click();
    await ready();
    assert.match(await page.locator('#v31-p0145 .tib').innerText(), /སཱབྲྀཏྟ/);

    // These three joins need different handling: a portrait caption interrupts
    // a sentence, a page ends inside a syllable, and a chant uses spaces.
    for (const [volume, block, phrase] of [
      ['v01', 'v01-p0102', 'བདག་ཅག་གཉིས་ལ་གནང་བ་ཡི༔'],
      ['v20', 'v20-p0820', 'གཏུམ༌པོ༌གསང༌བའི༌'],
      ['v27', 'v27-p0514', 'ནིའི ཡེའེ ཡའ ནས']
    ]) {
      await chooseVolume(volume);
      const passage = await page.locator('#' + block).evaluate(el => el.parentElement.innerText);
      assert.ok(passage.includes(phrase), block + ' should read continuously across the join');
      if (volume === 'v01') {
        assert.match(await page.locator('[data-figure-for="v01-p0102"] figcaption').innerText(), /ཐོག་མའི་མགོན་པོ/);
      }
    }
    await page.locator('#readerSearch').fill(joined);
    const result = page.locator('.search-result').filter({hasText:joined}).first();
    await result.click({timeout:90000});
    await ready();
    await page.waitForFunction(phrase => [...(CSS.highlights.get('search-match') || [])]
      .some(range => range.toString() === phrase), joined);
    const phraseVisible = await page.locator('#v21-p0222').evaluate((block, phrase) =>
      block.parentElement.innerText.includes(phrase), joined);
    assert.equal(phraseVisible, true);

    await page.locator('#btnSettings').click();
    await page.locator('#textLayout').selectOption('folios');
    await page.locator('#sourceFolios').check();
    await page.locator('#settingsClose').click();
    assert.match(await page.locator('#v21-p0223 .tib').innerText(), /^༄༅། །པ།/);
    await chooseVolume('v28');
    assert.equal(await page.locator('#v28-p0024 .source-folio').textContent(), '24 པད་གླིང་གསུམ་པ་ཚུལ་ཁྲིམས་རྡོ་རྗེ།');
    await page.reload();
    await ready();
    assert.equal(await page.locator('#textLayout').inputValue(), 'folios');
    assert.equal(await page.locator('#sourceFolios').isChecked(), true);
    await page.locator('#btnSettings').click();
    await page.locator('#sourceFolios').uncheck();
    await page.locator('#settingsClose').click();
    assert.equal(await page.locator('#v28-p0024 .source-folio').isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('Verified Tibetan volume and index titles, the Ewam link, continuous cross-folio search, original folios, and saved labels.');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
