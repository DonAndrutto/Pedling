// FILES and GROUPS are generated alongside this runtime in sw.js.
const scope = self.registration.scope;
const prefix = 'pedling-reader:' + scope + ':';
const store = prefix + 'downloads';
const urls = FILES.map(([file]) => new URL(file, scope).href);
const revisions = FILES.map(([, ,hash], i) => urls[i] + '?offline-rev=' + hash);
const byUrl = new Map(urls.map((url, i) => [url, i]));
const volumes = Object.keys(GROUPS).filter(key => key !== 'shared');
const packs = new Map(volumes.map(id => [id, [...new Set([...GROUPS.shared, ...GROUPS[id]])]]));
packs.set('all', FILES.map((_, i) => i));
let job = null;

async function digest(response) {
  const bytes = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
  return Array.from(new Uint8Array(bytes, 0, 12), n => n.toString(16).padStart(2, '0')).join('');
}

// The previous app saved files under bare URLs, in one cache per edition.
// Reuse the existing bytes and retain older revisions as an offline fallback.
// Moving one file at a time also lets an interrupted migration resume.
async function migrate() {
  const old = (await caches.keys()).filter(name => name.startsWith(prefix) && name !== store);
  if (!old.length) return;
  const cache = await caches.open(store);
  for (const name of old) {
    const prior = await caches.open(name);
    for (const request of await prior.keys()) {
      const response = await prior.match(request);
      if (response && request.url.startsWith(scope)) {
        const key = request.url + '?offline-rev=' + await digest(response.clone());
        if (!await cache.match(key)) await cache.put(key, response);
      }
      await prior.delete(request);
    }
    await caches.delete(name);
  }
}

self.addEventListener('activate', event => {
  // An existing download remains readable if the device has too little space
  // to move its largest file. Another edition can finish migrating it.
  event.waitUntil(migrate().catch(() => {}).then(() => self.clients.claim()));
});

async function notify(data) {
  const pages = await self.clients.matchAll({type:'window'});
  for (const page of pages) page.postMessage(data);
}

async function inventory() {
  const cache = await caches.open(store);
  const present = new Set((await cache.keys()).map(request => request.url));
  const available = new Set([...present].map(url => url.split('?')[0]));
  const choices = {};
  let savedCount = 0, olderCount = 0;
  for (const [id, files] of packs) {
    let bytes = 0, remaining = 0;
    for (const i of files) {
      bytes += FILES[i][1];
      if (!present.has(revisions[i])) remaining += FILES[i][1];
    }
    const older = remaining > 0 && files.every(i => available.has(urls[i]));
    choices[id] = {bytes, remaining, older};
    if (id !== 'all' && remaining === 0) savedCount++;
    if (id !== 'all' && older) olderCount++;
  }
  return {type:'offline-inventory', choices, savedCount, olderCount, progress:job && job.progress};
}

async function download(task) {
  const cache = await caches.open(store);
  const stored = await cache.keys();
  const present = new Set(stored.map(request => request.url));
  const files = packs.get(task.id);
  const missing = files.filter(i => !present.has(revisions[i]));
  const progress = task.progress;
  progress.total = missing.reduce((n, i) => n + FILES[i][1], 0);
  await notify({type:'offline-progress', progress});
  let sent = Date.now();
  for (let pos = 0; pos < missing.length; pos += 4) {
    const batch = await Promise.allSettled(missing.slice(pos, pos+4).map(async i => {
      const response = await fetch(new Request(urls[i], {cache:'reload'}));
      if (!response.ok || await digest(response.clone()) !== FILES[i][2]) throw new Error('File unavailable');
      await cache.put(revisions[i], response);
      progress.done += FILES[i][1];
    }));
    if (batch.some(result => result.status === 'rejected')) throw new Error('Download incomplete');
    if (Date.now() - sent >= 250) {
      await notify({type:'offline-progress', progress});
      sent = Date.now();
    }
  }
  // Only retire previous revisions after the chosen download is complete.
  const updated = new Set(files.map(i => urls[i]));
  for (const request of stored) {
    const url = new URL(request.url);
    url.search = '';
    const index = byUrl.get(url.href);
    if ((updated.has(url.href) || task.id === 'all') && request.url !== revisions[index]) await cache.delete(request);
  }
}

self.addEventListener('message', event => {
  const type = event.data?.type;
  if (type === 'offline-status') {
    event.waitUntil(inventory().then(data => event.source.postMessage(data)));
  }
  if (type !== 'offline-save' || !packs.has(event.data.id)) return;
  if (job) {
    event.source.postMessage({type:'offline-progress',progress:job.progress});
    return;
  }
  const task = {id:event.data.id, progress:{id:event.data.id, done:0,total:0}};
  job = task;
  event.waitUntil((async () => {
    let failed = false;
    try { await download(task); } catch { failed = true; }
    finally { job = null; }
    const status = await inventory();
    if (failed) status.failed = task.id;
    await notify(status);
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.hash = '';
  if (!url.href.startsWith(scope) || url.search) return;
  const canonical = url.href === scope ? new URL('index.html', scope).href : url.href;
  const index = byUrl.get(canonical);
  // A saved older volume or shell can reference a file retired in this edition.
  if (index === undefined && !/^(assets\/|content\/|[^/]+\.(js|css)$)/.test(canonical.slice(scope.length))) return;
  event.respondWith((async () => {
    const cache = await caches.open(store);
    const saved = index !== undefined && await cache.match(revisions[index]);
    if (saved) return saved;
    try {
      const online = await fetch(event.request);
      if (online.ok) return online;
      return await caches.match(canonical, {ignoreSearch:true}) || online;
    } catch (error) {
      const prior = await caches.match(canonical, {ignoreSearch:true});
      if (prior) return prior;
      throw error;
    }
  })());
});
