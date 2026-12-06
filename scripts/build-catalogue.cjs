const fs = require('node:fs');
const path = require('node:path');

function escapeHtml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function english(value, id) {
  if (typeof value !== 'string' || !/[a-z]/i.test(value) || value.trim() !== value) {
    throw new Error('Missing or invalid English catalogue translation for ' + id);
  }
  return escapeHtml(value);
}

function buildCatalogue(root, volumes) {
  let total = 0;
  const groups = volumes.map(volume => {
    const {id, tibetan, subject, index} = volume;
    const source = JSON.parse(fs.readFileSync(path.join(root, 'content/catalogue/en-' + id + '.json'), 'utf8'));
    if (source.volume !== id || Object.keys(source.titles).length !== index.length) {
      throw new Error('English catalogue and Tibetan index disagree for ' + id);
    }
    for (const bid of Object.keys(source.editionNotes || {})) {
      if (!Object.hasOwn(source.titles, bid)) throw new Error('Unmatched translation record for ' + bid);
    }
    const sections = JSON.parse(fs.readFileSync(path.join(root, volume.file), 'utf8'));
    const titles = index.map(({title, bid, sectionIdx}) => {
      if (sections[sectionIdx]?.blocks[0].id !== bid || sections[sectionIdx].title !== title) {
        throw new Error('Catalogue title does not match its source opening at ' + bid);
      }
      const note = source.editionNotes?.[bid];
      const titleEn = english(source.titles[bid], bid);
      const label = note
        ? `<span class="english"><span lang="en">${titleEn}</span><small class="edition-note">${english(note, bid)}</small></span>`
        : `<span class="english" lang="en">${titleEn}</span>`;
      return `      <li><a class="text-link parallel" href="./#${bid}"><span lang="bo">${escapeHtml(title)}</span>${label}</a></li>`;
    });
    total += index.length;
    return `  <details id="${id}" class="volume">
    <summary>
      <span class="volume-id"><span>${id.slice(1)}</span> <span lang="bo">${escapeHtml(tibetan)}</span></span>
      <span class="parallel subject"><span lang="bo">${escapeHtml(subject)}</span><span class="english" lang="en">${english(source.subject, id)}</span></span>
    </summary>
    <ol class="titles">
${titles.join('\n')}
    </ol>
  </details>`;
  });

  const options = volumes.map(({id, tibetan}) =>
    `<option value="${id}">${id.slice(1)} ${escapeHtml(tibetan)}</option>`);
  const template = fs.readFileSync(path.join(__dirname, 'catalogue-template.html'), 'utf8');
  const html = template.replace('<!-- edition-count -->', volumes.length + ' volumes · ' + total.toLocaleString('en-US') + ' indexed texts')
    .replace('<!-- volume-options -->', () => options.join('\n'))
    .replace('<!-- volume-entries -->', () => groups.join('\n'));
  fs.writeFileSync(path.join(root, 'catalogue.html'), html);
}

module.exports = {buildCatalogue};
