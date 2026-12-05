// ══════════════════════════════════════════════════════
// SETTINGS MENU, SPLIT-SCREEN VIEWER & CROSS-PANE SEARCH
// ══════════════════════════════════════════════════════

const SPLIT_STORAGE_KEY = 'pedling-split-settings';

function defaultSplitState() {
  return {
    active: false,
    orientation: 'auto',   // 'auto' | 'horizontal' | 'vertical'
    dividerMode: 'fixed',  // 'fixed' (50%) | 'draggable'
    textSizing: 'optimal', // 'optimal' | 'free'
    ratio: 50,
    activePane: 'A',
    paneA: { tab: VOLUMES[0].id, sectionIdx: 0 },
    paneB: { tab: VOLUMES[1].id, sectionIdx: 0 }
  };
}

function loadSplitState() {
  try {
    const raw = localStorage.getItem(SPLIT_STORAGE_KEY);
    const d = defaultSplitState();
    if (!raw) return d;
    const p = JSON.parse(raw);
    const merged = { ...d, ...p };
    if (!['auto', 'horizontal', 'vertical'].includes(merged.orientation)) merged.orientation = 'auto';
    if (!['fixed', 'draggable'].includes(merged.dividerMode)) merged.dividerMode = 'fixed';
    if (!['optimal', 'free'].includes(merged.textSizing)) merged.textSizing = 'optimal';
    if (!Number.isFinite(merged.ratio)) merged.ratio = 50;
    merged.ratio = Math.max(20, Math.min(80, merged.ratio));
    if (!['A', 'B'].includes(merged.activePane)) merged.activePane = 'A';
    for (const k of ['paneA', 'paneB']) {
      const pane = merged[k] && typeof merged[k] === 'object' ? merged[k] : d[k];
      const tab = volumeById.has(pane.tab) ? pane.tab : d[k].tab;
      const idx = Number.isInteger(pane.sectionIdx) && pane.sectionIdx >= 0 ? pane.sectionIdx : 0;
      merged[k] = { tab, sectionIdx: idx };
    }
    return merged;
  } catch {
    return defaultSplitState();
  }
}

let splitState = loadSplitState();
window.currentSplitTabs = () => [splitState.paneA.tab, splitState.paneB.tab];
let splitMatchState = {
  query: '',
  A: { ranges: [], index: 0 },
  B: { ranges: [], index: 0 }
};
let splitPrevReadingMode = null;
let pendingSelectionMatch = null;
let settingsOpen = false;

function saveSplitState() {
  try { localStorage.setItem(SPLIT_STORAGE_KEY, JSON.stringify(splitState)); } catch {}
}

function isSplitMode() {
  return !!splitState.active;
}

function effectiveSplitOrientation() {
  if (splitState.orientation === 'horizontal' || splitState.orientation === 'vertical') {
    return splitState.orientation;
  }
  return window.innerWidth <= 768 ? 'horizontal' : 'vertical';
}

function measureSplitBottomHeight() {
  const bar = document.querySelector('.bottom-bar');
  const h = bar ? Math.ceil(bar.getBoundingClientRect().height) : 64;
  document.documentElement.style.setProperty('--split-bottom-h', h + 'px');
}

// ── SETTINGS POPOVER ───────────────────────────────────

function syncSettingsUI() {
  const toggle = document.getElementById('splitMasterToggle');
  if (toggle) toggle.checked = isSplitMode();
  const sub = document.getElementById('splitSettingsOptions');
  if (sub) sub.hidden = !isSplitMode();

  document.querySelectorAll('[data-split-orient]').forEach(btn => {
    const on = btn.dataset.splitOrient === splitState.orientation;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-checked', String(on));
  });
  document.querySelectorAll('[data-split-divider]').forEach(btn => {
    const on = btn.dataset.splitDivider === splitState.dividerMode;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-checked', String(on));
  });
  document.querySelectorAll('[data-split-sizing]').forEach(btn => {
    const on = btn.dataset.splitSizing === splitState.textSizing;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-checked', String(on));
  });

  const gear = document.getElementById('btnSettings');
  if (gear) {
    gear.classList.toggle('is-active', isSplitMode());
    gear.setAttribute('aria-expanded', String(settingsOpen));
  }
}

function openSettings() {
  if (settingsOpen) return;
  if (typeof closeSearch === 'function') closeSearch();
  if (typeof closeIndex === 'function') closeIndex();
  if (typeof closeHelp === 'function') closeHelp(false);
  if (typeof closeCollectionMenu === 'function') closeCollectionMenu();
  settingsOpen = true;
  measureStackHeight();
  syncSettingsUI();
  const overlay = document.getElementById('settingsOverlay');
  if (overlay) overlay.hidden = false;
  document.getElementById('splitMasterToggle')?.focus({ preventScroll: true });
}

function closeSettings(restoreFocus = false) {
  if (!settingsOpen) return;
  settingsOpen = false;
  const overlay = document.getElementById('settingsOverlay');
  if (overlay) overlay.hidden = true;
  syncSettingsUI();
  if (restoreFocus) document.getElementById('btnSettings')?.focus({ preventScroll: true });
}

function toggleSettings() {
  if (settingsOpen) closeSettings(true);
  else openSettings();
}

function setSplitEnabled(enabled) {
  if (enabled) openSplitMode();
  else closeSplitMode();
  syncSettingsUI();
}

function setSplitOrientation(mode) {
  if (!['auto', 'vertical', 'horizontal'].includes(mode)) return;
  splitState.orientation = mode;
  saveSplitState();
  updateSplitOrientationUI();
  applySplitFontSize();
  syncSettingsUI();
}

function setSplitDividerMode(mode) {
  if (!['fixed', 'draggable'].includes(mode)) return;
  splitState.dividerMode = mode;
  if (mode === 'fixed') splitState.ratio = 50;
  saveSplitState();
  updateSplitOrientationUI();
  applySplitFontSize();
  syncSettingsUI();
}

function setSplitTextSizing(mode, silent = false) {
  if (!['optimal', 'free'].includes(mode)) return;
  splitState.textSizing = mode;
  saveSplitState();
  applySplitFontSize();
  if (!silent) syncSettingsUI();
  else syncSettingsUI();
}

// ── SPLIT FONT SIZING & TOOLBAR DISABLE STATE ──────────

function applySplitFontSize() {
  const ws = document.getElementById('splitWorkspace');
  if (!ws) return;
  if (splitState.textSizing === 'optimal') {
    const pane = document.getElementById('splitPaneBodyA');
    const orient = effectiveSplitOrientation();
    const fallbackWidth = orient === 'vertical' ? window.innerWidth / 2 : window.innerWidth;
    const width = pane && pane.clientWidth > 60 ? pane.clientWidth : fallbackWidth;
    // Scale smoothly between 13px (narrow mobile/split) and 17px (wide desktop pane)
    const optimal = Math.round(Math.max(13, Math.min(17, width / 32)));
    ws.style.setProperty('--reader-fs', optimal + 'px');
  } else {
    const fs = (typeof state === 'object' && Number.isFinite(state.fontSize)) ? state.fontSize : 16;
    ws.style.setProperty('--reader-fs', fs + 'px');
  }
}

function syncSplitDisabledToolbar() {
  const active = isSplitMode();
  const selectors = [
    '.bar-btn[onclick="changeSpeed(-1)"]',
    '#btnPlay',
    '.bar-btn[onclick="changeSpeed(1)"]',
    '#btnPage',
    '#btnTilt'
  ];
  selectors.forEach(sel => {
    const el = document.querySelector(sel);
    if (!el) return;
    el.disabled = active;
    el.setAttribute('aria-disabled', String(active));
  });
}

// ── PANE NAVIGATION & RENDERING ────────────────────────

function clampSectionIdx(tab, idx) {
  const sections = (window.TABS_DATA && window.TABS_DATA[tab]) || [];
  if (!sections.length) return 0;
  return Math.max(0, Math.min(idx, sections.length - 1));
}

function currentSingleSectionIdx() {
  const sections = (window.TABS_DATA && window.TABS_DATA[state.activeTab]) || [];
  if (!sections.length) return 0;
  const line = typeof readerLine === 'function' ? readerLine() : 120;
  let best = 0;
  for (let i = 0; i < sections.length; i++) {
    const el = document.getElementById('section-' + i);
    if (!el) continue;
    if (el.getBoundingClientRect().top <= line + 40) best = i;
    else break;
  }
  return best;
}

function setActiveSplitPane(paneKey) {
  if (paneKey !== 'A' && paneKey !== 'B') return;
  splitState.activePane = paneKey;
  saveSplitState();
  const elA = document.getElementById('splitPaneA');
  const elB = document.getElementById('splitPaneB');
  if (elA) elA.classList.toggle('is-active', paneKey === 'A');
  if (elB) elB.classList.toggle('is-active', paneKey === 'B');
}

function updateSplitOrientationUI() {
  const panes = document.getElementById('splitPanes');
  const divider = document.getElementById('splitDivider');
  const effective = effectiveSplitOrientation();
  const fixed = splitState.dividerMode === 'fixed';
  const ratio = fixed ? 50 : splitState.ratio;
  if (panes) {
    panes.dataset.orientation = effective;
    panes.classList.toggle('is-fixed-split', fixed);
    panes.style.setProperty('--split-ratio', ratio + '%');
  }
  if (divider) {
    divider.classList.toggle('is-fixed', fixed);
    divider.tabIndex = fixed ? -1 : 0;
    divider.setAttribute('aria-orientation', effective === 'vertical' ? 'vertical' : 'horizontal');
    divider.setAttribute('aria-valuenow', String(Math.round(ratio)));
  }
}

function swapSplitPanes() {
  const tmp = { ...splitState.paneA };
  splitState.paneA = { ...splitState.paneB };
  splitState.paneB = tmp;
  saveSplitState();
  renderSplitPane('A');
  renderSplitPane('B');
  refreshSplitHighlights();
}

function syncSplitScriptClasses() {
  for (const id of ['splitPaneBodyA', 'splitPaneBodyB']) {
    const body = document.getElementById(id);
    if (!body) continue;
    body.classList.toggle('hide-tib', !state.showTibetan);
    body.classList.toggle('hide-pho', !state.showPhonetics);
    body.classList.toggle('hide-eng', !state.showTranslation);
  }
}

function populatePaneControls(paneKey) {
  const pane = paneKey === 'A' ? splitState.paneA : splitState.paneB;
  pane.sectionIdx = clampSectionIdx(pane.tab, pane.sectionIdx);

  document.getElementById('splitVolume' + paneKey).value = pane.tab;

  const select = document.getElementById('splitSelect' + paneKey);
  if (!select) return;
  const sections = (window.TABS_DATA && window.TABS_DATA[pane.tab]) || [];
  select.innerHTML = sections.map((sec, idx) => {
    return '<option lang="bo" value="' + idx + '"' + (idx === pane.sectionIdx ? ' selected' : '') + '>' +
      esc(sec.title) + '</option>';
  }).join('');
}

async function renderSplitPane(paneKey, opts = {}) {
  const pane = paneKey === 'A' ? splitState.paneA : splitState.paneB;
  const tab = pane.tab;
  const body = document.getElementById('splitPaneBody' + paneKey);
  if (!TABS_DATA[tab]) {
    body.textContent = 'Loading volume…';
    try { await loadVolume(tab); }
    catch {
      if (splitState['pane' + paneKey].tab === tab) {
        body.innerHTML = '<button type="button" class="split-ctrl-btn" onclick="renderSplitPane(\'' + paneKey + '\')">Retry loading this volume</button>';
      }
      return;
    }
  }
  if (splitState['pane' + paneKey] !== pane || pane.tab !== tab) return;
  pane.sectionIdx = clampSectionIdx(pane.tab, pane.sectionIdx);
  populatePaneControls(paneKey);

  if (!body) return;
  const sections = window.TABS_DATA[pane.tab] || [];
  const sec = sections[pane.sectionIdx];
  if (!sec) {
    body.innerHTML = '<p class="loading-text">No text selected.</p>';
    return;
  }

  const blocks = typeof sectionBlocks === 'function' ? sectionBlocks(sec) : sec.blocks;
  let html = '<div class="section-block" data-split-pane="' + paneKey + '" data-split-tab="' + pane.tab + '" data-split-sec="' + pane.sectionIdx + '">';
  const secTitle = typeof sectionTitle === 'function' ? sectionTitle(sec) : (sec.title || '');
  if (secTitle && !blocks.some(b => b.heading === 1)) {
    html += '<div class="section-heading" lang="bo">' + esc(secTitle) + '</div>';
  }

  html += renderSectionBlocks(blocks, paneKey);
  html += '</div>';

  const hasPrev = pane.sectionIdx > 0;
  const hasNext = pane.sectionIdx < sections.length - 1;
  html += '<div class="split-pane-footer">' +
    '<button type="button" class="split-ctrl-btn" ' + (hasPrev ? '' : 'disabled ') +
    'onclick="stepSplitSection(\'' + paneKey + '\', -1)">‹ Previous text</button>' +
    '<button type="button" class="split-ctrl-btn" ' + (hasNext ? '' : 'disabled ') +
    'onclick="stepSplitSection(\'' + paneKey + '\', 1)">Next text ›</button>' +
    '</div>';

  body.innerHTML = html;
  syncSplitScriptClasses();
  if (!opts.keepScroll) body.scrollTop = 0;
}

function captureSplitPlace(key) {
  const body = document.getElementById('splitPaneBody' + key);
  const top = body.getBoundingClientRect().top + 2;
  const block = Array.from(body.querySelectorAll('.block[data-bid]')).find(el => el.getBoundingClientRect().bottom > top);
  if (!block) return null;
  const range = textRangeAtLine(block, top);
  return {bid:block.dataset.bid, offset:sourceOffset(block, range),
    relativeTop:(range || block).getBoundingClientRect().top - top};
}

function restoreSplitPlace(key, place) {
  if (!place) return;
  const body = document.getElementById('splitPaneBody' + key);
  const block = document.getElementById('split-' + key + '-' + place.bid);
  if (!block) return;
  const target = sourceRange(block, place.offset) || block;
  body.scrollTop += target.getBoundingClientRect().top - body.getBoundingClientRect().top - 2 - place.relativeTop;
}

function renderSplitBlock(b, paneKey, skip) {
  const raw = renderBlock(b, skip);
  const prefixedId = 'split-' + paneKey + '-' + b.id;
  return raw
    .replace('id="' + b.id + '"', 'id="' + prefixedId + '"')
    .replace(/onclick="event.preventDefault\(\); jumpToSource\('([^']+)','([^']+)'\)"/g,
      'onclick="event.preventDefault(); jumpSplitPaneToBlock(\'' + paneKey + '\',\'$1\',\'$2\')"');
}

function setSplitPaneVolume(paneKey, tab) {
  paneNavigation[paneKey]++;
  if (!volumeById.has(tab)) return;
  const pane = paneKey === 'A' ? splitState.paneA : splitState.paneB;
  pane.tab = tab;
  pane.sectionIdx = 0;
  setActiveSplitPane(paneKey);
  saveSplitState();
  renderSplitPane(paneKey);
  refreshSplitHighlights();
}

function setSplitPaneSection(paneKey, idx) {
  const pane = paneKey === 'A' ? splitState.paneA : splitState.paneB;
  pane.sectionIdx = clampSectionIdx(pane.tab, Number(idx) || 0);
  setActiveSplitPane(paneKey);
  saveSplitState();
  renderSplitPane(paneKey);
  refreshSplitHighlights();
}

function stepSplitSection(paneKey, delta) {
  const pane = paneKey === 'A' ? splitState.paneA : splitState.paneB;
  setSplitPaneSection(paneKey, pane.sectionIdx + delta);
}

function findSectionForBlock(tab, bid) {
  const sections = (window.TABS_DATA && window.TABS_DATA[tab]) || [];
  for (let i = 0; i < sections.length; i++) {
    if (sections[i].blocks.some(b => b.id === bid)) return i;
  }
  return -1;
}

const paneNavigation = {A:0, B:0};
async function jumpSplitPaneToBlock(paneKey, tab, bid, query = '') {
  const request = ++paneNavigation[paneKey];
  try { await loadVolume(tab); }
  catch { showVolumeError(tab); return false; }
  if (!isSplitMode() || request !== paneNavigation[paneKey]) return false;
  const secIdx = findSectionForBlock(tab, bid);
  if (secIdx < 0) return false;
  const pane = paneKey === 'A' ? splitState.paneA : splitState.paneB;
  const changed = pane.tab !== tab || pane.sectionIdx !== secIdx;
  pane.tab = tab;
  pane.sectionIdx = secIdx;
  setActiveSplitPane(paneKey);
  saveSplitState();
  if (changed) renderSplitPane(paneKey);

  const q = query || (typeof searchQuery === 'string' ? searchQuery : '');
  requestAnimationFrame(() => {
    const targetBlock = document.getElementById('split-' + paneKey + '-' + bid);
    if (q) {
      refreshSplitHighlights(q);
      const pState = splitMatchState[paneKey];
      if (targetBlock && pState.ranges.length) {
        const matchIdx = pState.ranges.findIndex(r => targetBlock.contains(r.startContainer) ||
          r.startContainer.parentElement.closest('[data-figure-for]')?.dataset.figureFor === targetBlock.id);
        if (matchIdx >= 0) {
          pState.index = matchIdx;
          applySplitHighlightRanges();
          scrollRangeIntoPane(paneKey, pState.ranges[matchIdx]);
          return;
        }
      }
    }
    if (targetBlock) {
      targetBlock.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  });
  return false;
}

// ── ENHANCED CROSS-PANE SEARCH & HIGHLIGHTING ──────────

const TIB_LOOSE_PUNCT = /[་།༎༏༐༑༔\s]+/g;

function normalizeLooseTibetan(text) {
  return text.normalize('NFC')
    .replace(SEARCH_IGNORED, '')
    .replace(TIB_LOOSE_PUNCT, '')
    .toLocaleLowerCase();
}

function findAllRangesInRoot(root, query, loose = false) {
  const text = root.textContent || '';
  if (!text) return [];
  const foldedText = loose ? normalizeLooseTibetan(text) : normalizeSearch(text);
  const foldedQuery = loose ? normalizeLooseTibetan(query) : query;
  if (!foldedQuery) return [];

  const hits = [];
  let pos = 0;
  while ((pos = foldedText.indexOf(foldedQuery, pos)) !== -1) {
    hits.push([pos, pos + foldedQuery.length]);
    pos += Math.max(1, foldedQuery.length);
  }
  if (!hits.length) return [];

  const segments = Intl.Segmenter && text !== text.normalize('NFC')
    ? new Intl.Segmenter().segment(text)
    : text.matchAll(/./gsu);

  const rawRanges = [];
  let hitIdx = 0;
  let curStart = undefined;
  let foldedOffset = 0;
  let previousSpace = true;

  for (const part of segments) {
    if (hitIdx >= hits.length) break;
    const { index } = part;
    const segment = part.segment ?? part[0];
    const normalized = segment.normalize('NFC');
    const unchanged = normalized === segment;
    let sourceOffset = index;

    for (const char of normalized) {
      if (hitIdx >= hits.length) break;
      const charStart = sourceOffset;
      sourceOffset += char.length;
      if (!char.replace(SEARCH_IGNORED, '')) continue;

      if (loose) {
        if (TIB_LOOSE_PUNCT.test(char)) {
          TIB_LOOSE_PUNCT.lastIndex = 0;
          continue;
        }
        TIB_LOOSE_PUNCT.lastIndex = 0;
        foldedOffset += char.toLocaleLowerCase().length;
      } else {
        const space = /\s/.test(char);
        if (space && previousSpace) continue;
        previousSpace = space;
        foldedOffset += space ? 1 : char.toLocaleLowerCase().length;
      }

      const [hStart, hEnd] = hits[hitIdx];
      if (curStart === undefined && foldedOffset > hStart) {
        curStart = unchanged ? charStart : index;
      }
      if (curStart !== undefined && foldedOffset >= hEnd) {
        const curEnd = unchanged ? sourceOffset : index + segment.length;
        rawRanges.push([curStart, curEnd]);
        curStart = undefined;
        hitIdx++;
      }
    }
  }

  if (!rawRanges.length) return [];

  const domRanges = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  let offset = 0, node;
  while ((node = walker.nextNode())) {
    textNodes.push({ node, start: offset, end: offset + node.length });
    offset += node.length;
  }

  let nIdx = 0;
  for (const [rStart, rEnd] of rawRanges) {
    while (nIdx < textNodes.length && textNodes[nIdx].end <= rStart) nIdx++;
    if (nIdx >= textNodes.length) break;
    const startNode = textNodes[nIdx];
    let eIdx = nIdx;
    while (eIdx < textNodes.length && textNodes[eIdx].end < rEnd) eIdx++;
    if (eIdx >= textNodes.length) break;
    const endNode = textNodes[eIdx];
    try {
      const range = document.createRange();
      range.setStart(startNode.node, Math.max(0, rStart - startNode.start));
      range.setEnd(endNode.node, Math.min(endNode.node.length, rEnd - endNode.start));
      domRanges.push(range);
    } catch {}
  }
  return domRanges;
}

function collectPaneMatches(paneKey, query) {
  const body = document.getElementById('splitPaneBody' + paneKey);
  if (!body || !query) return [];
  const roots = body.querySelectorAll('.flow-paragraph, .flow-caption, .tib:not(.flow-paragraph .tib)');
  let ranges = [];
  roots.forEach(root => {
    const found = findAllRangesInRoot(root, query, false);
    if (found.length) ranges.push(...found);
  });
  if (!ranges.length && /[\u0F00-\u0FFF]/.test(query)) {
    roots.forEach(root => {
      const found = findAllRangesInRoot(root, query, true);
      if (found.length) ranges.push(...found);
    });
  }
  return ranges;
}

function applySplitHighlightRanges() {
  const allRanges = [...splitMatchState.A.ranges, ...splitMatchState.B.ranges];
  const activeRanges = [];
  if (splitMatchState.A.ranges.length) {
    const rA = splitMatchState.A.ranges[splitMatchState.A.index];
    if (rA) activeRanges.push(rA);
  }
  if (splitMatchState.B.ranges.length) {
    const rB = splitMatchState.B.ranges[splitMatchState.B.index];
    if (rB) activeRanges.push(rB);
  }

  if (CSS.highlights) {
    if (allRanges.length) CSS.highlights.set('search-match', new Highlight(...allRanges));
    else CSS.highlights.delete('search-match');
    if (activeRanges.length) CSS.highlights.set('search-match-active', new Highlight(...activeRanges));
    else CSS.highlights.delete('search-match-active');
  }

  for (const k of ['A', 'B']) {
    const nav = document.getElementById('splitMatchNav' + k);
    const countEl = document.getElementById('splitMatchCount' + k);
    const total = splitMatchState[k].ranges.length;
    if (nav) nav.hidden = !splitMatchState.query;
    if (countEl) {
      countEl.textContent = total ? (splitMatchState[k].index + 1) + ' / ' + total : '0';
    }
  }

  const summary = document.getElementById('splitSearchSummary');
  if (summary) {
    if (!splitMatchState.query) {
      summary.innerHTML = '';
    } else {
      const cA = splitMatchState.A.ranges.length;
      const cB = splitMatchState.B.ranges.length;
      const both = cA > 0 && cB > 0;
      summary.innerHTML = 'Matches · Pane 1: <strong>' + cA + '</strong> · Pane 2: <strong>' + cB + '</strong>' +
        (both ? ' · Highlighted in both' : '');
    }
  }
}

function refreshSplitHighlights(explicitQuery) {
  if (!isSplitMode()) return;
  const q = explicitQuery !== undefined ? explicitQuery : (typeof searchQuery === 'string' ? searchQuery : '');
  splitMatchState.query = q;
  if (!q) {
    splitMatchState.A = { ranges: [], index: 0 };
    splitMatchState.B = { ranges: [], index: 0 };
    applySplitHighlightRanges();
    return;
  }
  splitMatchState.A = { ranges: collectPaneMatches('A', q), index: 0 };
  splitMatchState.B = { ranges: collectPaneMatches('B', q), index: 0 };
  applySplitHighlightRanges();
}

function scrollRangeIntoPane(paneKey, range) {
  const body = document.getElementById('splitPaneBody' + paneKey);
  if (!body || !range) return;
  const rect = range.getBoundingClientRect();
  const bodyRect = body.getBoundingClientRect();
  if (!rect.width && !rect.height) return;
  const targetTop = body.scrollTop + (rect.top - bodyRect.top) - bodyRect.height * 0.38;
  body.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
}

function stepSplitMatch(paneKey, delta) {
  const p = splitMatchState[paneKey];
  if (!p || !p.ranges.length) return;
  p.index = (p.index + delta + p.ranges.length) % p.ranges.length;
  setActiveSplitPane(paneKey);
  applySplitHighlightRanges();
  scrollRangeIntoPane(paneKey, p.ranges[p.index]);
}

// ── SELECTION-TO-OTHER-PANE PASSAGE MATCHER ────────────

function updateSelectionMatchButton() {
  const btn = document.getElementById('btnFindSelection');
  if (!btn) return;
  if (!isSplitMode()) {
    btn.hidden = true;
    pendingSelectionMatch = null;
    return;
  }
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) {
    btn.hidden = true;
    pendingSelectionMatch = null;
    return;
  }
  const text = compactSearch(sel.toString());
  if (text.length < 2 || text.length > 160) {
    btn.hidden = true;
    pendingSelectionMatch = null;
    return;
  }
  const bodyA = document.getElementById('splitPaneBodyA');
  const bodyB = document.getElementById('splitPaneBodyB');
  let sourcePane = null;
  if (bodyA && bodyA.contains(sel.anchorNode)) sourcePane = 'A';
  else if (bodyB && bodyB.contains(sel.anchorNode)) sourcePane = 'B';

  if (!sourcePane) {
    btn.hidden = true;
    pendingSelectionMatch = null;
    return;
  }
  const targetPane = sourcePane === 'A' ? 'B' : 'A';
  pendingSelectionMatch = { text, sourcePane, targetPane };
  btn.textContent = 'Find in Pane ' + (targetPane === 'A' ? '1' : '2');
  btn.hidden = false;
}

function matchSelectedPassageInOtherPane() {
  if (!pendingSelectionMatch) return;
  const { text, targetPane } = pendingSelectionMatch;
  const input = document.getElementById('readerSearch');
  if (input) {
    input.value = text;
    document.getElementById('searchClear').hidden = false;
  }
  searchQuery = normalizeSearch(text);
  refreshSplitHighlights(searchQuery);

  const targetMatches = splitMatchState[targetPane].ranges;
  if (targetMatches.length) {
    scrollRangeIntoPane(targetPane, targetMatches[0]);
    closeSearch();
  } else {
    setActiveSplitPane(targetPane);
    if (typeof runSearch === 'function') runSearch();
  }
}

// ── OPEN / CLOSE / TOGGLE SPLIT SCREEN ─────────────────

function syncSplitChrome() {
  const active = isSplitMode();
  document.documentElement.classList.toggle('split-mode', active);
  const ws = document.getElementById('splitWorkspace');
  if (ws) ws.hidden = !active;

  syncSplitDisabledToolbar();
  syncSettingsUI();

  const search = document.getElementById('readerSearch');
  if (search) {
    if (active) {
      search.placeholder = 'Search & highlight across both panes';
      search.setAttribute('aria-label', search.placeholder);
    } else if (typeof syncCollectionChrome === 'function') {
      syncCollectionChrome();
    }
  }
}

function openSplitMode() {
  if (splitState.active) return;
  if (typeof stopAutoScroll === 'function') stopAutoScroll();
  if (typeof stopTiltScroll === 'function') stopTiltScroll();
  if (typeof closeIndex === 'function') closeIndex();
  if (typeof closeHelp === 'function') closeHelp(false);

  if (state.readingMode === 'pages') {
    splitPrevReadingMode = 'pages';
    state.readingMode = 'scroll';
    if (typeof syncReadingMode === 'function') syncReadingMode();
  } else {
    splitPrevReadingMode = null;
  }

  splitState.paneA = { tab: state.activeTab, sectionIdx: currentSingleSectionIdx() };
  if (splitState.paneB.tab === splitState.paneA.tab && splitState.paneB.sectionIdx === splitState.paneA.sectionIdx) {
    const next = (VOLUMES.findIndex(volume => volume.id === state.activeTab) + 1) % VOLUMES.length;
    splitState.paneB = {tab:VOLUMES[next].id, sectionIdx:0};
  }

  splitState.active = true;
  saveSplitState();
  measureStackHeight();
  measureSplitBottomHeight();
  syncSplitChrome();
  updateSplitOrientationUI();
  setActiveSplitPane(splitState.activePane);
  renderSplitPane('A');
  renderSplitPane('B');
  requestAnimationFrame(() => applySplitFontSize());
  if (typeof searchQuery === 'string' && searchQuery) {
    refreshSplitHighlights(searchQuery);
  }
}

function closeSplitMode() {
  if (!splitState.active) return;
  splitState.active = false;
  saveSplitState();
  CSS.highlights?.delete('search-match-active');
  if (!searchQuery) CSS.highlights?.delete('search-match');
  syncSplitChrome();
  if (splitPrevReadingMode === 'pages') {
    state.readingMode = 'pages';
    splitPrevReadingMode = null;
    if (typeof syncReadingMode === 'function') syncReadingMode();
    if (typeof layoutReadingPage === 'function') layoutReadingPage();
  }
}

function toggleSplitMode() {
  if (isSplitMode()) closeSplitMode();
  else openSplitMode();
}

// ── DRAGGABLE DIVIDER SETUP ────────────────────────────

function initSplitDivider() {
  const divider = document.getElementById('splitDivider');
  const panes = document.getElementById('splitPanes');
  if (!divider || !panes) return;

  let dragging = false;

  const updateFromPointer = (e) => {
    const rect = panes.getBoundingClientRect();
    const orient = effectiveSplitOrientation();
    const pct = orient === 'vertical'
      ? ((e.clientX - rect.left) / rect.width) * 100
      : ((e.clientY - rect.top) / rect.height) * 100;
    splitState.ratio = Math.max(20, Math.min(80, pct));
    panes.style.setProperty('--split-ratio', splitState.ratio + '%');
    divider.setAttribute('aria-valuenow', String(Math.round(splitState.ratio)));
  };

  divider.addEventListener('pointerdown', (e) => {
    if (splitState.dividerMode === 'fixed') return;
    dragging = true;
    divider.classList.add('is-dragging');
    divider.setPointerCapture(e.pointerId);
    updateFromPointer(e);
  });

  divider.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    updateFromPointer(e);
  });

  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    divider.classList.remove('is-dragging');
    try { divider.releasePointerCapture(e.pointerId); } catch {}
    saveSplitState();
    applySplitFontSize();
  };

  divider.addEventListener('pointerup', endDrag);
  divider.addEventListener('pointercancel', endDrag);

  divider.addEventListener('dblclick', () => {
    if (splitState.dividerMode === 'fixed') return;
    splitState.ratio = 50;
    saveSplitState();
    updateSplitOrientationUI();
    applySplitFontSize();
  });

  divider.addEventListener('keydown', (e) => {
    if (splitState.dividerMode === 'fixed') return;
    const step = e.shiftKey ? 10 : 4;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      splitState.ratio = Math.max(20, splitState.ratio - step);
      saveSplitState();
      updateSplitOrientationUI();
      applySplitFontSize();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      splitState.ratio = Math.min(80, splitState.ratio + step);
      saveSplitState();
      updateSplitOrientationUI();
      applySplitFontSize();
    }
  });
}

// ── EVENT WIRING ───────────────────────────────────────

document.addEventListener('selectionchange', updateSelectionMatchButton);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && settingsOpen) {
    e.preventDefault();
    closeSettings(true);
  }
});
window.addEventListener('resize', () => {
  if (!isSplitMode()) return;
  measureStackHeight();
  measureSplitBottomHeight();
  updateSplitOrientationUI();
  applySplitFontSize();
});
window.addEventListener('orientationchange', () => {
  if (!isSplitMode()) return;
  measureStackHeight();
  measureSplitBottomHeight();
  updateSplitOrientationUI();
  applySplitFontSize();
});

document.addEventListener('DOMContentLoaded', () => {
  initSplitDivider();
  splitState.active = false;
  syncSplitChrome();
});
