// Load and search the collection off the UI thread. Keep only passage text and
// jump targets, so changing a query never lays out additional reader volumes.
importScripts('search-text.js');
const byVolume = new Map();
let currentJob = 0;

async function indexVolume({id, file}) {
  if (byVolume.has(id)) return byVolume.get(id);
  const task = (async () => {
    const response = await fetch(file);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const records = [];
    for (const section of await response.json()) {
      for (const block of section.blocks) {
        const text = compactSearch(block.runs.map(run => run.text || '').join(''));
        if (text) records.push({bid:block.id, tab:id, title:section.title, text,
          folded:text.toLocaleLowerCase(), heading:!!block.heading});
      }
    }
    return records;
  })().catch(error => { byVolume.delete(id); throw error; });
  byVolume.set(id, task);
  return task;
}

self.onmessage = async ({data}) => {
  const {job, query, limit, volumes} = data;
  currentJob = job;
  let total = 0;
  const headings = [], passages = [];
  try {
    for (let i = 0; i < volumes.length; i++) {
      const entries = await indexVolume(volumes[i]);
      if (currentJob !== job) return;
      for (const record of entries) {
        if (!record.folded.includes(query)) continue;
        total++;
        const group = record.heading ? headings : passages;
        if (group.length < limit) {
          const {tab, bid, title, text} = record;
          group.push({tab, bid, title, text});
        }
      }
      self.postMessage({job, progress:i + 1});
    }
    self.postMessage({job, total, records:headings.concat(passages).slice(0, limit)});
  } catch {
    if (currentJob === job) self.postMessage({job, error:true});
  }
};
