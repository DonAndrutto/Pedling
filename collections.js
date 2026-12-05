// Collection routing and durable positions use source character offsets,
// so saved places survive font-size changes, rotation and page-mode reflow.
const VOLUMES = window.PEDLING_VOLUMES;
const volumeById = new Map(VOLUMES.map(volume => [volume.id, volume]));
const TABS_DATA = window.TABS_DATA = Object.create(null);
const pendingVolumes = new Map();

async function loadVolume(id) {
  if (TABS_DATA[id]) return TABS_DATA[id];
  if (!pendingVolumes.has(id)) {
    const volume = volumeById.get(id);
    const task = fetch(volume.file).then(async response => {
      if (!response.ok) throw new Error('Volume ' + id + ': HTTP ' + response.status);
      const sections = await response.json();
      for (const section of sections) for (const block of section.blocks) {
        block.tibetan = block.runs.map(run => run.text || '').join('');
      }
      TABS_DATA[id] = sections;
      const keep = new Set([id, state.activeTab, ...(window.currentSplitTabs?.() || [])]);
      for (const loaded of Object.keys(TABS_DATA)) {
        if (!keep.has(loaded)) delete TABS_DATA[loaded];
      }
      return sections;
    }).finally(() => pendingVolumes.delete(id));
    pendingVolumes.set(id, task);
  }
  return pendingVolumes.get(id);
}

function tabLabel(tab) {
  const volume = volumeById.get(tab);
  return volume.id.slice(1) + ' ' + volume.tibetan;
}

function volumeTitle(volume) {
  return tabLabel(volume.id) + ' - ' + volume.subject;
}
function showVolumeError(tab, startup = false) {
  const bar = document.getElementById('volumeError');
  bar.hidden = false;
  bar.querySelector('span').textContent = 'Could not open ' + tabLabel(tab) + '. ';
  bar.querySelector('button').onclick = () => {
    if (startup) return location.reload();
    const target = linkedText();
    if (target?.tab === tab) return openLinkedText(target);
    return switchTab(tab, {restore:true});
  };
}
function clearVolumeError() { document.getElementById('volumeError').hidden = true; }

let readerReady = false;
let restoringPosition = false;
let positionTimer = 0;

function positionSnapshot() {
  if (!readerReady || restoringPosition || parkFrame || !trackedBlockNodes.length) return null;
  const anchor = captureReadingAnchor();
  if (!anchor?.block.dataset.bid) return null;
  return {tab:state.activeTab, bid:anchor.block.dataset.bid, offset:sourceOffset(anchor.block, anchor.range),
    relativeTop:anchor.top - readerLine(),
    start:state.readingMode === 'scroll' && scrollY < 1};
}

// Bookmarks always count from the first source character, including an
// opening ornament that may be suppressed in continuous text.
function sourceOffset(block, range) {
  const span = range?.startContainer.parentElement?.closest('[data-source-start]');
  if (!span) return Number(block.dataset.sourceSkip || 0);
  const prefix = document.createRange();
  prefix.selectNodeContents(span);
  prefix.setEnd(range.startContainer, range.startOffset);
  return Number(span.dataset.sourceStart) + prefix.toString().length;
}

function sourceRange(block, offset) {
  offset = Math.max(0, Number(offset) || 0);
  const roots = [block];
  const figure = block.closest('.section-block')?.querySelector('[data-figure-for="' + block.id + '"]');
  if (figure && !block.contains(figure)) roots.push(figure);
  let firstVisible = null;
  for (const root of roots) {
    for (const span of root.querySelectorAll('[data-source-start]')) {
      const start = Number(span.dataset.sourceStart);
      const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
      let pos = start, node;
      while ((node = walker.nextNode())) {
        if (!firstVisible) firstVisible = node;
        if (offset >= pos && offset < pos + node.length) return characterRange(node, offset - pos);
        pos += node.length;
      }
    }
  }
  return firstVisible ? characterRange(firstVisible, 0) : null;
}

function rememberPosition() {
  clearTimeout(positionTimer);
  const position = positionSnapshot();
  if (!position) return;
  state.positions[state.activeTab] = position;
  saveState();
}

function schedulePositionSave() {
  if (!readerReady || restoringPosition) return;
  clearTimeout(positionTimer);
  positionTimer = setTimeout(rememberPosition, 300);
}

function restoreCollectionPosition() {
  const position = state.positions[state.activeTab];
  const block = position && document.getElementById(position.bid);
  if (!block || position.tab !== state.activeTab) {
    window.scrollTo({top:0, behavior:'instant'});
    restoringPosition = false;
    return;
  }
  if (position.start && state.readingMode === 'scroll') {
    window.scrollTo({top:0, behavior:'instant'});
    restoringPosition = false;
    return;
  }
  restoringPosition = true;
  const range = sourceRange(block, position.offset);
  const relativeTop = Number.isFinite(position.relativeTop) ? position.relativeTop : 0;
  holdReadingPosition({block, range, top:readerLine() + relativeTop}, () => {
    restoringPosition = false;
    schedulePositionSave();
  });
}

function setupVolumePickers() {
  const menu = document.getElementById('collectionMenu');
  for (const volume of VOLUMES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.volume = volume.id;
    button.lang = 'bo';
    button.textContent = volumeTitle(volume);
    button.onclick = () => switchTab(volume.id, {restore:true});
    menu.append(button);
    for (const id of ['welcomeVolume','splitVolumeA','splitVolumeB']) {
      const option = new Option(button.textContent, volume.id);
      option.lang = 'bo';
      document.getElementById(id).add(option);
    }
  }
  document.getElementById('welcomeVolume').value = state.activeTab;
}

function syncCollectionChrome() {
  const volume = volumeById.get(state.activeTab);
  const button = document.getElementById('currentVolumeBtn');
  button.dataset.tab = volume.id;
  button.classList.add('active');
  const title = volumeTitle(volume);
  document.getElementById('catalogueLink').href = 'catalogue.html#' + volume.id;
  document.getElementById('volumeLabel').textContent = title;
  button.title = title;
  document.getElementById('collectionBtn').setAttribute('aria-label','Choose a volume · ' + title);
  document.querySelectorAll('#collectionMenu button').forEach(item =>
    item.setAttribute('aria-pressed', String(item.dataset.volume === volume.id)));
  const input = document.getElementById('readerSearch');
  input.placeholder = 'Search all volumes';
  input.setAttribute('aria-label', input.placeholder);
}

function syncTextLayoutControls() {
  const folios = state.textLayout === 'folios';
  document.getElementById('textLayout').value = state.textLayout;
  document.getElementById('folioOptions').hidden = !folios;
  document.documentElement.classList.toggle('with-source-folios', folios && state.showSourceFolios);
}

async function setTextLayout(layout) {
  if (!['folios','continuous'].includes(layout) || layout === state.textLayout) return;
  const split = isSplitMode();
  const positions = split ? ['A','B'].map(captureSplitPlace) : [];
  if (!split) rememberPosition();
  state.textLayout = layout;
  syncTextLayoutControls();
  saveState();
  if (!readerReady) return;
  renderContent({animate:false});
  if (split) {
    await Promise.all(['A','B'].map(async (key, index) => {
      await renderSplitPane(key);
      restoreSplitPlace(key, positions[index]);
    }));
    if (searchQuery) refreshSplitHighlights(searchQuery);
  } else restoreCollectionPosition();
  if (!document.getElementById('searchPanel').hidden) runSearch();
}

function setSourceFolios(show) {
  const anchor = readerReady ? captureReadingAnchor() : null;
  state.showSourceFolios = !!show;
  document.getElementById('sourceFolios').checked = !!show;
  document.documentElement.classList.toggle('with-source-folios', state.textLayout === 'folios' && !!show);
  saveState();
  invalidateGeometry();
  if (anchor) holdReadingPosition(anchor);
}

function closeCollectionMenu(restoreFocus = false) {
  document.getElementById('collectionMenu').hidden = true;
  document.getElementById('collectionBtn').setAttribute('aria-expanded', 'false');
  document.getElementById('currentVolumeBtn').setAttribute('aria-expanded', 'false');
  if (restoreFocus) document.getElementById('collectionBtn').focus({preventScroll:true});
}

function toggleCollectionMenu() {
  const menu = document.getElementById('collectionMenu');
  const opening = menu.hidden;
  closeSearch();
  closeIndex();
  closeHelp(false);
  menu.hidden = !opening;
  document.getElementById('collectionBtn').setAttribute('aria-expanded', String(opening));
  document.getElementById('currentVolumeBtn').setAttribute('aria-expanded',String(opening));
  if (opening) menu.querySelector('[data-volume="' + state.activeTab + '"]').focus();
}

async function chooseWelcomeVolume() {
  const ok = await switchTab(document.getElementById('welcomeVolume').value, {restore:true});
  if (ok) closeWelcome();
}

window.addEventListener('scroll', schedulePositionSave, {passive:true});
window.addEventListener('pagehide', rememberPosition);
document.addEventListener('visibilitychange', () => { if (document.hidden) rememberPosition(); });
document.addEventListener('pointerdown', event => {
  restoringPosition = false;
  if (!event.target.closest('.header-title-group, #currentVolumeBtn')) closeCollectionMenu();
});
document.addEventListener('keydown', event => {
  restoringPosition = false;
  const menu = document.getElementById('collectionMenu');
  if (menu.hidden) return;
  if (event.key === 'Escape') { event.preventDefault(); closeCollectionMenu(true); }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const buttons = [...menu.querySelectorAll('button')];
    const current = buttons.indexOf(document.activeElement);
    buttons[(current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus();
  }
});
window.addEventListener('wheel', () => { restoringPosition = false; }, {passive:true});
window.addEventListener('touchstart', () => { restoringPosition = false; }, {passive:true});

function startOfflineSupport() {
  const status = document.getElementById('offlineStatus');
  const retry = document.getElementById('offlineRetry');
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') {
    status.textContent = 'Offline download unavailable in this browser';
    return;
  }
  function failed() {
    status.textContent = 'Offline download incomplete';
    retry.hidden = false;
  }
  let updateWaiting = false;
  function checkController() {
    const controller = navigator.serviceWorker.controller;
    if (!controller || updateWaiting) return;
    const channel = new MessageChannel();
    channel.port1.onmessage = ({data}) => {
      channel.port1.close();
      if (updateWaiting || controller !== navigator.serviceWorker.controller) return;
      if (data.complete) {
        status.textContent = 'All 32 volumes are available offline';
        retry.hidden = true;
      } else failed();
    };
    controller.postMessage({type:'check-offline'}, [channel.port2]);
  }
  function watch(worker) {
    if (!worker) return;
    function update() {
      if (worker.state === 'redundant') failed();
      if (worker.state === 'installed' && navigator.serviceWorker.controller) {
        updateWaiting = true;
        status.textContent = 'Update ready · close all reader tabs and reopen';
        retry.hidden = true;
      }
    }
    worker.addEventListener('statechange', update);
    update();
  }
  async function register() {
    retry.hidden = true;
    status.textContent = 'Downloading all volumes for offline reading…';
    try {
      const registration = await navigator.serviceWorker.register('sw.js');
      watch(registration.installing || registration.waiting);
      registration.addEventListener('updatefound', () => watch(registration.installing));
      checkController();
    } catch { failed(); }
  }
  retry.onclick = register;
  navigator.serviceWorker.addEventListener('controllerchange', checkController);
  navigator.serviceWorker.addEventListener('message', ({data}) => {
    if (data?.type === 'offline-progress' && !updateWaiting) {
      status.textContent = 'Downloading for offline reading · ' + data.completed + ' / ' + data.total;
    }
  });
  register();
}
