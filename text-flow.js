// Shared by the reader and its search worker. Physical offsets always refer to
// a source folio; continuous text is a presentation of the same source runs.
const FOLIO_OPENING = /^(?:༄༅{1,2}།\s*།|༶༔)\s*/u;

function captionRun(run, index, runs) {
  return !!run.caption || (!run.image && !run.text?.trim() &&
    !!runs[index - 1]?.caption && !!runs[index + 1]?.caption);
}

function joinAtFolio(previous, next) {
  if (!previous || !next) return '';
  if (/[།༎༏༐༑༔༴ཿ༠-༩\s]$/u.test(previous)) return ' ';
  // In sung notation the individual syllables are spaced. Other leaves can
  // actually divide a single syllable (e.g. གཏུ + མ༌པོ in Waa).
  if (![previous, next].some(text => /[་༌]/u.test(text)) &&
      [previous, next].every(text => /\S+\s+\S+\s+\S+/u.test(text))) return ' ';
  return '';
}

function readingParagraphs(blocks, layout) {
  const paragraphs = [];
  let paragraph = null, hasFigure = false, hasBody = false, previous = '';
  for (const block of blocks) {
    const continuous = layout === 'continuous';
    const heading = !!block.heading;
    const caption = continuous && block.runs.some(run => run.caption);
    const source = caption ? block.runs.filter((run, i, runs) => !captionRun(run, i, runs)).map(run => run.text || '').join('').trimEnd() :
      (block.tibetan ?? block.runs.map(run => run.text || '').join(''));
    const closesWork = /(?:།\s*){4}$/u.test(previous);
    // Preserve independent work openings, the first prose after a title, and
    // signs after a closing colophon. Remove only one known running head.
    const skip = continuous && hasBody && !heading && !closesWork ?
      (source.match(FOLIO_OPENING)?.[0].length || 0) : 0;
    const text = source.slice(skip);
    const isolated = !continuous || heading || block.variant === 'repeated' ||
      (!!block.illustration && !text.trim()) || !!block.phonetics || !!block.translation;
    const newParagraph = /།\s*།\s*$/u.test(previous) || text.startsWith('༈') ||
      (hasFigure && /[།༎༔]\s*$/u.test(previous));
    if (!paragraph || isolated || (text && newParagraph)) {
      paragraph = [];
      paragraphs.push(paragraph);
      hasFigure = false;
    }
    const separator = paragraph.length ? joinAtFolio(previous, text) : '';
    paragraph.push({block, skip, text, separator});
    hasFigure ||= !!block.illustration;
    if (heading) hasBody = false;
    else if (text.trim()) hasBody = true;
    if (text.trim()) previous = text;
    if (isolated) {
      paragraph = null;
      previous = '';
    }
  }
  return paragraphs;
}
