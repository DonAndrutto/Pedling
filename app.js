
// ══════════════════════════════════════════════════════
// LANGUAGES
//
// Everything the app says in a language other than Tibetan
// lives in one of two places:
//
//   UI_STRINGS[lang]   — the interface chrome (this block)
//   CONTENT_<LANG>     — the liturgy itself, keyed by block id
//                        (right after TABS_DATA below)
//
// English is the base: any key missing from another language
// falls back to it, so a partial translation still renders.
// To add a language, register it in LANGS, add a UI_STRINGS
// entry and a CONTENT_* bundle, then list it in CONTENT_L10N.
// ══════════════════════════════════════════════════════

// Register additional interface languages when their content is available.
const LANGS = { en: { code: "EN", name: "English", htmlLang: "en" } };

const UI_STRINGS = {
  en: {
    docTitle: 'Pedling Choekhor',
    loaderEnter: 'Enter — Pedling Choekhor',
    loaderHint: 'Tap or press Enter',
    appTitle: 'Pedling Choekhor',

    langMenu: 'Language',
    langTib: 'TIB',
    langPho: 'PHO',
    langTrans: 'ENG',

    introduction: 'Introduction',
    catalogue: 'Catalogue',
    browseCatalogue: 'Browse the catalogue',
    introAbout: 'About the Text',
    introHowTo: 'How to Use',
    introExpand: 'Read more',
    introCollapse: 'Show less',
    introDismiss: 'Tap outside to close',
    introCloseBtn: 'Close introduction',
    welcomeReadFull: 'Read the full introduction',
    welcomeProceed: 'Proceed to the Text',

    volumePicker: 'Choose volume',
    tabIndex: 'Index',

    indexHeading: 'Sections',

    repeated: 'Repeated',
    repeatedHint: 'This passage is recited repeatedly',

    barSlower: 'Slower',
    barPlayPause: 'Play/Pause',
    barFaster: 'Faster',
    barFullscreen: 'Fullscreen',
    barTilt: 'Tilt scroll',
    barTheme: 'Toggle theme',
    barSmaller: 'Smaller text',
    barLarger: 'Larger text',
    barPages: 'Page turning mode',
    barSplit: 'Split screen',
    scrollTop: 'Beginning of this title; tap again for the previous title',

    dlgDone: 'Done',

    settings: 'Settings',
    close: 'Close',

    /* Help overlay. Every other control it names borrows the string
       already used for that control above, so nothing on screen ever
       carries two different names. Only the three script toggles need
       their own: their faces read TIB / PHO / ENG, which is the thing
       the overlay exists to spell out. */
    helpTitle: 'Help',
    helpDismiss: 'Tap anywhere to close',
    helpBeginning: 'Beginning of title',
    helpTib: 'Tibetan',
    helpPho: 'Phonetics',
    helpEng: 'Translation'
  }
};

// Interface string for the active language, falling back to English.
function t(key) {
  const cur = UI_STRINGS[state.lang];
  if (cur && cur[key] !== undefined) return cur[key];
  const en = UI_STRINGS.en;
  return (en && en[key] !== undefined) ? en[key] : key;
}

// ══════════════════════════════════════════════════════
// STATE
// ══════════════════════════════════════════════════════

const STORAGE_KEY = 'pedling-reader-settings';

let state = loadState();

function defaultState() {
  return {
    // Master language. Drives the interface chrome, the section titles and
    // which translation / phonetic transcription the recitations are shown in.
    lang: 'en',
    fontSize: 16,
    isDark: false,
    showTibetan: true,
    showPhonetics: false,
    showTranslation: false,
    activeTab: VOLUMES[0].id,
    showSourceFolios: false,
    textLayout: 'continuous',
    positions: {},
    hasEntered: false,
    scrollSpeed: 2,
    readingMode: 'scroll',

  };
}

function loadState() {
  try {
    const s = localStorage.getItem(STORAGE_KEY);
    const d = defaultState();
    if (!s) return d;
    const parsed = JSON.parse(s);
    const merged = { ...d, ...parsed };
    if (!volumeById.has(merged.activeTab)) merged.activeTab = d.activeTab;
    if (!merged.positions || typeof merged.positions !== 'object' || Array.isArray(merged.positions)) merged.positions = {};
    if (!Number.isFinite(merged.fontSize)) merged.fontSize = d.fontSize;
    merged.fontSize = Math.max(12, Math.min(40, merged.fontSize));
    if (!['scroll', 'pages'].includes(merged.readingMode)) merged.readingMode = 'scroll';
    if (!['folios', 'continuous'].includes(parsed.textLayout)) {
      merged.textLayout = merged.showSourceFolios ? 'folios' : 'continuous';
    }
    if (!LANGS[merged.lang]) merged.lang = 'en';
    return merged;
  } catch { return defaultState(); }
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
}

// ══════════════════════════════════════════════════════
// DATA
// ══════════════════════════════════════════════════════

// Imported source paragraphs, original run colors and inline image positions.
// IDs remain stable for future translations and language-specific phonetics.
const CONTENT_L10N = {};

function localizedBlock(id) {
  const bundle = CONTENT_L10N[state.lang];
  return (bundle && bundle.blocks && bundle.blocks[id]) || null;
}

// One field of a content block ('translation', 'phonetics', 'caption', …).
function blockText(b, field) {
  const loc = localizedBlock(b.id);
  if (loc && loc[field]) return loc[field];
  return b[field];
}

function sectionTitle(sec) {
  const bundle = CONTENT_L10N[state.lang];
  const titles = bundle && bundle.sectionTitles;
  if (titles && titles[sec.id]) return titles[sec.id];
  return sec.title;
}

// A section's blocks, minus any the active language's edition leaves out.
function sectionBlocks(sec) {
  const bundle = CONTENT_L10N[state.lang];
  const omit = bundle && bundle.omit;
  if (!omit || !omit.length) return sec.blocks;
  return sec.blocks.filter(b => omit.indexOf(b.id) === -1);
}

// ══════════════════════════════════════════════════════
// MASTER LANGUAGE
// ══════════════════════════════════════════════════════

function renderLangMenu() {
  const menu = document.getElementById('langMenu');
  if (!menu) return;
  menu.setAttribute('aria-label', t('langMenu'));
  menu.innerHTML = Object.keys(LANGS).map(code => {
    const l = LANGS[code];
    const on = code === state.lang;
    return '<button type="button" role="menuitemradio" aria-checked="' + on + '"' +
      ' onclick="setLanguage(\'' + code + '\')">' +
      '<span>' + esc(l.name) + '</span>' +
      '<span class="lang-code">' + esc(l.code) + '</span>' +
      '</button>';
  }).join('');
}

function toggleLangMenu() {
  const sel = document.getElementById('langSelect');
  const open = !sel.classList.contains('open');
  sel.classList.toggle('open', open);
  document.getElementById('langSelectBtn').setAttribute('aria-expanded', String(open));
}

function closeLangMenu() {
  const sel = document.getElementById('langSelect');
  if (!sel) return;
  sel.classList.remove('open');
  document.getElementById('langSelectBtn').setAttribute('aria-expanded', 'false');
}

function setLanguage(code) {
  if (!LANGS[code]) return;
  closeLangMenu();
  if (code === state.lang) return;
  state.lang = code;
  saveState();
  applyLanguage();
}

// Push the active language through every piece of static chrome, then
// re-render everything that is built from the data.
function applyLanguage() {
  const lang = LANGS[state.lang] || LANGS.en;

  document.documentElement.setAttribute('lang', lang.htmlLang);
  document.title = t('docTitle');

  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    el.setAttribute('title', t(el.dataset.i18nTitle));
  });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => {
    el.setAttribute('aria-label', t(el.dataset.i18nAria));
  });

  // The three visibility toggles are labelled with the script they show, so
  // the translation one carries the active language's own code.
  document.getElementById('btnTib').textContent = t('langTib');
  document.getElementById('btnPho').textContent = t('langPho');
  document.getElementById('btnEng').textContent = t('langTrans');

  document.getElementById('langSelectCode').textContent = lang.code;
  document.getElementById('langSelectBtn').setAttribute('title', t('langMenu'));
  document.getElementById('langSelectBtn').setAttribute('aria-label', t('langMenu'));
  renderLangMenu();

  syncCollectionChrome();
  buildIntro();
  renderContentPreservingPlace();
  renderIndex();
  updateTabIndicator();
  measureStackHeight();
}

// ══════════════════════════════════════════════════════
// THEME
// ══════════════════════════════════════════════════════

function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.isDark ? 'dark' : 'light');
  document.getElementById('iconSun').style.display = state.isDark ? 'none' : 'block';
  document.getElementById('iconMoon').style.display = state.isDark ? 'block' : 'none';
}

function toggleTheme() {
  state.isDark = !state.isDark;
  applyTheme();
  saveState();
}

// ══════════════════════════════════════════════════════
// LANGUAGE TOGGLES
// ══════════════════════════════════════════════════════

function syncScriptToggles() {
  document.getElementById('btnTib').classList.toggle('active', state.showTibetan);
  document.getElementById('btnPho').classList.toggle('active', state.showPhonetics);
  document.getElementById('btnEng').classList.toggle('active', state.showTranslation);

  // Every run is already in the DOM; these three classes decide what is
  // shown. This is the whole of a script toggle.
  const area = document.getElementById('contentArea');
  if (!area) return;
  area.classList.toggle('hide-tib', !state.showTibetan);
  area.classList.toggle('hide-pho', !state.showPhonetics);
  area.classList.toggle('hide-eng', !state.showTranslation);
}

function applyLangs() {
  const anchor = captureReadingAnchor();
  syncScriptToggles();
  if (typeof syncSplitScriptClasses === 'function') syncSplitScriptClasses();
  // Which runs are visible changes every block's height.
  invalidateGeometry();
  if (state.readingMode === 'pages') layoutReadingPage(anchor);
}

function toggleLang(which) {
  if (which === 'tibetan') state.showTibetan = !state.showTibetan;
  if (which === 'phonetics') state.showPhonetics = !state.showPhonetics;
  if (which === 'translation') state.showTranslation = !state.showTranslation;
  applyLangs();
  saveState();
}

// ══════════════════════════════════════════════════════
// FONT SIZE
// ══════════════════════════════════════════════════════

/* Keep the visible character, not a pixel offset in the entire volume. */
function changeFontSize(delta, step = 2) {
  if (typeof isSplitMode === 'function' && isSplitMode()) {
    if (typeof splitState === 'object' && splitState.textSizing === 'optimal' && typeof setSplitTextSizing === 'function') {
      setSplitTextSizing('free', true);
    }
    const next = Math.max(12, Math.min(40, state.fontSize + delta * step));
    if (next === state.fontSize) return;
    state.fontSize = next;
    applyFontSize();
    saveState();
    return;
  }
  const next = Math.max(12, Math.min(40, state.fontSize + delta * step));
  if (next === state.fontSize) return;
  const anchor = captureReadingAnchor();
  stopAutoScroll();
  stopTiltScroll();
  cancelPark();
  state.fontSize = next;
  applyFontSize();
  holdReadingPosition(anchor);
  saveState();
}

function applyFontSize() {
  // Set on the content area, not on :root. A custom property is inherited,
  // so writing it at the root would invalidate the computed style of every
  // element in the document — header, bottom bar, both overlays, the
  // garland — when only the liturgy needs resizing.
  const area = document.getElementById('contentArea');
  (area || document.documentElement).style.setProperty('--reader-fs', state.fontSize + 'px');
  if (typeof applySplitFontSize === 'function') applySplitFontSize();
  invalidateGeometry();
}

// ══════════════════════════════════════════════════════
// TABS
// ══════════════════════════════════════════════════════

let latestVolumeRequest = 0;
async function switchTab(tab, opts = {}) {
  if (!volumeById.has(tab)) return false;
  const request = ++latestVolumeRequest;
  try { await loadVolume(tab); }
  catch {
    if (request === latestVolumeRequest) showVolumeError(tab);
    return false;
  }
  if (request !== latestVolumeRequest) return false;
  clearVolumeError();
  // A subsequent choice in the reader supersedes an incoming catalogue link.
  if (linkedText() && location.hash.slice(1) !== opts.bid) {
    history.replaceState(history.state, '', location.pathname + location.search);
  }
  if (!opts.skipRemember) rememberPosition();
  restoringPosition = false;
  closeCollectionMenu();
  cancelPark();
  stopAutoScroll();
  stopTiltScroll();
  closeSearch();
  closeHelp(false);
  closeIndex();
  const changed = state.activeTab !== tab;
  state.activeTab = tab;

  saveState();
  syncCollectionChrome();
  buildIntro();
  document.querySelectorAll('.tab-btn').forEach(button => {
    button.classList.toggle('active', button.dataset.tab === tab);
  });
  updateTabIndicator();
  if (changed) renderContent({animate:false});
  else clearSearchHighlight();
  renderIndex();
  measureStackHeight();
  if (opts.restore) { restoreCollectionPosition(); return true; }
  if (state.readingMode === 'pages' && !opts.keepScroll) {
    readingPage.section = 0;
    readingPage.index = 0;
    layoutReadingPage();
    return true;
  }
  if (!opts.keepScroll) window.scrollTo({top:0, behavior:'instant'});
  return true;
}

// ══════════════════════════════════════════════════════
// INDEX
// ══════════════════════════════════════════════════════

function toggleReaderPanel(tab) {
  const button = document.querySelector('.tab-btn[data-tab="' + tab + '"]');
  const wasOpen = button.getAttribute('aria-expanded') === 'true';
  closeIndex();
  if (wasOpen) return;
  closeSearch();
  closeCollectionMenu();
  closeHelp(false);
  const index = tab === 'INDEX';
  document.getElementById('indexList').hidden = !index;
  document.getElementById('offlineDownloads').hidden = index;
  const panel = document.getElementById('indexPanel');
  panel.classList.add('open');
  panel.inert = false;
  panel.scrollTop = 0;
  document.getElementById('indexBackdrop').classList.add('open');
  document.getElementById('currentVolumeBtn').classList.remove('active');
  button.classList.add('active');
  button.setAttribute('aria-expanded', 'true');
  if (index) {
    indexExpanded[state.activeTab] = true;
    renderIndex();
    queueIndexLocationUpdate(true);
  }
  updateTabIndicator();
}

function closeIndex() {
  const panel = document.getElementById('indexPanel');
  panel.classList.remove('open');
  panel.inert = true;
  document.getElementById('indexBackdrop').classList.remove('open');
  for (const tab of ['INDEX', 'OFFLINE']) {
    const button = document.querySelector('.tab-btn[data-tab="' + tab + '"]');
    button.classList.remove('active');
    button.setAttribute('aria-expanded', 'false');
  }
  document.getElementById('currentVolumeBtn').classList.add('active');
  updateTabIndicator();
}

const INDEX_LINKS = VOLUMES.flatMap(volume =>
  volume.index.map(entry => ({...entry, tab:volume.id})));
const indexExpanded = {};
let trackedSectionNodes = [];
let currentIndexKey = '';
let indexLocationFrame = 0;
let indexLocationForce = false;

function renderIndex() {
  const container = document.getElementById('indexList');
  let linkIndex = 0;
  const html = '<div class="index-heading">Texts</div>' + VOLUMES.map(volume => {
    const rows = volume.index.map(entry =>
      '<button type="button" class="index-item" lang="bo" data-index-tab="' + volume.id +
      '" data-section-idx="' + entry.sectionIdx + '" onclick="jumpToIndex(' + linkIndex++ + ')">' +
      esc(entry.title) + '</button>').join('');
    return '<details class="index-volume" data-volume="' + volume.id + '"' + (indexExpanded[volume.id] ? ' open' : '') + '>' +
      '<summary><span lang="bo">' + esc(volumeTitle(volume)) + '</span></summary>' + rows + '</details>';
  }).join('');
  container.innerHTML = html;
  container.querySelectorAll('details').forEach(el => {
    el.addEventListener('toggle', () => { indexExpanded[el.dataset.volume] = el.open; });
  });
  syncCollectionChrome();
  queueIndexLocationUpdate(true);
}

function queueIndexLocationUpdate(force = false) {
  indexLocationForce = indexLocationForce || force;
  if (indexLocationFrame) return;
  indexLocationFrame = requestAnimationFrame(() => {
    indexLocationFrame = 0;
    const refresh = indexLocationForce;
    indexLocationForce = false;
    updateIndexLocation(refresh);
  });
}

function updateIndexLocation(force = false) {
  const sections = TABS_DATA[state.activeTab] || [];
  const stack = document.getElementById('stickyStack');
  // The text intersecting the reading line below the fixed header is current.
  // Read live positions: font sizing and deferred paragraph layout can move them.
  const readingLine = readerLine();
  let lo = 0, hi = trackedSectionNodes.length - 1, sectionIdx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (trackedSectionNodes[mid].getBoundingClientRect().top <= readingLine + 1) {
      sectionIdx = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (state.readingMode === 'pages') sectionIdx = readingPage.section;
  if (sectionIdx < 0 && trackedSectionNodes.length) sectionIdx = 0;
  if (!sections[sectionIdx]?.inIndex) sectionIdx = -1;
  const key = state.activeTab + ':' + sectionIdx;
  if (!force && key === currentIndexKey) return;
  currentIndexKey = key;

  let currentRow = null;
  document.querySelectorAll('#indexList .index-item').forEach(row => {
    const current = row.dataset.indexTab === state.activeTab && Number(row.dataset.sectionIdx) === sectionIdx;
    row.classList.toggle('is-current', current);
    if (current) {
      row.setAttribute('aria-current', 'location');
      currentRow = row;
    } else row.removeAttribute('aria-current');
  });
  document.querySelectorAll('#indexList .index-volume').forEach(group => {
    group.classList.toggle('has-current', group.dataset.volume === state.activeTab && sectionIdx >= 0);
  });
  const panel = document.getElementById('indexPanel');
  if (currentRow && !document.getElementById('indexList').hidden && panel.classList.contains('open') && currentRow.closest('details').open) {
    // Move only the index's own scroll position; never move the reading page.
    const row = currentRow.getBoundingClientRect(), bounds = panel.getBoundingClientRect();
    if (row.top < bounds.top + 8) panel.scrollTop += row.top - bounds.top - 8;
    else if (row.bottom > bounds.bottom - 8) panel.scrollTop += row.bottom - bounds.bottom + 8;
  }
}

window.addEventListener('scroll', () => queueIndexLocationUpdate(), {passive:true});
window.addEventListener('resize', () => queueIndexLocationUpdate(true), {passive:true});
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => { scrollHeightCache = 0; queueIndexLocationUpdate(); }).observe(document.getElementById('contentArea'));
}

function jumpToIndex(i) {
  const link = INDEX_LINKS[i];
  if (!link) return;
  if (typeof isSplitMode === 'function' && isSplitMode()) {
    closeIndex();
    jumpSplitPaneToBlock(splitState.activePane, link.tab, link.bid);
    return;
  }
  jumpToSource(link.tab, link.bid);
}

async function jumpToSource(tab, bid, query = '') {
  if (!await switchTab(tab, {keepScroll:true, bid})) return false;
  positionAtSource(bid, query);
  return false;
}

function positionAtSource(bid, query = '') {
  cancelPark();
  clearSearchHighlight();
  closeSearch();
  closeIndex();
  stopAutoScroll();
  stopTiltScroll();
  const requested = navigationToken;
  requestAnimationFrame(() => {
    if (requested !== navigationToken) return;
    const block = document.getElementById(bid);
    if (!block) return;
    // Materialize just the destination, then go straight there.
    block.classList.add('position-target');
    const match = query ? findSearchRange(block, query) : null;
    if (match && CSS.highlights) CSS.highlights.set('search-match', new Highlight(match));
    const anchor = match && characterRange(match.startContainer, match.startOffset);
    holdReadingPosition({block, range:anchor, top:readerLine()}, () => {
      if (location.hash.slice(1) === bid) {
        block.tabIndex = -1;
        block.focus({preventScroll:true});
      }
      queueIndexLocationUpdate(true);
    });
  });
}

// Short, cancellable positioning work. Long jumps never animate through a volume.
let parkToken = 0;
let navigationToken = 0;
let parkFrame = 0;
let parkedBlock = null;
let parkScrollOffset = 0;

function cancelPark() {
  parkToken++;
  navigationToken++;
  if (parkFrame) cancelAnimationFrame(parkFrame);
  parkFrame = 0;
  if (parkedBlock) parkedBlock.classList.remove('position-target');
  parkedBlock = null;
  parkScrollOffset = 0;
  document.documentElement.classList.remove('reader-positioning');
}

// Position correction follows intentional playback rather than undoing it.
// Count the actual movement so clamping at either end cannot shift the anchor.
function scrollReaderBy(top) {
  const before = window.scrollY;
  window.scrollBy({top, behavior:'instant'});
  if (parkedBlock) parkScrollOffset += window.scrollY - before;
}
window.addEventListener('wheel', cancelPark, {passive:true});
window.addEventListener('touchstart', cancelPark, {passive:true});
window.addEventListener('pointerdown', cancelPark, {passive:true});
window.addEventListener('keydown', e => {
  if (!e.target.closest('input, textarea') &&
      ['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)) cancelPark();
});

function readerLine() {
  const stack = document.getElementById('stickyStack');
  return (stack && !document.body.classList.contains('fullscreen') ? stack.getBoundingClientRect().bottom : 0) + 20;
}

function characterRange(node, offset) {
  if (!node || node.nodeType !== Node.TEXT_NODE || !node.length) return null;
  const range = document.createRange();
  const start = Math.min(offset, node.length - 1);
  range.setStart(node, start);
  range.setEnd(node, Math.min(node.length, start + 1));
  return range;
}

// Also works when a settings sheet covers the glyphs or inline folios share
// a line. Inspect only the text nodes of the one folio at the reading line.
function textRangeAtLine(block, y) {
  const root = block.querySelector('.tib');
  if (!root) return null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (!node.length) continue;
    const last = characterRange(node, node.length - 1).getBoundingClientRect();
    if (!last.height || last.bottom <= y) continue;
    let lo = 0, hi = node.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (characterRange(node, mid).getBoundingClientRect().bottom <= y) lo = mid + 1;
      else hi = mid;
    }
    return characterRange(node, lo);
  }
  return null;
}

function captureReadingAnchor() {
  if (state.readingMode === 'pages') return capturePageAnchor();
  const area = document.getElementById('contentArea');
  if (!area || !trackedBlockNodes.length) return null;
  const line = readerLine();
  // Binary search the block boxes. Never force layout of every off-screen run.
  let lo = 0, hi = trackedBlockNodes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (trackedBlockNodes[mid].getBoundingClientRect().bottom <= line) lo = mid + 1;
    else hi = mid;
  }
  const block = trackedBlockNodes[lo];
  const bounds = block.getBoundingClientRect();
  const y = Math.max(line + 3, bounds.top + 3);
  if (y < innerHeight - 70) {
    for (const x of [bounds.left + bounds.width * 0.5, bounds.left + bounds.width * 0.25, bounds.left + 12]) {
      let range = null;
      if (document.caretPositionFromPoint) {
        const caret = document.caretPositionFromPoint(x, y);
        if (caret) range = characterRange(caret.offsetNode, caret.offset);
      } else if (document.caretRangeFromPoint) {
        const caret = document.caretRangeFromPoint(x, y);
        if (caret) range = characterRange(caret.startContainer, caret.startOffset);
      }
      if (range && block.contains(range.startContainer)) {
        const rect = range.getBoundingClientRect();
        if (rect.height && rect.bottom > line) return {block, range, top:rect.top};
      }
    }
  }
  const range = textRangeAtLine(block, y);
  return {block, range, top:range ? range.getBoundingClientRect().top : bounds.top};
}

function holdReadingPosition(anchor, done) {
  if (!anchor || !anchor.block.isConnected) return;
  if (state.readingMode === 'pages') {
    cancelPark();
    layoutReadingPage(anchor);
    if (done) done();
    return;
  }
  cancelPark();
  const token = parkToken;
  const block = anchor.block;
  parkedBlock = block;
  block.classList.add('position-target');
  document.documentElement.classList.add('reader-positioning');
  const started = performance.now();
  let stable = 0;
  const correct = () => {
    if (token !== parkToken || !block.isConnected) return;
    const rect = anchor.range ? anchor.range.getBoundingClientRect() : block.getBoundingClientRect();
    const delta = rect.top - anchor.top + parkScrollOffset;
    if (Math.abs(delta) > 0.75) {
      const before = window.scrollY;
      window.scrollTo({top:Math.max(0, before + delta), behavior:'instant'});
      stable = Math.abs(window.scrollY - before) < 0.5 ? stable + 1 : 0;
    } else stable++;
    // Only nearby blocks can settle now: no delayed whole-volume height table.
    if ((stable >= 8 && performance.now() - started >= 250 && document.fonts?.status !== 'loading') ||
        performance.now() - started > 2500) {
      block.classList.remove('position-target');
      parkedBlock = null;
      parkFrame = 0;
      document.documentElement.classList.remove('reader-positioning');
      queueIndexLocationUpdate(true);
      if (done) done();
      return;
    }
    parkFrame = requestAnimationFrame(correct);
  };
  correct();
}

function parkElementAt(el, offset, smooth, done) {
  if (el) holdReadingPosition({block:el, range:null, top:offset}, done);
}

function scrollToSectionEl(idx, smooth) {
  parkElementAt(document.getElementById('section-' + idx), readerLine(), false);
}

function jumpToSection(idx) {
  closeIndex();
  scrollToSectionEl(idx, false);
}


// ══════════════════════════════════════════════════════
// RENDER CONTENT
// ══════════════════════════════════════════════════════

function refrainMarker() {
  return '<div class="refrain-marker"><span class="refrain-label">' +
    '<svg class="refrain-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/>' +
    '<polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>' +
    esc(t('repeated')) + '</span></div>';
}

/* Rebuild the body. Only called when the text itself changes — a tab
   switch or a language switch. Zoom and the script toggles no longer
   come through here; they are a custom property and a class. */
function renderContent(opts) {
  const sections = TABS_DATA[state.activeTab] || [];
  const area = document.getElementById('contentArea');
  const animate = !(opts && opts.animate === false);

  clearSearchHighlight();
  let html = '';

  sections.forEach((sec, si) => {
    html += '<div class="section-block" id="section-' + si + '">';
    // Heading paragraphs are retained in place, never duplicated as section labels.

    html += renderSectionBlocks(sectionBlocks(sec));
    html += '</div>';
  });

  area.classList.toggle('is-first-paint', animate);
  area.innerHTML = html;
  area.querySelectorAll('img').forEach(img => img.addEventListener('load', () => {
    scrollHeightCache = 0;
    if (state.readingMode === 'pages') queuePageLayout();
  }));
  trackedSectionNodes = Array.from(area.querySelectorAll('.section-block'));
  // Hidden blank versos have zero viewport rectangles even far down the
  // document. Keep them out of the ordered boxes used for bookmark lookup.
  trackedBlockNodes = Array.from(area.querySelectorAll('.block[data-bid]:not(.source-blank)'));
  queueIndexLocationUpdate(true);
  syncScriptToggles();

  // Let the entrance play for the frame it was staged in, then take the
  // class off so the next rebuild is silent.
  if (animate) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      area.classList.remove('is-first-paint');
    }));
  }

  updateHeightEstimates();
  if (state.readingMode === 'pages') {
    readingPage.section = 0;
    readingPage.index = 0;
    layoutReadingPage();
  }
}

/* Future translations retain the same source paragraph identifiers. */
function renderContentPreservingPlace() {
  const anchor = captureReadingAnchor();
  const bid = anchor?.block.dataset.bid;
  const top = anchor?.block.getBoundingClientRect().top;
  renderContent({animate:false});
  const block = bid && document.getElementById(bid);
  if (block) holdReadingPosition({block, range:null, top});
}

function renderSectionBlocks(blocks, paneKey = '') {
  const paragraphs = readingParagraphs(blocks, state.textLayout);
  return paragraphs.map(parts => {
    if (state.textLayout === 'continuous' && parts.length === 1 && parts[0].block.illustration && !parts[0].text.trim()) {
      const {block} = parts[0];
      const id = paneKey ? 'split-' + paneKey + '-' + block.id : block.id;
      return '<div class="block has-tib" id="' + id + '" data-bid="' + block.id + '">' +
        renderFlowFigure(block, paneKey) + '</div>';
    }
    const fragments = parts.map(({block, skip, separator}) => separator +
      (paneKey ? renderSplitBlock(block, paneKey, skip) : renderBlock(block, skip))).join('');
    const first = parts[0].block;
    if (first.variant === 'repeated') return '<div class="refrain-group">' + refrainMarker() + fragments + '</div>';
    if (state.textLayout === 'folios' || first.heading || first.phonetics || first.translation) return fragments;
    // Keep the body continuous even where the printed folio puts a portrait
    // and its caption in the middle of a sentence. Place figures at the
    // nearer edge of this paragraph; a completed sentence closes an artwork
    // group as soon as a following folio permits it.
    let before = '', after = '';
    parts.forEach(({block}, i) => {
      if (!block.illustration || !block.runs.some(run => run.caption)) return;
      const figure = renderFlowFigure(block, paneKey);
      if (parts.length > 1 && i < parts.length / 2) before += figure;
      else after += figure;
    });
    return before + '<div class="flow-paragraph" lang="bo">' + fragments + '</div>' + after;
  }).join('');
}

function renderFlowFigure(block, paneKey) {
  const bid = paneKey ? 'split-' + paneKey + '-' + block.id : block.id;
  const caption = renderSourceRuns(block, 0, true);
  return '<figure class="flow-figure" data-figure-for="' + bid + '">' + illustrationLink(block) +
    (caption ? '<figcaption class="flow-caption" lang="bo">' + caption + '</figcaption>' : '') + '</figure>';
}

function renderSourceRuns(b, skip, caption = false) {
  const standalone = !b.tibetan.trim();
  const links = b.links || [];
  let offset = 0, html = '';
  b.runs.forEach((run, runIndex) => {
    if (run.image) {
      if (caption) return;
      const art = run.image;
      const inkHeight = 1.15 * (run.lines || 1);
      const width = Math.min(Number.isFinite(run.emWidth) ? run.emWidth : Infinity, inkHeight * art.width / art.height);
      const style = ' style="width:' + width + 'em"';
      html += '<a class="lettering-link" href="' + esc(art.src) + '" target="_blank" rel="noopener">' +
        '<img class="source-art ' + (standalone ? 'standalone-art' : 'inline-art') + '"' + style +
        ' src="' + esc(art.src) + '" width="' + Number(art.width) + '" height="' + Number(art.height) +
        '" alt="Source lettering, PDF page ' + Number(b.sourcePage) + '" loading="lazy" decoding="async"></a>';
      return;
    }
    // Smaller source instructions use the reader’s blue note style.
    const blue = run.blue || run.scale < 1;
    const cls = [blue ? 'source-blue' : 'source-black', run.bold ? 'source-bold' : '',
      run.italic ? 'source-italic' : '', run.underline ? 'source-underline' : ''].filter(Boolean).join(' ');
    const text = run.text || '';
    const end = offset + text.length;
    if (state.textLayout === 'continuous' && captionRun(run, runIndex, b.runs) !== caption) { offset = end; return; }
    const visibleStart = Math.max(offset, skip);
    if (visibleStart >= end) { offset = end; return; }
    const cuts = [...new Set([visibleStart, end, ...links.flatMap(link => [link.start, link.end])
      .filter(pos => pos > visibleStart && pos < end)])].sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const start = cuts[i], finish = cuts[i + 1];
      const link = links.find(item => item.start <= start && start < item.end);
      if (link && start === Math.max(skip, link.start)) {
        const tab = link.target.split('-')[0];
        html += '<a class="karchak-link" href="#' + link.target + '" data-target-bid="' + link.target +
          '" onclick="event.preventDefault(); jumpToSource(\'' + tab + '\',\'' + link.target + '\')">';
      }
      const scale = !blue && Number.isFinite(run.scale) ? ' style="font-size:' + run.scale + 'em"' : '';
      let piece = esc(text.slice(start - offset, finish - offset));
      if (state.textLayout === 'continuous' && !b.heading && !caption) {
        // Explicit internal section signs and terminal four-shad colophons
        // mark new paragraphs independently of the physical page edges.
        piece = piece.replace(/༈/gu, (sign, n) => start + n > skip ? '<br>' + sign : sign)
          .replace(/((?:།\s*){4})(?=[^།\s])/gu, '$1<br>');
      }
      html += '<span class="' + cls + '" data-source-start="' + start + '"' + scale + '>' + piece + '</span>';
      if (link && finish === link.end) html += '</a>';
    }
    offset = end;
  });
  return html;
}

function illustrationLink(b) {
  const {src, width, height, folioSrc} = b.illustration;
  const label = folioSrc ? ' aria-label="Open complete source folio, page ' + Number(b.sourcePage) + '"' : '';
  return '<a class="source-illustration" href="' + esc(folioSrc || src) + '"' + label + ' target="_blank" rel="noopener">' +
    '<img loading="lazy" decoding="async" src="' + esc(src) + '" width="' + Number(width) +
    '" height="' + Number(height) + '" alt="Source illustration, PDF page ' + Number(b.sourcePage) + '"></a>';
}

function renderBlock(b, skip = 0) {
  const pho = blockText(b, 'phonetics');
  const tr = blockText(b, 'translation');
  const hasArt = !!b.illustration || b.runs.some(r => r.image);
  const blank = !b.tibetan && !hasArt;
  const textRuns = b.runs.filter(run => (run.text || '').trim());
  const notesOnly = textRuns.length > 0 && textRuns.every(run => run.blue);
  const cls = 'block block-source block-recitation is-collapsible' +
    (b.tibetan || hasArt ? ' has-tib' : '') + (pho ? ' has-pho' : '') + (tr ? ' has-eng' : '') +
    (b.heading ? ' source-heading heading-' + b.heading : '') + (hasArt ? ' has-source-art' : '') +
    (blank ? ' source-blank' : '') + (notesOnly ? ' source-notes-only' : '');
  const style = b.align ? ' style="text-align:' + b.align + '"' : '';
  const tag = b.heading ? 'h' + Math.min(6, b.heading + 1) : 'div';
  let h = '<div class="' + cls + '" id="' + b.id + '" data-bid="' + b.id + '" data-source-skip="' + skip + '"' + style + '>';
  if (b.sourcePage && state.textLayout === 'folios') {
    const margins = b.sourceMargins || [];
    const hasPrintedNumber = /^\d+$/.test(margins[0] || '');
    const printed = hasPrintedNumber ? margins[0] : '';
    const labels = (hasPrintedNumber ? margins.slice(1) : margins)
      .map(text => '<span lang="bo">' + esc(text) + '</span>').join(' ');
    const pageNumber = String(b.sourcePage);
    const hint = printed && printed !== pageNumber ? ' title="Printed page ' + esc(printed) + '"' : '';
    h += '<div class="source-folio"><span' + hint + '>' + esc(pageNumber) + '</span>' + (labels ? ' ' + labels : '') + '</div>';
  }
  if (!blank) h += '<' + tag + ' class="tib" lang="bo">' + renderSourceRuns(b, skip) + '</' + tag + '>';
  if (b.illustration) {
    if (state.textLayout === 'folios' || b.heading) h += illustrationLink(b);
    else if (!b.runs.some(run => run.caption)) h += '<span class="flow-inset">' + illustrationLink(b) + '</span>';
  }
  if (pho) h += '<div class="pho">' + esc(pho) + '</div>';
  if (tr) h += '<div class="eng">' + esc(tr) + '</div>';
  return h + '</div>';
}

function esc(s) {
  if (!s) return '';
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

// Small, synchronous estimates keep occluded paragraphs cheap without retaining
// shaped text for thousands of paragraphs or changing heights in later idle jobs.
let trackedBlockNodes = [];
let refrainOffsets = null;
let scrollHeightCache = 0;
const sourceLayoutUnits = new Map();

function paragraphUnits(block) {
  let units = sourceLayoutUnits.get(block.id);
  if (!units) {
    units = block.tibetan.split('\n').map(line =>
      line.replace(/[\p{M}\u200B-\u200D\uFEFF]/gu, '').length);
    sourceLayoutUnits.set(block.id, units);
  }
  return units;
}

function updateHeightEstimates() {
  if (state.textLayout === 'continuous') return;
  const area = document.getElementById('contentArea');
  if (!area || !trackedBlockNodes.length) return;
  const cs = getComputedStyle(area);
  const width = Math.max(80, area.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
  const lineHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lh-tibetan')) || 1.85;
  for (const section of TABS_DATA[state.activeTab]) {
    for (const block of section.blocks) {
      const el = document.getElementById(block.id);
      if (!el || block.illustration || block.runs.some(run => run.image)) continue;
      const factor = block.heading === 1 ? 2 : block.heading === 2 ? 1.7 : block.heading === 3 ? 1.65 : block.heading ? 1.6 : 1.5;
      const font = state.fontSize * factor;
      const visibleRuns = block.runs.filter(run => (run.text || '').trim());
      const noteScale = !block.heading && visibleRuns.length && visibleRuns.every(run => run.blue) ? 11 / 12 : 1;
      const columns = Math.max(1, width / (font * noteScale * 0.52));
      const lines = paragraphUnits(block).reduce((n, units) => n + Math.max(1, Math.ceil(units / columns)), 0);
      const chrome = block.heading === 1 ? 17 : 0;
      el.style.setProperty('--blk-h', Math.ceil(lines * font * lineHeight + chrome) + 'px');
    }
  }
  refrainOffsets = null;
  scrollHeightCache = 0;
  queueIndexLocationUpdate(true);
}

function invalidateGeometry() {
  updateHeightEstimates();
  if (state.readingMode === 'pages') queuePageLayout();
}


/* Refrain arrival used to call getBoundingClientRect() on every panel on
   every animation frame, which forces layout in the middle of a scroll.
   The tops only move when the document is rebuilt or resized, so cache
   them once and compare against scrollY instead. */
function refrainGeometry() {
  if (refrainOffsets) return refrainOffsets;
  const groups = document.getElementsByClassName('refrain-group');
  const base = window.scrollY || window.pageYOffset || 0;
  const out = [];
  for (let i = 0; i < groups.length; i++) {
    out.push({
      id: groups[i].id,
      el: groups[i],
      top: groups[i].getBoundingClientRect().top + base
    });
  }
  refrainOffsets = out;
  return out;
}

function documentScrollHeight() {
  if (!scrollHeightCache) scrollHeightCache = document.documentElement.scrollHeight;
  return scrollHeightCache;
}

// ══════════════════════════════════════════════════════
// MANUAL-SCROLL DETECTION (pause auto/tilt while user touches)
// ══════════════════════════════════════════════════════

let userScrollPaused = false;
let userScrollResumeTimer = null;
const USER_SCROLL_RESUME_MS = 500;

function pauseForUserInput() {
  userScrollPaused = true;
  if (userScrollResumeTimer) {
    clearTimeout(userScrollResumeTimer);
    userScrollResumeTimer = null;
  }
  // Reset auto-scroll timing so it doesn't lurch on resume
  lastScrollTime = 0;
  scrollAccumulator = 0;
  // Re-baseline tilt so current device angle becomes neutral on resume
  tiltReferenceBeta = null;
}

function scheduleResumeAfterUserInput() {
  if (userScrollResumeTimer) clearTimeout(userScrollResumeTimer);
  userScrollResumeTimer = setTimeout(() => {
    userScrollPaused = false;
    userScrollResumeTimer = null;
    lastScrollTime = 0;
  }, USER_SCROLL_RESUME_MS);
}

window.addEventListener('touchmove', pauseForUserInput, { passive: true });
window.addEventListener('touchend', scheduleResumeAfterUserInput, { passive: true });
window.addEventListener('touchcancel', scheduleResumeAfterUserInput, { passive: true });
window.addEventListener('wheel', () => {
  pauseForUserInput();
  scheduleResumeAfterUserInput();
}, { passive: true });

// ══════════════════════════════════════════════════════
// AUTO-SCROLL (rAF + time-delta engine)
// ══════════════════════════════════════════════════════

let isAutoScrolling = false;
let autoScrollRaf = null;
let lastScrollTime = 0;
let scrollAccumulator = 0;

// ── Gentle pause on arriving at a repeated ("refrain") passage ──
let refrainHoldUntil = 0;     // timestamp to hold (no scroll) until
let refrainResumeStart = 0;   // timestamp the post-hold ease-in began
const refrainVisited = new Set();
const REFRAIN_HOLD_MS = 2600;   // length of the gentle pause
const REFRAIN_RESUME_MS = 900;  // ease back up to full speed afterwards

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

// Pause once when a refrain panel reaches ~40% up the viewport.
function scanRefrainArrival(ts) {
  const groups = refrainGeometry();
  const vh = window.innerHeight;
  const triggerY = vh * 0.40;
  const scrollY = window.scrollY || window.pageYOffset || 0;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i].el;
    const top = groups[i].top - scrollY;   // arithmetic, not a layout flush
    if (top > vh) { refrainVisited.delete(g.id); continue; } // re-arm below view
    if (refrainVisited.has(g.id)) continue;
    if (top <= triggerY && top > triggerY - 220) {
      refrainVisited.add(g.id);
      refrainHoldUntil = ts + REFRAIN_HOLD_MS;
      refrainResumeStart = refrainHoldUntil;
      scrollAccumulator = 0;
      g.classList.add('refrain-active');
      setTimeout(() => g.classList.remove('refrain-active'),
        REFRAIN_HOLD_MS + REFRAIN_RESUME_MS);
      break;
    }
  }
}

// Speed factor 0..1: 0 while holding, eased ramp on resume, else 1.
function refrainSpeedMultiplier(ts) {
  if (ts >= refrainHoldUntil) scanRefrainArrival(ts);
  if (ts < refrainHoldUntil) return 0;
  if (refrainResumeStart) {
    const t = (ts - refrainResumeStart) / REFRAIN_RESUME_MS;
    if (t >= 1) { refrainResumeStart = 0; return 1; }
    return easeOutCubic(t);
  }
  return 1;
}

// pixels per second at scrollSpeed = 1 .. 10
function autoScrollPxPerSec() {
  return 20 + state.scrollSpeed * 18; // ~38 .. 200 px/s
}

function toggleAutoScroll() {
  if (isTiltScrolling) stopTiltScroll();
  isAutoScrolling ? stopAutoScroll() : startAutoScroll();
}

function startAutoScroll() {
  if (state.readingMode === 'pages') return;
  isAutoScrolling = true;
  lastScrollTime = 0;
  scrollAccumulator = 0;
  refrainHoldUntil = 0;
  refrainResumeStart = 0;
  refrainVisited.clear();
  updatePlayIcon();
  autoScrollRaf = requestAnimationFrame(autoScrollLoop);
}

function stopAutoScroll() {
  isAutoScrolling = false;
  if (autoScrollRaf) cancelAnimationFrame(autoScrollRaf);
  autoScrollRaf = null;
  scrollAccumulator = 0;
  lastScrollTime = 0;
  updatePlayIcon();
}

function autoScrollLoop(ts) {
  if (!isAutoScrolling) return;

  if (userScrollPaused) {
    lastScrollTime = 0;
    scrollAccumulator = 0;
    autoScrollRaf = requestAnimationFrame(autoScrollLoop);
    return;
  }

  if (!lastScrollTime) lastScrollTime = ts;

  if (!lastScrollTime) {
    lastScrollTime = ts;
    autoScrollRaf = requestAnimationFrame(autoScrollLoop);
    return;
  }

  let dt = ts - lastScrollTime;
  lastScrollTime = ts;
  // Clamp dt to avoid giant jumps after tab was backgrounded
  if (dt > 100) dt = 100;

  scrollAccumulator += autoScrollPxPerSec() * refrainSpeedMultiplier(ts) * (dt / 1000);

  if (scrollAccumulator >= 1) {
    const px = Math.floor(scrollAccumulator);
    scrollReaderBy(px);
    scrollAccumulator -= px;
  }

  // Stop at bottom
  if ((window.innerHeight + window.scrollY) >= documentScrollHeight() - 2) {
    stopAutoScroll();
    return;
  }

  autoScrollRaf = requestAnimationFrame(autoScrollLoop);
}

function changeSpeed(delta) {
  state.scrollSpeed = Math.max(1, Math.min(10, state.scrollSpeed + delta));
  saveState();
}

function updatePlayIcon() {
  document.getElementById('iconPlay').style.display = isAutoScrolling ? 'none' : 'block';
  document.getElementById('iconPause').style.display = isAutoScrolling ? 'block' : 'none';
  document.getElementById('btnPlay').classList.toggle('active', isAutoScrolling);
}

// ══════════════════════════════════════════════════════
// TILT-TO-SCROLL (SMOOTH & BALANCED FIX)
// ══════════════════════════════════════════════════════

let isTiltScrolling = false;
let tiltPermissionGranted = false;
let tiltReferenceBeta = null;
let tiltRafId = null;

let targetTiltSpeed = 0;
let currentTiltSpeed = 0;
let tiltScrollAccumulator = 0;

async function toggleTiltScroll() {
  if (state.readingMode === 'pages') return;
  if (isAutoScrolling) stopAutoScroll();

  if (isTiltScrolling) {
    stopTiltScroll();
    return;
  }

  if (typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function') {
    try {
      const perm = await DeviceOrientationEvent.requestPermission();
      if (perm === 'granted') {
        tiltPermissionGranted = true;
      } else {
        alert('Motion permission denied. Enable it in Settings → Safari.');
        return;
      }
    } catch (e) {
      alert('Could not request motion permission.');
      return;
    }
  } else {
    tiltPermissionGranted = true;
  }

  startTiltScroll();
}

function startTiltScroll() {
  if (state.readingMode === 'pages') return;
  isTiltScrolling = true;
  tiltReferenceBeta = null;
  targetTiltSpeed = 0;
  currentTiltSpeed = 0;
  tiltScrollAccumulator = 0;
  document.documentElement.style.scrollBehavior = 'auto';
  window.addEventListener('deviceorientation', handleTilt);
  tiltLoop();
  document.getElementById('btnTilt').classList.add('active');
}

function stopTiltScroll() {
  isTiltScrolling = false;
  window.removeEventListener('deviceorientation', handleTilt);
  if (tiltRafId) cancelAnimationFrame(tiltRafId);
  tiltRafId = null;
  document.getElementById('btnTilt').classList.remove('active');
  document.documentElement.style.scrollBehavior = '';
}

function handleTilt(e) {
  if (e.beta === null) return;
  if (tiltReferenceBeta === null) tiltReferenceBeta = e.beta;

  let tilt = e.beta - tiltReferenceBeta;
  tilt = Math.max(-30, Math.min(30, tilt));

  const deadzone = 0.5;

  if (Math.abs(tilt) < deadzone) {
    targetTiltSpeed = 0;
  } else {
    const t = tilt - Math.sign(tilt) * deadzone;
    const raw = Math.sign(t) * Math.pow(Math.abs(t) / 1.2, 1.5) * (state.scrollSpeed * 0.12);
    const maxPxPerFrame = 3.5;
    targetTiltSpeed = -Math.max(-maxPxPerFrame, Math.min(maxPxPerFrame, raw));
  }
}

function tiltLoop() {
  if (!isTiltScrolling) return;

  currentTiltSpeed += (targetTiltSpeed - currentTiltSpeed) * 0.08;

  if (!userScrollPaused && Math.abs(currentTiltSpeed) > 0.05) {
    tiltScrollAccumulator += currentTiltSpeed;

    if (Math.abs(tiltScrollAccumulator) >= 1) {
      const pixelsToScroll = Math.trunc(tiltScrollAccumulator);
      tiltScrollAccumulator -= pixelsToScroll;
      scrollReaderBy(pixelsToScroll);
    }
  }

  tiltRafId = requestAnimationFrame(tiltLoop);
}

// Page each title independently. Native columns fragment text at line boxes,
// including paragraphs taller than the viewport; only the active title lays out.
const readingPage = {section:0, index:0, count:1, stride:0, anchor:null};
let pageLayoutFrame = 0;

function syncReadingMode() {
  const paged = state.readingMode === 'pages';
  readerGestures.syncMode();
  document.documentElement.classList.toggle('paged-reading', paged);
  document.getElementById('btnPage').classList.toggle('active', paged);
  document.getElementById('btnPage').setAttribute('aria-pressed', String(paged));
  document.getElementById('pageNavigation').hidden = !paged;
  document.querySelectorAll('.reader-toolbar [onclick^="changeSpeed"], #btnPlay, #btnTilt').forEach(button => {
    button.disabled = paged;
  });
}

function toggleReadingMode() {
  const anchor = captureReadingAnchor();
  stopAutoScroll();
  stopTiltScroll();
  cancelPark();
  closeHelp(false);
  state.readingMode = state.readingMode === 'pages' ? 'scroll' : 'pages';
  syncReadingMode();
  if (state.readingMode === 'pages') {
    window.scrollTo({top:0, behavior:'instant'});
    layoutReadingPage(anchor);
  } else {
    trackedSectionNodes.forEach(section => {
      section.classList.remove('page-section');
      section.style.transform = '';
    });
    updateHeightEstimates();
    if (anchor) holdReadingPosition({...anchor, top:readerLine()});
  }
  saveState();
  updateTitleReturnButton();
}

function queuePageLayout() {
  if (state.readingMode !== 'pages' || pageLayoutFrame) return;
  pageLayoutFrame = requestAnimationFrame(() => {
    pageLayoutFrame = 0;
    if (state.readingMode === 'pages') layoutReadingPage(readingPage.anchor);
  });
}

function layoutReadingPage(anchor = null) {
  if (state.readingMode !== 'pages' || !trackedSectionNodes.length) return;
  const area = document.getElementById('contentArea');
  const target = anchor?.block.closest('.section-block');
  if (target) readingPage.section = trackedSectionNodes.indexOf(target);
  readingPage.section = Math.max(0, Math.min(trackedSectionNodes.length - 1, readingPage.section));
  const section = trackedSectionNodes[readingPage.section];
  trackedSectionNodes.forEach(node => node.classList.toggle('page-section', node === section));
  const barHeight = document.querySelector('.bottom-bar').getBoundingClientRect().height;
  document.documentElement.style.setProperty('--reader-bar-h', barHeight + 'px');
  const top = isFullScreen ? 12 : document.getElementById('stickyStack').getBoundingClientRect().bottom + 12;
  const height = Math.max(32, (window.visualViewport?.height || innerHeight) - top - barHeight - (isFullScreen ? 12 : 48));
  area.style.setProperty('--page-top', top + 'px');
  area.style.setProperty('--page-height', height + 'px');
  // A very short landscape viewport must still fit the largest heading's line.
  area.style.setProperty('--page-font-cap', Math.max(4, Math.floor((height - 8) / 3.7)) + 'px');
  const width = area.clientWidth - 32;
  area.style.setProperty('--page-width', width + 'px');
  readingPage.stride = width + 32;
  readingPage.count = Math.max(1, Math.ceil((section.scrollWidth + 31) / readingPage.stride));
  if (target) {
    const rect = anchor.range?.getClientRects()[0] || anchor.block.getClientRects()[0];
    if (rect) readingPage.index = Math.floor((rect.left - section.getBoundingClientRect().left + 1) / readingPage.stride);
  }
  readingPage.index = Math.max(0, Math.min(readingPage.count - 1, readingPage.index));
  showReadingPage();
}

function showReadingPage() {
  const section = trackedSectionNodes[readingPage.section];
  if (!section) return;
  section.style.transform = 'translateX(' + (-readingPage.index * readingPage.stride) + 'px)';
  const position = document.getElementById('pagePosition');
  position.textContent = (readingPage.index + 1) + ' / ' + readingPage.count;
  position.setAttribute('aria-label', 'Page ' + (readingPage.index + 1) + ' of ' + readingPage.count + ', title ' +
    (readingPage.section + 1) + ' of ' + trackedSectionNodes.length);
  document.getElementById('btnPreviousPage').disabled = readingPage.section === 0 && readingPage.index === 0;
  document.getElementById('btnNextPage').disabled = readingPage.section === trackedSectionNodes.length - 1 && readingPage.index === readingPage.count - 1;
  readingPage.anchor = capturePageAnchor();
  queueIndexLocationUpdate(true);
  updateTitleReturnButton();
  schedulePositionSave();
}

function capturePageAnchor() {
  const section = trackedSectionNodes[readingPage.section];
  if (!section) return null;
  const area = document.getElementById('contentArea').getBoundingClientRect();
  const left = area.left + 16, right = area.right - 16;
  const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (!node.length) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    if (!Array.from(range.getClientRects()).some(rect => rect.width && rect.right > left && rect.left < right && rect.bottom > area.top && rect.top < area.bottom)) continue;
    // Find the first character on this column, retaining its DOM identity on reflow.
    let lo = 0, hi = node.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const rect = characterRange(node, mid).getBoundingClientRect();
      if (rect.right <= left) lo = mid + 1;
      else hi = mid;
    }
    const character = characterRange(node, lo);
    const figure = node.parentElement.closest('[data-figure-for]');
    const block = node.parentElement.closest('.block') || (figure && document.getElementById(figure.dataset.figureFor));
    if (block) return {block, range:character, top:character.getBoundingClientRect().top};
  }
  const block = Array.from(section.querySelectorAll('.block')).find(block =>
    Array.from(block.getClientRects()).some(rect => rect.right > left && rect.left < right));
  return {block:block || section, range:null, top:area.top};
}

function turnReadingPage(direction) {
  if (state.readingMode !== 'pages') return;
  cancelPark();
  const next = readingPage.index + direction;
  if (next >= 0 && next < readingPage.count) {
    readingPage.index = next;
    showReadingPage();
  } else {
    const section = readingPage.section + direction;
    if (section < 0 || section >= trackedSectionNodes.length) return;
    readingPage.section = section;
    readingPage.index = direction < 0 ? Number.MAX_SAFE_INTEGER : 0;
    layoutReadingPage();
  }
}

function pageInputBlocked(target) {
  return target.closest('input,textarea,select,[contenteditable="true"],a,button,[role="dialog"],.index-panel,.search-panel') ||
    !document.getElementById('collectionMenu').hidden ||
    helpOpen || introOpen || welcomeOpen || document.getElementById('indexPanel').classList.contains('open') || !document.getElementById('searchPanel').hidden;
}

const readerGestures = installReaderGestures(document.getElementById('contentArea'), {
  isPageMode:() => state.readingMode === 'pages',
  // A stationary tap opens the artwork. A swipe that starts on a full-page
  // image must still turn the page; the gesture handler consumes its click.
  isBlocked:target => pageInputBlocked(target.closest('.lettering-link, .source-illustration')?.parentElement || target),
  turnPage:turnReadingPage,
  resizeText:delta => changeFontSize(delta, 1)
});

document.getElementById('contentArea').addEventListener('click', e => {
  if (state.readingMode !== 'pages' || pageInputBlocked(e.target) || !window.getSelection().isCollapsed) return;
  const bounds = e.currentTarget.getBoundingClientRect();
  const fraction = (e.clientX - bounds.left) / bounds.width;
  if (fraction < 0.25) turnReadingPage(-1);
  else if (fraction > 0.75) turnReadingPage(1);
});
document.addEventListener('keydown', e => {
  const button = e.target.closest('button');
  if (button && (e.key === ' ' || e.key === 'Enter')) return;
  if (state.readingMode !== 'pages' || pageInputBlocked(button?.parentElement || e.target) || e.altKey || e.ctrlKey || e.metaKey) return;
  const direction = ['ArrowRight','ArrowDown','PageDown',' '].includes(e.key) ? (e.shiftKey && e.key === ' ' ? -1 : 1) :
    ['ArrowLeft','ArrowUp','PageUp'].includes(e.key) ? -1 : 0;
  if (direction) { e.preventDefault(); turnReadingPage(direction); }
  else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    readingPage.index = e.key === 'Home' ? 0 : readingPage.count - 1;
    showReadingPage();
  }
});
let lastPageWheel = 0;
window.addEventListener('wheel', e => {
  if (state.readingMode !== 'pages' || pageInputBlocked(e.target) || e.ctrlKey) return;
  e.preventDefault();
  const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  if (Math.abs(delta) >= 10 && performance.now() - lastPageWheel > 300) {
    lastPageWheel = performance.now();
    turnReadingPage(delta > 0 ? 1 : -1);
  }
}, {passive:false});
window.visualViewport?.addEventListener('resize', queuePageLayout);

// ══════════════════════════════════════════════════════
// FULLSCREEN
// ══════════════════════════════════════════════════════

let isFullScreen = false;

function updateFSIcon() {
  document.getElementById('iconFSEnter').style.display = isFullScreen ? 'none' : 'block';
  document.getElementById('iconFSExit').style.display = isFullScreen ? 'block' : 'none';
  document.getElementById('btnFS').classList.toggle('active', isFullScreen);
  document.getElementById('btnFS').setAttribute('aria-pressed', String(isFullScreen));
  document.getElementById('btnFS').setAttribute('aria-label', isFullScreen ? 'Exit fullscreen' : t('barFullscreen'));
}

function toggleFullScreen() {
  const anchor = captureReadingAnchor();
  closeIndex();
  closeSearch();
  isFullScreen = !isFullScreen;
  document.body.classList.toggle('fullscreen', isFullScreen);
  updateFSIcon();

  if (state.readingMode === 'pages') layoutReadingPage(anchor);
  else if (anchor) holdReadingPosition({...anchor, top:readerLine()});

  if (isFullScreen && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(() => {});
  } else if (!isFullScreen && document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
}

// Sync if user exits fullscreen via Escape
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && isFullScreen) {
    const anchor = captureReadingAnchor();
    isFullScreen = false;
    document.body.classList.remove('fullscreen');
    updateFSIcon();
    if (state.readingMode === 'pages') layoutReadingPage(anchor);
    else if (anchor) holdReadingPosition({...anchor, top:readerLine()});
  }
});

// ══════════════════════════════════════════════════════
// SCROLL-TO-TOP BUTTON
// ══════════════════════════════════════════════════════

function updateTitleReturnButton() {
  const visible = state.readingMode === 'pages' ? readingPage.section > 0 || readingPage.index > 0 : window.scrollY > 300;
  document.getElementById('scrollTopBtn').classList.toggle('visible', visible);
}
window.addEventListener('scroll', updateTitleReturnButton, {passive:true});

function scrollToTop() {
  stopAutoScroll();
  stopTiltScroll();
  if (state.readingMode === 'pages') {
    if (readingPage.index === 0) readingPage.section = Math.max(0, readingPage.section - 1);
    readingPage.index = 0;
    layoutReadingPage();
    return;
  }
  const line = readerLine();
  let index = 0;
  for (let i = 0; i < trackedSectionNodes.length; i++) {
    if (trackedSectionNodes[i].getBoundingClientRect().top > line + 2) break;
    index = i;
  }
  // At a title's beginning, a second tap advances to the previous title.
  const section = trackedSectionNodes[index];
  if (section && Math.abs(section.getBoundingClientRect().top - line) <= 3) index = Math.max(0, index - 1);
  scrollToSectionEl(index, false);
}

// Search the source data, including the other volume, without laying it out.
const SEARCH_LIMIT = 50;
let searchTimer = 0;
let searchResults = [];
let searchWorker = null;
let searchJob = 0;
let searchQuery = '';

function clearSearchHighlight() {
  CSS.highlights?.delete('search-match');
  CSS.highlights?.delete('search-match-active');
  if (typeof isSplitMode === 'function' && isSplitMode() && typeof refreshSplitHighlights === 'function') {
    refreshSplitHighlights('');
  }
}

function closeSearch(restoreFocus = false) {
  searchJob++;
  clearTimeout(searchTimer);
  document.getElementById('searchPanel').hidden = true;
  document.getElementById('readerSearch').setAttribute('aria-expanded', 'false');
  if (restoreFocus) document.getElementById('readerSearch').focus({preventScroll:true});
}

function searchSnippet(text, query) {
  const compact = compactSearch(text);
  const at = compact.toLocaleLowerCase().indexOf(query);
  const start = Math.max(0, at - 45), end = Math.min(compact.length, at + query.length + 75);
  return (start ? '…' : '') + esc(compact.slice(start, at)) + '<mark>' + esc(compact.slice(at, at + query.length)) +
    '</mark>' + esc(compact.slice(at + query.length, end)) + (end < compact.length ? '…' : '');
}

function runSearch() {
  clearTimeout(searchTimer);
  const input = document.getElementById('readerSearch');
  const panel = document.getElementById('searchPanel');
  const list = document.getElementById('searchResults');
  const status = document.getElementById('searchStatus');
  searchQuery = normalizeSearch(input.value);
  document.getElementById('searchClear').hidden = !input.value;
  if (!searchQuery) { searchResults = []; clearSearchHighlight(); closeSearch(); return; }
  closeIndex();
  closeHelp(false);
  panel.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  list.replaceChildren();
  status.textContent = 'Searching all volumes…';
  const job = ++searchJob;
  if (!searchWorker) searchWorker = new Worker('search-worker.js');
  searchWorker.onerror = () => {
    status.textContent = 'Search could not finish. Submit your search to retry.';
    searchWorker.terminate();
    searchWorker = null;
  };
  searchWorker.onmessage = ({data}) => {
    if (data.job !== job || job !== searchJob) return;
    if (data.error) {
      status.textContent = 'Search could not load all volumes. Reconnect and try again.';
      return;
    }
    if (data.progress) {
      status.textContent = 'Searching volumes · ' + data.progress + ' / ' + VOLUMES.length;
      return;
    }
    renderSearchResults(data);
  };
  searchWorker.postMessage({job, query:searchQuery, layout:state.textLayout, limit:SEARCH_LIMIT, volumes:VOLUMES.map(({id, file}) => ({id, file}))});
}

function renderSearchResults({records, total, searched}) {
  const list = document.getElementById('searchResults');
  const status = document.getElementById('searchStatus');
  const splitActive = typeof isSplitMode === 'function' && isSplitMode();
  searchResults = records;
  status.textContent = total ? total + (total === 1 ? ' passage' : ' passages') +
    (total > SEARCH_LIMIT ? ' · First ' + SEARCH_LIMIT + ' shown' : '') : 'No matching text.';
  if (searched < VOLUMES.length) status.textContent += ' · Searched ' + searched + ' of ' + VOLUMES.length + ' volumes. Other volumes are unavailable.';
  list.innerHTML = searchResults.map((record, i) => {
    const mainBtn = '<button type="button" class="search-result" onclick="openSearchResult(' + i + ')">' +
      '<span class="search-result-volume" lang="bo">' + esc(tabLabel(record.tab)) + '</span>' +
      '<span class="search-result-title" lang="bo">' + esc(record.title) + '</span>' +
      '<span class="search-result-snippet" lang="bo">' + searchSnippet(record.text, searchQuery) + '</span></button>';
    if (!splitActive) return mainBtn;
    return '<div class="search-result-split">' + mainBtn +
      '<div class="search-pane-actions">' +
      '<button type="button" class="search-pane-btn" onclick="openSearchResult(' + i + ', \'A\')" title="Open in Pane 1">Pane 1</button>' +
      '<button type="button" class="search-pane-btn" onclick="openSearchResult(' + i + ', \'B\')" title="Open in Pane 2">Pane 2</button>' +
      '</div></div>';
  }).join('');
  if (splitActive && typeof refreshSplitHighlights === 'function') refreshSplitHighlights(searchQuery);
}

function findSearchRange(block, query) {
  const root = block.querySelector('.tib');
  const caption = block.closest('.section-block')?.querySelector('[data-figure-for="' + block.id + '"] .flow-caption');
  if (!root) return caption ? findAllRangesInRoot(caption, query)[0] || null : null;
  const text = root.textContent;
  const at = normalizeSearch(text).indexOf(query);
  if (at < 0) {
    const captionMatch = caption && findAllRangesInRoot(caption, query)[0];
    if (captionMatch) return captionMatch;
    const paragraph = block.closest('.flow-paragraph');
    if (!paragraph) return null;
    return findAllRangesInRoot(paragraph, query).find(range => block.contains(range.startContainer)) || null;
  }

  // NFC can compose or reorder characters within one grapheme. Map changed
  // graphemes as a unit and preserve the original offsets everywhere else.
  const segments = Intl.Segmenter && text !== text.normalize('NFC') ?
    new Intl.Segmenter().segment(text) : text.matchAll(/./gsu);
  let start, end, foldedOffset = 0, previousSpace = true;
  for (const part of segments) {
    const {index} = part;
    const segment = part.segment ?? part[0];
    const normalized = segment.normalize('NFC');
    const unchanged = normalized === segment;
    let sourceOffset = index;
    for (const char of normalized) {
      const charStart = sourceOffset;
      sourceOffset += char.length;
      if (!char.replace(SEARCH_IGNORED, '')) continue;
      const space = /\s/.test(char);
      if (space && previousSpace) continue;
      previousSpace = space;
      foldedOffset += space ? 1 : char.toLocaleLowerCase().length;
      if (start === undefined && foldedOffset > at) start = unchanged ? charStart : index;
      if (foldedOffset >= at + query.length) {
        end = unchanged ? sourceOffset : index + segment.length;
        break;
      }
    }
    if (end !== undefined) break;
  }
  if (end === undefined) return null;

  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let offset = 0, node;
  while ((node = walker.nextNode())) {
    const next = offset + node.length;
    if (start >= offset && start < next) range.setStart(node, start - offset);
    if (end <= next) {
      range.setEnd(node, end - offset);
      return range;
    }
    offset = next;
  }
  return null;
}

function openSearchResult(i, targetPane) {
  const result = searchResults[i];
  if (!result) return;
  const query = searchQuery;
  document.getElementById('readerSearch').blur();
  closeSearch();
  if (typeof isSplitMode === 'function' && isSplitMode() && typeof jumpSplitPaneToBlock === 'function') {
    jumpSplitPaneToBlock(targetPane || splitState.activePane, result.tab, result.bid, query);
    return;
  }
  jumpToSource(result.tab, result.bid, query);
}

const readerSearch = document.getElementById('readerSearch');
readerSearch.addEventListener('input', () => {
  clearTimeout(searchTimer);
  clearSearchHighlight();
  document.getElementById('searchClear').hidden = !readerSearch.value;
  if (!readerSearch.value.trim()) closeSearch();
  else searchTimer = setTimeout(runSearch, 180);
});
readerSearch.addEventListener('focus', () => { if (readerSearch.value.trim()) runSearch(); });
document.getElementById('readerSearchForm').addEventListener('submit', e => { e.preventDefault(); runSearch(); });
document.getElementById('searchClear').addEventListener('click', () => {
  readerSearch.value = '';
  runSearch();
  readerSearch.focus({preventScroll:true});
});
readerSearch.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') {
    if (document.getElementById('searchPanel').hidden) runSearch();
    const first = document.querySelector('.search-result');
    if (first) { e.preventDefault(); first.focus(); }
  }
});
document.getElementById('searchResults').addEventListener('keydown', e => {
  if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
  const rows = Array.from(document.querySelectorAll('.search-result'));
  const at = rows.indexOf(document.activeElement);
  const next = at + (e.key === 'ArrowDown' ? 1 : -1);
  e.preventDefault();
  if (next < 0) readerSearch.focus({preventScroll:true});
  else rows[Math.min(next, rows.length - 1)]?.focus();
});
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('#readerSearchForm, #searchPanel')) closeSearch();
});

// Native text selection, Copy and the context menu remain available.
document.addEventListener('selectionchange', () => {
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && document.getElementById('contentArea').contains(selection.anchorNode)) {
    stopAutoScroll();
    stopTiltScroll();
  }
});


// ══════════════════════════════════════════════════════
// INIT
// ══════════════════════════════════════════════════════

function measureStackHeight() {
  const stack = document.getElementById('stickyStack');
  if (!stack) return;
  const h = stack.getBoundingClientRect().height;
  document.documentElement.style.setProperty('--stack-h', h + 'px');
  const bar = document.querySelector('.bottom-bar');
  document.documentElement.style.setProperty('--reader-bar-h', bar.getBoundingClientRect().height + 'px');
}

function updateTabIndicator() {
  const indicator = document.getElementById('tabIndicator');
  if (!indicator) return;
  const active = document.querySelector('.tab-btn.active');
  if (!active) {
    indicator.style.setProperty('--w', '0px');
    return;
  }
  indicator.style.setProperty('--x', active.offsetLeft + 'px');
  indicator.style.setProperty('--w', active.offsetWidth + 'px');
}

window.addEventListener('resize', measureStackHeight);
window.addEventListener('resize', updateTabIndicator);
window.addEventListener('resize', () => {
  if (state.readingMode === 'pages') { queuePageLayout(); return; }
  const anchor = captureReadingAnchor();
  invalidateGeometry();
  if (anchor && !document.getElementById('searchPanel').contains(document.activeElement) && document.activeElement !== readerSearch) holdReadingPosition(anchor);
});
window.addEventListener('orientationchange', measureStackHeight);
window.addEventListener('orientationchange', updateTabIndicator);

// ══════════════════════════════════════════════════════
// KEYBOARD DISMISSAL
// ══════════════════════════════════════════════════════

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!document.getElementById('searchPanel').hidden) { e.preventDefault(); closeSearch(true); return; }
  if (welcomeOpen) { e.preventDefault(); closeWelcome(); return; }
  if (introOpen) { e.preventDefault(); closeIntro(); return; }
  if (helpOpen) { e.preventDefault(); closeHelp(); return; }
  if (document.getElementById('indexPanel').classList.contains('open')) {
    e.preventDefault();
    const button = document.querySelector('.tab-btn.active');
    closeIndex();
    button?.focus();
    return;
  }
  closeLangMenu();
});

// Help labels follow the reference layout and only describe visible controls.
const HELP_TARGETS = [
  { sel: '#introBtn',                              key: 'introduction' },
  { sel: '#catalogueLink',                         key: 'catalogue' },
  { sel: '#btnTib',                                key: 'helpTib' },
  { sel: '#btnPho',                                key: 'helpPho' },
  { sel: '#btnEng',                                key: 'helpEng' },
  { sel: '#helpBtn',                               key: 'helpTitle' },
  { sel: '#btnSettings',                           key: 'settings' },
  { sel: '#langSelectBtn',                         key: 'langMenu' },
  { sel: '#currentVolumeBtn',                       key: 'volumePicker' },
  { sel: '.tab-btn[data-tab="INDEX"]',             key: 'tabIndex' },
  { sel: '#scrollTopBtn',                          key: 'helpBeginning' },
  { sel: '.bar-btn[onclick="changeSpeed(-1)"]',    key: 'barSlower' },
  { sel: '#btnPlay',                               key: 'barPlayPause' },
  { sel: '.bar-btn[onclick="changeSpeed(1)"]',     key: 'barFaster' },
  { sel: '#btnPage',                               key: 'barPages' },
  { sel: '#btnFS',                                 key: 'barFullscreen' },
  { sel: '#btnTilt',                               key: 'barTilt' },
  { sel: '#btnTheme',                              key: 'barTheme' },
  { sel: '.bar-btn[onclick="changeFontSize(-1)"]', key: 'barSmaller' },
  { sel: '.bar-btn[onclick="changeFontSize(1)"]',  key: 'barLarger' }
];

const HELP_PAD = 6;      /* keep a label this far off the viewport edge */
const HELP_GUTTER = 8;   /* clear space between two labels in one row */
const HELP_BAR_GAP = 12; /* bar to the first row of labels */
const HELP_ROW_GAP = 8;  /* row to row, including room for connectors */

let helpOpen = false;
let helpPrevFocus = null;
let helpResumeAuto = false;
let helpResumeTilt = false;
let helpScrollX = 0;
let helpScrollY = 0;
let helpResized = false;
let helpLayoutFrame = 0;

/* On screen for real, not merely present in the document. */
function helpOnScreen(el) {
  if (!el) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  if (parseFloat(cs.opacity) < 0.05) return false;
  /* offsetParent is null inside a display:none subtree — and also for
     anything fixed, which is on screen all the same. */
  if (el.offsetParent === null && cs.position !== 'fixed') return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  return r.right > 0 && r.bottom > 0 &&
         r.left < window.innerWidth && r.top < window.innerHeight;
}

function helpIntersects(a, b, gap = 0) {
  return a.left < b.right + gap && a.right > b.left - gap &&
         a.top < b.bottom + gap && a.bottom > b.top - gap;
}

/* Keep labels outside the controls, including the floating title-return
   and page-navigation buttons. Each row is measured rather than assumed. */
function helpPackRows(items, vw, edge, direction, obstacles) {
  items.sort((a, b) => direction<0 && innerHeight<420 ? b.w-a.w || a.cx-b.cx : a.cx-b.cx);
  const height = Math.max(0, ...items.map(item => item.h));
  items.forEach(item => {
    const left = Math.max(HELP_PAD, Math.min(item.cx - item.w / 2, vw - HELP_PAD - item.w));
    const base = direction > 0 ? edge : Math.min(edge, item.control.top);
    let row = 0, rect;
    do {
      const offset = HELP_BAR_GAP + row * (height + HELP_ROW_GAP);
      const top = direction > 0 ? base + offset : base - offset - item.h;
      const positions = innerHeight<420 ? [left,
        ...obstacles.flatMap(r=>[r.left-HELP_GUTTER-item.w,r.right+HELP_GUTTER])]
        .filter(x=>x>=HELP_PAD && x+item.w<=vw-HELP_PAD && Math.abs(x-left)<=64)
        .sort((a,b)=>Math.abs(a-left)-Math.abs(b-left)) : [left];
      const candidates = positions.map(x=>({left:x,right:x+item.w,top,bottom:top+item.h}));
      rect = candidates.find(candidate=>!obstacles.some(other=>helpIntersects(candidate,other,HELP_GUTTER))) || candidates[0];
      row++;
    } while (rect.top >= HELP_PAD && obstacles.some(other => helpIntersects(rect, other, HELP_GUTTER)));
    /* In a short landscape viewport, use a free horizontal gap instead
       of continuing the staircase off the top of the screen. */
    if (rect.top < HELP_PAD || rect.bottom > innerHeight-HELP_PAD) {
      const xs = [left, HELP_PAD, vw-HELP_PAD-item.w,
        ...obstacles.flatMap(r=>[r.left-HELP_GUTTER-item.w,r.right+HELP_GUTTER])];
      const ys = [edge+direction*HELP_BAR_GAP-(direction<0?item.h:0),
        ...obstacles.flatMap(r=>[r.top-HELP_GUTTER-item.h,r.bottom+HELP_GUTTER])];
      let best = Infinity;
      for (const x of xs) for (const y of ys) {
        const candidate={left:x,right:x+item.w,top:y,bottom:y+item.h};
        if (x<HELP_PAD || candidate.right>vw-HELP_PAD || y<HELP_PAD || candidate.bottom>innerHeight-HELP_PAD) continue;
        if (obstacles.some(other=>helpIntersects(candidate,other,HELP_GUTTER))) continue;
        const headerPenalty=direction<0 && y<document.getElementById('stickyStack').getBoundingClientRect().bottom+HELP_BAR_GAP ? 10000 : 0;
        const cost=headerPenalty+Math.abs(x-left)+4*Math.abs(y-(base+direction*HELP_BAR_GAP-(direction<0?item.h:0)));
        if (cost<best) {best=cost;rect=candidate;}
      }
    }
    item.el.style.left = rect.left + 'px';
    item.el.style.top = rect.top + 'px';
    item.label = rect;
    obstacles.push(rect);
  });
}

/* SVG bounds reach the visible icon, instead of the much larger hit area.
   Tabs include their lettering; a plain text button uses its own outline. */
function helpTargetRect(el) {
  if (!el.matches('.bar-btn, .tab-btn, #scrollTopBtn, #introBtn')) return el.getBoundingClientRect();
  const parts = [...el.querySelectorAll('svg, .tab-syllable, [data-i18n]')].filter(helpOnScreen);
  const rects = (parts.length ? parts : [el]).map(part => {
    if (part.tagName.toLowerCase() !== 'svg') return part.getBoundingClientRect();
    const box=part.getBBox(), matrix=part.getScreenCTM();
    if (!matrix) return part.getBoundingClientRect();
    const corners=[[box.x,box.y],[box.x+box.width,box.y],[box.x,box.y+box.height],[box.x+box.width,box.y+box.height]]
      .map(([x,y])=>new DOMPoint(x,y).matrixTransform(matrix));
    return {left:Math.min(...corners.map(p=>p.x)),right:Math.max(...corners.map(p=>p.x)),
      top:Math.min(...corners.map(p=>p.y)),bottom:Math.max(...corners.map(p=>p.y))};
  });
  return {left:Math.min(...rects.map(r => r.left)), right:Math.max(...rects.map(r => r.right)),
    top:Math.min(...rects.map(r => r.top)), bottom:Math.max(...rects.map(r => r.bottom))};
}

/* Find an orthogonal path through the gaps between labels and controls.
   The endpoint stays 3px off the actual icon. Multiple entry sides allow
   header connectors to go around the search field and intervening tabs. */
function helpRoute(label, target, obstacles, vw, vh) {
  const anchors = r => [
    {x:(r.left+r.right)/2, y:r.top-3}, {x:(r.left+r.right)/2, y:r.bottom+3},
    {x:r.left-3, y:(r.top+r.bottom)/2}, {x:r.right+3, y:(r.top+r.bottom)/2}
  ];
  const starts = anchors(label), ends = anchors(target);
  const xs = [...new Set([2, vw-2, ...starts.concat(ends).map(p=>p.x),
    ...obstacles.flatMap(r=>[r.left-1,r.right+1])])].filter(x=>x>=1 && x<=vw-1).sort((a,b)=>a-b);
  const ys = [...new Set([2, vh-2, ...starts.concat(ends).map(p=>p.y),
    ...obstacles.flatMap(r=>[r.top-1,r.bottom+1])])].filter(y=>y>=1 && y<=vh-1).sort((a,b)=>a-b);
  const nx = xs.length, count = nx*ys.length;
  const point = n => ({x:xs[n%nx], y:ys[Math.floor(n/nx)]});
  const index = p => { const x=xs.indexOf(p.x), y=ys.indexOf(p.y); return x<0 || y<0 ? -1 : y*nx+x; };
  const blocked = p => obstacles.some(r=>p.x>=r.left && p.x<=r.right && p.y>=r.top && p.y<=r.bottom);
  const clear = (a,b) => !obstacles.some(r=>a.y===b.y
    ? a.y>=r.top && a.y<=r.bottom && Math.max(a.x,b.x)>r.left && Math.min(a.x,b.x)<r.right
    : a.x>=r.left && a.x<=r.right && Math.max(a.y,b.y)>r.top && Math.min(a.y,b.y)<r.bottom);
  const goals = new Set(ends.filter(p=>!blocked(p)).map(index).filter(n=>n>=0));
  const distance = new Float64Array(count*2).fill(Infinity);
  const parent = new Int32Array(count*2).fill(-1);
  const heap = [];
  const push = entry => {
    let i=heap.length; heap.push(entry);
    while (i>0) { const p=(i-1)>>1; if (heap[p].score<=entry.score) break; heap[i]=heap[p]; i=p; }
    heap[i]=entry;
  };
  const pop = () => {
    const first=heap[0], last=heap.pop();
    if (heap.length) {
      let i=0;
      while (i*2+1<heap.length) {
        let c=i*2+1;
        if (c+1<heap.length && heap[c+1].score<heap[c].score) c++;
        if (heap[c].score>=last.score) break;
        heap[i]=heap[c]; i=c;
      }
      heap[i]=last;
    }
    return first;
  };
  const estimate = p => Math.min(...ends.map(end=>Math.abs(end.x-p.x)+Math.abs(end.y-p.y)));
  starts.filter(p=>!blocked(p)).forEach(p=>{
    const n=index(p); if (n<0) return;
    for (let dir=0;dir<2;dir++) { distance[n*2+dir]=0; push({state:n*2+dir,cost:0,score:estimate(p)}); }
  });
  while (heap.length) {
    const current=pop(), state=current.state, n=Math.floor(state/2), dir=state%2;
    if (current.cost!==distance[state]) continue;
    if (goals.has(n)) {
      const path=[];
      for (let s=state;s>=0;s=parent[s]) path.push(point(Math.floor(s/2)));
      return path.reverse().filter((p,i,all)=>i===0 || i===all.length-1 ||
        (all[i-1].x!==all[i+1].x && all[i-1].y!==all[i+1].y));
    }
    const p=point(n), x=n%nx;
    for (const next of [x>0?n-1:-1,x<nx-1?n+1:-1,n-nx,n+nx]) {
      if (next<0 || next>=count) continue;
      const q=point(next), nextDir=p.y===q.y?0:1, s=next*2+nextDir;
      const cost=current.cost+Math.abs(q.x-p.x)+Math.abs(q.y-p.y)+(dir===nextDir?0:10);
      if (cost>=distance[s] || blocked(q) || !clear(p,q)) continue;
      distance[s]=cost; parent[s]=state; push({state:s,cost,score:cost+estimate(q)});
    }
  }
  return [];
}

function layoutHelp() {
  const wires = document.getElementById('helpWires');
  const labels = document.getElementById('helpLabels');
  const hint = document.getElementById('helpHint');

  wires.textContent = '';
  labels.textContent = '';

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const stack = document.getElementById('stickyStack');
  const stackRect = stack.getBoundingClientRect();
  const stackLive = stackRect.height > 0;

  const chrome = [];
  const bottom = [];
  HELP_TARGETS.forEach(target => {
    const el = document.querySelector(target.sel);
    if (!helpOnScreen(el)) return;
    const r = el.getBoundingClientRect();
    const item = { cx: r.left + r.width / 2, control:r, target:helpTargetRect(el), node:el, selector:target.sel, text:t(target.key) };
    (stackLive && stack.contains(el) ? chrome : bottom).push(item);
  });

  const all = chrome.concat(bottom);
  hint.style.display = all.length ? '' : 'none';
  if (!all.length) return;

  /* Build every label before measuring any of them. The overlay is
     already shown by now, so these measure for real rather than zero. */
  all.forEach(item => {
    const el = document.createElement('span');
    el.className = 'help-label';
    el.textContent = item.text;
    el.dataset.helpTarget = item.selector;
    el.style.left = '0px';
    el.style.top = '0px';
    labels.appendChild(el);
    item.el = el;
  });
  all.forEach(item => {
    const r = item.el.getBoundingClientRect();
    item.w = r.width;
    item.h = r.height;
  });

  const controls = [...document.querySelectorAll('#stickyStack button, #readerSearch, #scrollTopBtn, .reader-toolbar .bar-btn, #pageNavigation')]
    .filter(helpOnScreen).map(node=>({node, ...node.getBoundingClientRect().toJSON()}));
  const occupied = controls.slice();
  helpPackRows(chrome, vw, stackRect.bottom, 1, occupied);
  const toolbar = document.querySelector('.reader-toolbar').getBoundingClientRect();
  helpPackRows(bottom, vw, toolbar.top, -1, occupied);

  const chromeBottom = Math.max(stackLive?stackRect.bottom:0, ...chrome.map(item=>item.label.bottom));
  const bottomTop = Math.min(vh, ...bottom.map(item=>item.label.top));
  const hintRect = hint.getBoundingClientRect();
  hint.style.display = bottomTop-chromeBottom >= hintRect.height+HELP_ROW_GAP*2 ? '' : 'none';
  hint.style.left = Math.max(HELP_PAD,(vw-hintRect.width)/2)+'px';
  hint.style.top = ((chromeBottom+bottomTop-hintRect.height)/2)+'px';

  wires.setAttribute('viewBox', '0 0 '+vw+' '+vh);
  const inflate = (r,gap) => ({left:r.left-gap,right:r.right+gap,top:r.top-gap,bottom:r.bottom+gap});
  all.forEach(item=>{
    const obstacles = controls.filter(control=>control.node!==item.node)
      .map(control=>inflate(control.node.id==='pageNavigation'?control:helpTargetRect(control.node),2))
      .concat(all.map(other=>inflate(other.label,2)), [inflate(item.target,1)]);
    const path = helpRoute(item.label,item.target,obstacles,vw,vh);
    const wire = document.createElementNS('http://www.w3.org/2000/svg','polyline');
    wire.setAttribute('class','help-wire');
    wire.dataset.helpTarget = item.selector;
    wire.setAttribute('points',path.map(p=>p.x+','+p.y).join(' '));
    wires.appendChild(wire);
  });
}

function openHelp() {
  if (helpOpen) return;
  helpOpen = true;

  /* Hold whatever would move the page underneath. Both engines drive
     their own indicator as they stop, so the ▶/❚❚ face keeps telling
     the truth about the engine rather than about the overlay. */
  helpResumeAuto = isAutoScrolling;
  helpResumeTilt = isTiltScrolling;
  if (isAutoScrolling) stopAutoScroll();
  if (isTiltScrolling) stopTiltScroll();

  helpScrollX = window.scrollX;
  helpScrollY = window.scrollY;
  helpResized = false;
  helpPrevFocus = document.activeElement;

  document.body.classList.add('help-active');
  document.getElementById('contentArea').classList.add('help-recede');
  document.getElementById('indexPanel').classList.add('help-recede');

  document.getElementById('helpOverlay').hidden = false;   /* shown before measuring */
  document.getElementById('helpBtn').setAttribute('aria-expanded', 'true');

  layoutHelp();
  queueHelpLayout();

  document.getElementById('helpDismiss').focus({ preventScroll: true });

  if (window.scrollX !== helpScrollX || window.scrollY !== helpScrollY) {
    window.scrollTo(helpScrollX, helpScrollY);
  }
}

function closeHelp(restoreFocus) {
  if (!helpOpen) return;
  helpOpen = false;

  document.getElementById('helpOverlay').hidden = true;
  document.getElementById('helpWires').textContent = '';
  document.getElementById('helpLabels').textContent = '';
  document.body.classList.remove('help-active');

  document.getElementById('contentArea').classList.remove('help-recede');
  document.getElementById('indexPanel').classList.remove('help-recede');
  document.getElementById('helpBtn').setAttribute('aria-expanded', 'false');

  if (restoreFocus !== false) {
    const btn = document.getElementById('helpBtn');
    const back = helpOnScreen(btn) ? btn : helpPrevFocus;
    if (back && back.focus) back.focus({ preventScroll: true });
  }
  helpPrevFocus = null;

  if (!helpResized && (window.scrollX !== helpScrollX || window.scrollY !== helpScrollY)) {
    window.scrollTo(helpScrollX, helpScrollY);
  }

  /* Resume exactly what was held, and nothing else. */
  if (helpResumeAuto) startAutoScroll();
  if (helpResumeTilt) startTiltScroll();
  helpResumeAuto = false;
  helpResumeTilt = false;
}

function toggleHelp() {
  helpOpen ? closeHelp() : openHelp();
}

/* Reader reflow updates page-navigation positions in its animation frame.
   Measure after that work, so rotation never leaves stale endpoints. */
function queueHelpLayout() {
  if (!helpOpen || helpLayoutFrame) return;
  helpLayoutFrame = requestAnimationFrame(() => {
    helpLayoutFrame = 0;
    if (helpOpen) layoutHelp();
  });
}
window.addEventListener('resize', () => {
  if (helpOpen) { helpResized = true; queueHelpLayout(); }
});
window.addEventListener('orientationchange', () => {
  if (helpOpen) setTimeout(queueHelpLayout, 120);
});
document.fonts.ready.then(queueHelpLayout);
if (typeof ResizeObserver !== 'undefined') {
  const helpGeometry = new ResizeObserver(queueHelpLayout);
  helpGeometry.observe(document.getElementById('stickyStack'));
  helpGeometry.observe(document.querySelector('.bottom-bar'));
}

/* Routes a tap cannot intercept. */
window.addEventListener('popstate', () => closeHelp(false));
window.addEventListener('hashchange', () => closeHelp(false));

// ══════════════════════════════════════════════════════
// INTRODUCTION — prose, sheet and welcome card
//
// The prose is data rather than markup, so a language can
// carry its own edition of it and the sheet is redrawn on a
// language switch. A language without one falls back to
// English, exactly the way the interface strings do.
//
// Block shapes: { h } heading, { p } paragraph, { ul } list,
// { dl } term / definition pairs. Inline **bold** and
// *italic* are honoured; everything else is escaped. Headings and
// paragraphs may specify a source language; paragraphs may link to a contact.
// ══════════════════════════════════════════════════════

const INTRO_L10N = {
  "en": {
    "about": [
      {
        "p": "The **Pedling Choekhor** brings together the collected termas of Pema Lingpa in 32 Tibetan volumes."
      },
      {
        "p": "The reader follows the numbered source PDFs in order. The Wam volume is available in the separate Ewam reader."
      },
      {"p":"Open the Ewam reader.","href":"https://ewam.arybszleger.com"}
    ],
    "howTo": [
      {
        "p": "Choose a volume from the title menu. Open **Index**, expand a volume, and select a heading to begin reading there. Search covers all 32 volumes online and the volumes available on your device offline. Each volume remembers your last reading position."
      },
      {
        "p": "Open **Catalogue** beside **Introduction** to browse Tibetan titles with optional English translations. Open **Offline reading** and choose a volume or the entire collection. Each download shows its size and includes the artwork."
      },
      {
        "p": "Choose **Continuous text** in Settings to read across the printed folios. Choose **Source folios** to see the original page divisions. **Folio labels** shows the page number and marginal text in that view."
      },
      {
        "p": "Select the **page icon** between Faster (+) and Fullscreen to turn pages without animation. Swipe left for the next page or right for the previous page. Use the arrows below the text, tap the left or right edge, or use the arrow keys, Page Up/Down, or Space (Shift+Space to go back). Pages keep whole lines and adapt to portrait, landscape, and text size changes. Select the page icon again to return to scrolling. Automatic and tilt scrolling are paused in page mode."
      },
      {
        "p": "Use **Play/Pause** to start or stop automatic scrolling, and **Slower** or **Faster** to adjust its speed. Touching or manually scrolling the page temporarily pauses automatic movement."
      },
      {
        "p": "**Tilt scroll** moves the text as you change the angle of your device. It may ask for motion access when first enabled. Automatic scrolling and tilt scrolling are used separately."
      },
      {
        "p": "Use **Fullscreen** to hide the header and bottom options. Only the expand/contract icon remains; tap it to restore the controls. In page mode, edge taps and keyboard page turns still work in fullscreen. The text size controls adjust the lettering. Pinch to decrease the size by 1, or spread two fingers to increase it by 1, once per gesture in page mode. In scroll mode, use the text size controls. The sun/moon button switches themes. **Help** labels the visible controls."
      },
      {
        "p": "The **up arrow** returns to the beginning of the current title. Tap it again to go to the preceding title; further taps continue backward through the volume."
      },
      {
        "p": "In **Settings**, turn on **Split screen** to read two texts side by side. Each pane has its own volume and text selectors. Use the pane buttons in search results to open a match on either side."
      }
    ],
    "welcome": [
      {
        "p": "Read the collected termas of Pema Lingpa. Choose a volume to begin."
      }
    ]
  }
};

function introBundle() {
  return INTRO_L10N[state.lang] || INTRO_L10N.en;
}

/* Escape first, then the two inline marks — bold before italic, so a
   nested **phrase (*term*)** keeps both. */
function introInline(s) {
  return esc(s)
    .replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+?)\*/g, '<em>$1</em>');
}

function introRender(blocks) {
  return blocks.map(b => {
    const lang = b.lang ? ' lang="' + esc(b.lang) + '"' : '';
    if (b.h)  return '<h3' + lang + '>' + introInline(b.h) + '</h3>';
    if (b.p)  return '<p' + lang + '>' + (b.href ? '<a href="' + esc(b.href) + '">' + introInline(b.p) + '</a>' : introInline(b.p)) + '</p>';
    if (b.ul) return '<ul>' + b.ul.map(li => '<li>' + introInline(li) + '</li>').join('') + '</ul>';
    if (b.dl) return '<dl>' + b.dl.map(row =>
      '<dt>' + introInline(row[0]) + '</dt><dd>' + introInline(row[1]) + '</dd>').join('') + '</dl>';
    return '';
  }).join('');
}

/* The opening paragraph stands in for the whole section; CSS clamps it
   to its first few lines, so there is no separate summary to keep in
   step with the text it summarises. */
function introPreview(blocks) {
  const first = blocks.filter(b => b.p)[0];
  return first ? '<p>' + introInline(first.p) + '</p>' : '';
}

/* Draw the prose for the active language. Called from applyLanguage(),
   so the sheet never keeps the previous edition's text. */
function buildIntro() {
  const b = introBundle();
  const fill = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };
  fill('introAboutPreview', introPreview(b.about));
  fill('introAboutBody',    introRender(b.about));
  fill('introHowPreview',   introPreview(b.howTo));
  fill('introHowBody',      introRender(b.howTo));
  fill('welcomeBody',       introRender(b.welcome));

  /* The two expanders are named by their own state rather than by a
     data-i18n attribute, so they are relabelled here. */
  ['introAbout', 'introHow'].forEach(id => {
    const sec = document.getElementById(id);
    if (sec) setIntroSection(id, sec.classList.contains('open'));
  });
}

function setIntroSection(id, open) {
  const sec = document.getElementById(id);
  if (!sec) return;
  sec.classList.toggle('open', !!open);
  const head = sec.querySelector('.intro-acc-head');
  if (head) head.setAttribute('aria-expanded', String(!!open));
  const more = sec.querySelector('.intro-more');
  if (more) more.textContent = open ? t('introCollapse') : t('introExpand');
}

function toggleIntroSection(id) {
  const sec = document.getElementById(id);
  if (!sec) return;
  setIntroSection(id, !sec.classList.contains('open'));
}

// ── Opening and closing ───────────────────────────────────────────────

let introOpen = false;
let introPrevFocus = null;
let introHideTimer = null;

let welcomeOpen = false;
let welcomeShown = false;
let welcomePrevFocus = null;

let overlayLocked = false;
let overlayPrevOverflow = '';
let overlayResumeAuto = false;
let overlayResumeTilt = false;

/* One page-lock for both cards: whichever is up blurs and freezes what
   lies behind it, and the lock lifts only once neither is up — so
   handing over from the welcome card to the sheet does not flash the
   liturgy back into focus in between. */
function overlaySync() {
  const want = introOpen || welcomeOpen;
  if (want === overlayLocked) return;
  overlayLocked = want;

  if (want) {
    /* Hold whatever would move the page underneath, the way the help
       overlay does. Both engines drive their own indicator as they
       stop, so the ▶/❚❚ face keeps telling the truth. */
    overlayResumeAuto = isAutoScrolling;
    overlayResumeTilt = isTiltScrolling;
    if (isAutoScrolling) stopAutoScroll();
    if (isTiltScrolling) stopTiltScroll();

    overlayPrevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('overlay-blur');
  } else {
    document.body.style.overflow = overlayPrevOverflow;
    document.body.classList.remove('overlay-blur');

    if (overlayResumeAuto) startAutoScroll();
    if (overlayResumeTilt) startTiltScroll();
    overlayResumeAuto = false;
    overlayResumeTilt = false;
  }
}

/* `section` picks which part opens expanded: 'about', 'howTo', or
   nothing at all, in which case both show their preview. */
function openIntro(section) {
  const ov = document.getElementById('introOverlay');
  if (!ov) return;

  if (introHideTimer) { clearTimeout(introHideTimer); introHideTimer = null; }

  setIntroSection('introAbout', section === 'about');
  setIntroSection('introHow',   section === 'howTo');

  const scroller = document.getElementById('introScroll');
  if (scroller) scroller.scrollTop = 0;

  if (introOpen) return;
  introOpen = true;
  introPrevFocus = document.activeElement;
  overlaySync();

  ov.hidden = false;
  document.getElementById('introBtn').setAttribute('aria-expanded', 'true');
  requestAnimationFrame(() => { if (introOpen) ov.classList.add('open'); });
  document.getElementById('introClose').focus({ preventScroll: true });
}

function closeIntro(restoreFocus) {
  if (!introOpen) return;
  introOpen = false;

  const ov = document.getElementById('introOverlay');
  ov.classList.remove('open');
  document.getElementById('introBtn').setAttribute('aria-expanded', 'false');

  /* Let the sheet finish leaving before it is taken out of the layout. */
  if (introHideTimer) clearTimeout(introHideTimer);
  introHideTimer = setTimeout(() => {
    introHideTimer = null;
    if (!introOpen) ov.hidden = true;
  }, 340);

  overlaySync();

  if (restoreFocus !== false) {
    /* Back to the button that opened it whenever that button is on
       screen — in fullscreen the header is gone, so fall back to
       whatever held focus before. */
    const btn = document.getElementById('introBtn');
    const back = (btn && btn.offsetParent !== null) ? btn : introPrevFocus;
    if (back && back.focus) back.focus({ preventScroll: true });
  }
  introPrevFocus = null;
}

/* DOM only: used both by the plain close and by the hand-over to the
   sheet, which must not let the page-lock lift in between. */
function hideWelcomeCard() {
  welcomeOpen = false;
  document.getElementById('welcomeBackdrop').classList.remove('open');
  document.getElementById('welcomeCard').classList.remove('open');
}

/* Shown once per visit, after the entrance animation has cleared. */
function openWelcome() {
  if (state.hasEntered || welcomeShown || welcomeOpen || introOpen) return;
  const card = document.getElementById('welcomeCard');
  if (!card) return;

  welcomeShown = true;
  welcomeOpen = true;
  welcomePrevFocus = document.activeElement;
  overlaySync();

  document.getElementById('welcomeBackdrop').classList.add('open');
  card.classList.add('open');
  card.scrollTop = 0;
  card.focus({ preventScroll: true });
}

function closeWelcome() {
  if (!welcomeOpen) return;
  state.hasEntered = true;
  saveState();
  hideWelcomeCard();
  overlaySync();

  const back = welcomePrevFocus;
  welcomePrevFocus = null;
  if (back && back.focus && document.contains(back)) back.focus({ preventScroll: true });
}

function welcomeGo(section) {
  if (!welcomeOpen) return;
  hideWelcomeCard();
  welcomePrevFocus = null;
  openIntro(section);
}

/* Routes a tap cannot intercept. */
window.addEventListener('popstate',   () => closeIntro(false));
window.addEventListener('hashchange', () => closeIntro(false));

function linkedText() {
  const bid = location.hash.slice(1);
  const tab = bid.split('-')[0];
  const volume = volumeById.get(tab);
  return volume?.index.some(entry => entry.bid === bid) ? {tab, bid} : null;
}

function openLinkedText(target) {
  closeWelcome();
  if (isSplitMode()) return jumpSplitPaneToBlock(splitState.activePane, target.tab, target.bid);
  if (state.activeTab !== target.tab) return jumpToSource(target.tab, target.bid);
  ++latestVolumeRequest;
  clearVolumeError();
  positionAtSource(target.bid);
}

window.addEventListener('hashchange', () => {
  const target = linkedText();
  if (readerReady && target) openLinkedText(target);
});

(async function init() {
  const target = linkedText();
  if (target) {
    state.activeTab = target.tab;
    state.hasEntered = true;
  }
  setupVolumePickers();
  startOfflineSupport();
  let unavailable = null;
  try { await loadVolume(state.activeTab); }
  catch {
    // When a reader saved individual volumes, their last online volume (or
    // a catalogue destination) may be unavailable. Open a saved volume so
    // the reader and its volume picker remain usable.
    const fallback = await firstCachedVolume();
    if (!fallback || fallback.id === state.activeTab) { showVolumeError(state.activeTab, true); return; }
    try { await loadVolume(fallback.id); }
    catch { showVolumeError(state.activeTab, true); return; }
    unavailable = state.activeTab;
    state.activeTab = fallback.id;
    document.getElementById('welcomeVolume').value = fallback.id;
  }
  syncTextLayoutControls();
  setSourceFolios(state.showSourceFolios);
  applyTheme();
  syncReadingMode();

  // Set active tab buttons
  document.querySelectorAll('.tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === state.activeTab);
  });

  // Restore the saved reader size and script toggles, then draw the whole
  // app — chrome included — in the saved master language.
  applyFontSize();
  syncScriptToggles();
  applyLanguage();

  measureStackHeight();
  updateTabIndicator();
  // Re-measure after fonts/layout settle
  requestAnimationFrame(() => requestAnimationFrame(() => {
    measureStackHeight();
    updateTabIndicator();
  }));
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      measureStackHeight();
      updateTabIndicator();
      // Font loading can move the current index boundary.
      queueIndexLocationUpdate(true);
      queuePageLayout();
    });
  } else {
    queueIndexLocationUpdate(true);
  }

  /* If the entrance finished before this script ran, the welcome card
     is ours to raise; otherwise the loader raises it on its way out. */
  const resume = () => {
    readerReady = true;
    const destination = linkedText();
    if (destination && destination.tab !== unavailable) openLinkedText(destination);
    else restoreCollectionPosition();
    if (unavailable) showVolumeError(unavailable);
    if (window.__ykLoaderDone) openWelcome();
  };
  document.fonts.ready.then(() => requestAnimationFrame(resume));

})();
