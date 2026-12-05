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

function tabLabel(tab) { return volumeById.get(tab).label; }
function showVolumeError(tab, startup = false) {
  const bar = document.getElementById('volumeError');
  bar.hidden = false;
  bar.querySelector('span').textContent = 'Could not open ' + tabLabel(tab) + '. ';
  bar.querySelector('button').onclick = () => startup ? location.reload() : switchTab(tab, {restore:true});
}
function clearVolumeError() { document.getElementById('volumeError').hidden = true; }

let readerReady = false;
let restoringPosition = false;
let positionTimer = 0;

function positionSnapshot() {
  if (!readerReady || restoringPosition || parkFrame || !trackedBlockNodes.length) return null;
  const anchor = captureReadingAnchor();
  if (!anchor?.block.dataset.bid) return null;
  const root = anchor.block.querySelector('.tib');
  let offset = 0;
  if (root && anchor.range && root.contains(anchor.range.startContainer)) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node === anchor.range.startContainer) { offset += anchor.range.startOffset; break; }
      offset += node.length;
    }
  }
  return {tab:state.activeTab, bid:anchor.block.dataset.bid, offset,
    relativeTop:anchor.top - readerLine(),
    start:state.readingMode === 'scroll' && scrollY < 1};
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
  const root = block.querySelector('.tib');
  let range = null;
  if (root) {
    let offset = Math.max(0, Number(position.offset) || 0), node;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while ((node = walker.nextNode())) {
      if (offset < node.length) { range = characterRange(node, offset); break; }
      offset -= node.length;
    }
  }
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
    button.textContent = volume.label + '  ' + volume.tibetan;
    button.onclick = () => switchTab(volume.id, {restore:true});
    menu.append(button);
    for (const id of ['welcomeVolume','splitVolumeA','splitVolumeB']) {
      document.getElementById(id).add(new Option(button.textContent, volume.id));
    }
  }
  document.getElementById('welcomeVolume').value = state.activeTab;
}

function syncCollectionChrome() {
  const volume = volumeById.get(state.activeTab);
  const button = document.getElementById('currentVolumeBtn');
  button.dataset.tab = volume.id;
  button.classList.add('active');
  document.getElementById('volumeTibetan').textContent = volume.tibetan;
  document.getElementById('volumeLabel').textContent = volume.label;
  document.getElementById('collectionBtn').setAttribute('aria-label','Choose a volume · ' + volume.label);
  document.querySelectorAll('#collectionMenu button').forEach(item =>
    item.setAttribute('aria-pressed', String(item.dataset.volume === volume.id)));
  const input = document.getElementById('readerSearch');
  input.placeholder = 'Search all volumes';
  input.setAttribute('aria-label', input.placeholder);
}

function setSourceFolios(show) {
  const anchor = readerReady ? captureReadingAnchor() : null;
  state.showSourceFolios = !!show;
  document.getElementById('sourceFolios').checked = !!show;
  document.documentElement.classList.toggle('with-source-folios', !!show);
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
