const SEARCH_IGNORED = /[\u200B-\u200D\uFEFF]/g;

function compactSearch(text) {
  return text.normalize('NFC').replace(SEARCH_IGNORED, '').replace(/\s+/g, ' ').trim();
}

function normalizeSearch(text) {
  return compactSearch(text).toLocaleLowerCase();
}

