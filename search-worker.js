// Search the same work/paragraph boundaries and variant spelling seen by the reader.
importScripts('search-text.js', 'text-flow.js');
const byVolume = new Map();
let currentJob = 0, currentLayout = '';

function groupRecord(parts, section, tab) {
  let text = '';
  const positions = [];
  for (const {block, separator, text:portion} of parts) {
    const words = compactSearch(portion);
    if (!words) continue;
    if (text) text += separator;
    positions.push({bid:block.id, start:text.length});
    text += words;
  }
  return {text, folded:text.toLocaleLowerCase(), positions, title:section.title, tab, heading:!!parts[0].block.heading};
}

async function indexVolume({id, file}, layout) {
  if (byVolume.has(id)) return byVolume.get(id);
  const task = (async () => {
    const response = await fetch(file);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const groups = [];
    for (const section of await response.json()) {
      for (const parts of readingParagraphs(section.blocks, layout)) {
        const group = groupRecord(parts, section, id);
        if (group.positions.length) groups.push(group);
        if (layout === 'continuous') for (const {block} of parts) {
          const caption = block.runs.filter(captionRun).map(run => run.text).join('');
          if (caption) groups.push(groupRecord([{block, text:caption, separator:''}], section, id));
        }
      }
    }
    return groups;
  })();
  byVolume.set(id, task);
  try { return await task; }
  catch (error) {
    if (byVolume.get(id) === task) byVolume.delete(id);
    throw error;
  }
}

self.onmessage = async ({data}) => {
  const {job, query, limit, volumes, layout} = data;
  currentJob = job;
  if (layout !== currentLayout) { byVolume.clear(); currentLayout = layout; }
  let total = 0, searched = 0;
  const headings = [], passages = [];
  try {
    for (let i = 0; i < volumes.length; i++) {
      let groups;
      try { groups = await indexVolume(volumes[i], layout); }
      catch {
        if (currentJob !== job) return;
        self.postMessage({job, progress:i + 1});
        continue;
      }
      if (currentJob !== job) return;
      searched++;
      for (const group of groups) {
        const {positions, folded, text, tab, title} = group;
        let index = 0, at = folded.indexOf(query);
        while (at !== -1) {
          while (index + 1 < positions.length && positions[index + 1].start <= at) index++;
          total++;
          const list = group.heading ? headings : passages;
          if (list.length < limit) {
            const before = Math.max(0, at - 48);
            const end = at + query.length + 78;
            list.push({bid:positions[index].bid, tab, title,
              text:(before ? '…' : '') + text.slice(before, end) + (end < text.length ? '…' : '')});
          }
          // Return each source passage once, including a match that extends
          // from the end of that folio into the next.
          if (++index >= positions.length) break;
          at = folded.indexOf(query, positions[index].start);
        }
      }
      self.postMessage({job, progress:i + 1});
    }
    self.postMessage({job, total, searched, records:headings.concat(passages).slice(0, limit)});
  } catch {
    if (currentJob === job) self.postMessage({job, error:true});
  }
};
