"""Build Ewam reader sections and an index from extract_pages.py's positioned text.

Run from the repository: python3 tools/build_corpus.py /tmp/pedling-pages --sources ..
The letter names follow the supplied PDF filenames. A block ID identifies a physical
PDF page even where the number printed in its margin differs.
"""
import argparse
from collections import Counter
from difflib import SequenceMatcher
from hashlib import sha256
import json
from pathlib import Path
import re

from volume_subjects import volume_subject

VOLUME_LETTERS = 'ཀ ཁ ག ང ཅ ཆ ཇ ཉ ཏ ཐ ད ན པ ཕ བ མ ཙ ཚ ཛ ཝ ཞ ཟ འ ཡ ར ལ ཤ ས ཧ ཨ ཨཾ ཨཿ'.split()
FIRST_FOLIO = re.compile(r'གཅིག(?:་(?:པུའོ|གོ))?[།༎]*')
TITLE_END = re.compile(r'བཞུགས(?:་(?:ལགས་)?(?:སོ|སྷོ))?[་\s]*[།༎༔]+(?:\s*[།༎༔]+)?')
MARKER = re.compile(r'(?<![\u0f40-\u0fbc])([ཀ-ཨ][ིེོུ]?)་\s*པར་')
FOLIO_COUNT = re.compile(r'ལྡེབ[་\s]*([༠-༩0-9]+)')
SPACE = re.compile(r'\s+')


def compact(text):
    return SPACE.sub(' ', text).strip()


def utf16_len(text):
    return len(text.encode('utf-16-le')) // 2


def add_run(runs, text, **style):
    if not text:
        return
    if (runs and 'text' in runs[-1] and not style.get('caption') and not runs[-1].get('caption')
            and runs[-1].get('scale') == style.get('scale')):
        runs[-1]['text'] += text
    else:
        runs.append(dict(text=text, **style))


def reading_runs(lines, normal_size, inline, captions):
    """Read horizontal rows from the left; join physical line wraps for reflow."""
    spans = [r for line in lines for r in line['runs'] if r['text']]
    spans.extend({'x': art['x'], 'baseline': art['baseline'], 'art': art} for art in inline)
    rows = []
    # Small-print instructions share the baseline of the surrounding body copy.
    # A few of the fonts differ by ~1 point on the same printed line.
    for r in sorted(spans, key=lambda r: r['baseline']):
        if not rows or r['baseline'] - rows[-1][0]['baseline'] > 4.5:
            rows.append([])
        rows[-1].append(r)

    # In Sha's musical notation each sung syllable occupies its own cell.
    # These grids use spaces at the ends of rows as well as between cells.
    notation_rows = 0
    for row in rows:
        cells = [r['text'].strip() for r in row if r.get('text', '').strip()]
        if len(cells) >= 10 and all(len(cell) <= 10 and '་' not in cell and '༌' not in cell for cell in cells):
            notation_rows += 1
    chant_notation = notation_rows >= 2
    runs = []
    for row in rows:
        previous = None
        for r in sorted(row, key=lambda r: r['x']):
            if 'art' in r:
                art = r['art']
                run = {'image': {k: art[k] for k in ('src', 'width', 'height')}, 'emWidth': art['emWidth']}
                if 'lines' in art:
                    run['lines'] = art['lines']
                runs.append(run)
                previous = None
                continue
            text = SPACE.sub(' ', r['text'])
            last = runs[-1].get('text', '')[-1:] if runs else ''
            if last == ' ':
                text = text.lstrip(' ')
            elif last and last not in ('་', '༌') and not text.startswith(' '):
                # Large horizontal gaps can denote a space. At physical line
                # breaks preserve punctuation spacing and rejoin syllables.
                gap = r['x'] - (previous['x'] + previous['width']) if previous else 0
                if chant_notation or gap > r['size'] * .6 or not previous and (last in '།༎༔' or last.isascii()):
                    add_run(runs, ' ')
            scale = r['size'] / normal_size
            style = {'scale': round(scale, 3)} if scale < .91 else {}
            if (r['x'], r['baseline']) in captions:
                style['caption'] = True
            add_run(runs, text, **style)
            previous = r
    if runs and 'text' in runs[0]:
        runs[0]['text'] = runs[0]['text'].lstrip()
    if runs and 'text' in runs[-1]:
        runs[-1]['text'] = runs[-1]['text'].rstrip()
    return [r for r in runs if r.get('text') or 'image' in r]


def page_content(page, art):
    body, margins = [], []
    for line in page['lines']:
        # Folio legends, letter signatures and printed page numbers run vertically.
        # The title-leaf frame is inset much further than the usual text frame.
        if abs(line['dir'][1]) > .9:
            margins.append(line)
        else:
            body.append(line)
    sizes = Counter()
    for line in body:
        for r in line['runs']:
            sizes[round(r['size'])] += len(r['text'])
    # The main edition uses 15 pt DDC Uchen. Preserve smaller instructions even
    # when they are the majority of a page. Larger body settings occur in titles.
    normal_size = max(15, sizes.most_common(1)[0][0]) if sizes else 15
    captions = {tuple(origin) for origin in art.get('captionOrigins', [])}
    runs = reading_runs(body, normal_size, art.get('inline', []), captions)
    if captions and sum(1 for r in runs if r.get('caption')) != len(captions):
        raise ValueError(f"Unmatched portrait caption on source page {page['page']}")
    return runs, margins, body


def work_title(volume, page, body, margins, text):
    if page['page'] == 1:
        return 'དཀར་ཆག', False
    # In Zaa the third leaf of the previous gathering begins a new work:
    # the catalogue's ཨ title, also printed in full at the head of PDF p. 347.
    if volume == 22 and page['page'] == 347:
        incipit = 'ཐུགས་སྲས་རིན་པོ་ཆེའི་འཁྲུངས་རབས་གསོལ་འདེབས།'
        if incipit not in text[:100]:
            raise ValueError('Unexpected incipit at the Zaa gathering boundary')
        return incipit, False
    def is_first(line):
        middle = (line['y'] + line['height'] / 2) / page['height']
        return .42 < middle < .58 and FIRST_FOLIO.fullmatch(compact(line['text']))
    if not any(is_first(l) for l in margins):
        return None, False
    substantial = [l for l in body if l['size'] >= 10 and l['text'].strip()]
    centered = substantial and all(.29 * page['height'] < l['baseline'] < .77 * page['height'] for l in substantial)
    if centered and len(text) <= 320:
        return text, True
    # On a short work the heading and opening paragraph share the first leaf.
    title = TITLE_END.search(text[:290])
    if title:
        return text[:title.end()].strip(), False
    # Running titles sit above and below the center folio number. This also
    # names terminal dedications that have no separate title or opening formula.
    labels = [[], []]
    for line in sorted(margins, key=lambda l: l['y']):
        word = compact(line['text'])
        if not word or line['dir'][1] < 0 or not (5.5 <= line['size'] <= 10):
            continue
        if line['y'] + line['height'] / 2 < .43 * page['height'] or line['y'] > .56 * page['height']:
            half = int(line['y'] > .56 * page['height'])
            labels[half].append(word)
    top, bottom = [''.join(parts) for parts in labels]
    if top or bottom:
        join = '་' if top and bottom and not top.endswith('་') and not bottom.startswith('་') else ''
        return top + join + bottom, False
    opening = re.search(r'[།༎༔](?:\s*[།༎༔])*', text[8:130])
    if opening:
        return text[:8 + opening.end()].strip(), False
    return (text[:110] + '…' if len(text) > 110 else text) or f'PDF p. {page["page"]}', False


def section_entries(sections):
    """Recognize printed 'ka par … ldeb 2' entries in the opening contents."""
    blocks = sections[0]['blocks']
    offsets, paragraphs = [], []
    pos = 0
    for b in blocks:
        s = ''.join(r.get('text', '') for r in b['runs'])
        paragraphs.append(s)
        offsets.append((pos, pos + len(s), b, s))
        pos += len(s) + 1
    full = '\n'.join(paragraphs)
    markers = list(MARKER.finditer(full))
    entries = []
    for i, m in enumerate(markers):
        upper = markers[i+1].start() if i+1 < len(markers) else len(full)
        title_text = full[m.end():upper]
        # A letter can cover several works, each with its own folio count.
        offset, start = 0, m.start()
        for count in FOLIO_COUNT.finditer(title_text):
            end = m.end() + count.start()
            name = title_text[offset:count.start()].strip()
            # Nga explicitly says that the exemplar of a three-folio work
            # mentioned parenthetically here could not be located.
            unavailable = name.startswith('(') and 'མ་དཔེ་མ་རྙེད' in title_text[count.end():]
            if name and not unavailable:
                entries.append((start, end, name, int(count[1]), m[1]))
            offset = count.end()
            start = m.end() + offset
        if not offset:
            # Some entries print a bare number without ldeb. In Yaa a number
            # appears just after the following entry's letter marker.
            bare = re.search(r'\s([༠-༩0-9]+)\s*$', title_text)
            delayed = re.search(r'ལྡེབ་?\s*$', title_text)
            if bare:
                entries.append((m.start(), m.end()+bare.start(), title_text[:bare.start()].strip(), int(bare[1]), m[1]))
            elif delayed and i+1 < len(markers):
                number = re.match(r'\s*([༠-༩0-9]+)\s', full[markers[i+1].end():])
                if number:
                    entries.append((m.start(), m.end()+delayed.start(), title_text[:delayed.start()].strip(), int(number[1]), m[1]))
    return entries, offsets


def title_letters(text):
    text = re.sub(r'བཞུགས(?:་སོ)?', '', text)
    return re.sub(r'[^\u0f40-\u0fbc]', '', text)


def link_karchak(sections, volume_letter):
    """Align the printed catalogue to physical works in order with title/folio evidence."""
    entries, offsets = section_entries(sections)
    candidates = []
    for section in sections[1:]:
        blocks = section['blocks']
        signature_pattern = r'(?:^|\s)' + re.escape(volume_letter) + r'\s+([ཀ-ཨ][ིེོུ]?)(?=\s|$)'
        signs = Counter()
        for block in blocks:
            signature = re.search(signature_pattern, ' '.join(block['sourceMargins']))
            if signature:
                signs[signature[1]] += 1
        # The edition occasionally prints the previous signature on the title
        # leaf while the following leaves use the correct one.
        letter = signs.most_common(1)[0][0] if signs else None
        candidates.append((title_letters(section['title']), len(blocks) / 2, blocks[0]['id'], letter))
    # An ordinal sometimes covers several physical sections. The first section's
    # candidate extent then includes the following leaves under the same letter.
    group_extent = [c[1] for c in candidates]
    for j in reversed(range(len(candidates) - 1)):
        if candidates[j][3] and candidates[j][3] == candidates[j+1][3]:
            group_extent[j] += group_extent[j+1]
    pairs = []
    for _, _, short, count, letter in entries:
        name = title_letters(short)
        scores = []
        for j, (long, leaves, _, signature) in enumerate(candidates):
            matcher = SequenceMatcher(None, name, long, autojunk=False)
            shared = matcher.find_longest_match().size
            text_score = shared / max(7, min(len(name), len(long)))
            difference = min(abs(leaves-count), abs(group_extent[j]-count))
            length_score = max(0, 1 - difference / max(2, count * .18))
            group_match = letter == signature and group_extent[j] > leaves and abs(group_extent[j]-count) <= 1
            scores.append((text_score, length_score, letter == signature, group_match))
        pairs.append(scores)
    # Global monotone alignment. Skip options handle separately printed
    # dedications, unlisted sections, and discrepancies in the source catalogue.
    n, m = len(entries), len(candidates)
    dp = [[0.] * (m + 1) for _ in range(n + 1)]
    actions = {}
    for i in range(1, n+1):
        for j in range(1, m+1):
            similarity, extent, same_letter, group_match = pairs[i-1][j-1]
            score = 2.6 * similarity + extent + float(same_letter) + 2 * group_match - .85
            options = [(dp[i][j-1], 'skip-work'), (dp[i-1][j], 'skip-entry')]
            if score > 0:
                options.append((dp[i-1][j-1] + score, 'match'))
            dp[i][j], actions[i,j] = max(options, key=lambda opt: opt[0])
    catalogue_names = {}
    i, j = n, m
    while i and j:
        action = actions[i,j]
        if action == 'skip-work':
            j -= 1
            continue
        if action == 'skip-entry':
            i -= 1
            continue
        similarity, extent, same_letter, group_match = pairs[i-1][j-1]
        # Avoid giving an entry a target on order or folio count alone.
        if similarity >= .32 or same_letter and (extent >= .7 or similarity >= .18):
            start, end, catalogue_name, _, _ = entries[i-1]
            catalogue_names[candidates[j-1][2]] = catalogue_name
            for low, high, block, text in offsets:
                a, b = max(start, low), min(end, high)
                if b > a:
                    block.setdefault('links', []).append({
                        'start': utf16_len(text[:a-low]), 'end': utf16_len(text[:b-low]),
                        'target': candidates[j-1][2]})
        i -= 1
        j -= 1
    for block in sections[0]['blocks']:
        if 'links' in block:
            block['links'].sort(key=lambda link: link['start'])
    return catalogue_names


# On these title leaves the Tibetan version starts without a second head
# ornament. The incipits are taken verbatim from the printed Tibetan lines.
# Waa also prints a seed syllable before its Tibetan title.
TIBETAN_TITLE_STARTS = {
    'v20-p0383': 'སྙན་རྒྱུད་གསལ་བའི་',
    'v22-p0373': 'དཔལ་དུས་ཀྱི་འཁོར་ལོའི་',
    'v25-p0453': 'བླ་མའི་ཐུགས་སྒྲུབ་',
    'v25-p0587': 'ཟབ་གསང་རྡོ་རྗེ་ཐེག་པའི་',
    'v27-p0109': 'བླ་མའི་ཐུགས་སྒྲུབ་',
    'v32-p0755': 'ཟབ་པ་དང་རྒྱ་ཆེ་བའི་',
}


def selectable_title(bid, title, catalogue_names):
    """Select the Tibetan title, leaving the complete source folio in its runs."""
    # Omitting an inscription from the index can leave spaces on both sides
    # before the next word. Keep source spacing around terminal ornaments.
    title = re.sub(r' {2,}(?=[ཀ-ྼ])', ' ', title)
    if bid == 'v21-p0697':
        # Zha's dedication opens with a Sanskrit invocation. Its Tibetan title
        # is printed in the volume's own catalogue.
        return compact(catalogue_names[bid]).rstrip('་')
    if bid in TIBETAN_TITLE_STARTS:
        title = title[title.index(TIBETAN_TITLE_STARTS[bid]):]
    else:
        # Multilingual title leaves can repeat the transliteration in two
        # scripts. The final ornament introduces the Tibetan version.
        last_head = title.rfind('༄')
        if last_head > 0 and 'བཞུགས' in title[last_head:]:
            title = title[last_head:]
    if bid == 'v19-p0649':
        # Dza prints its title and the invocation introducing the first verse
        # on one line. The verse uses bzhugs as a verb.
        return title[:title.index(' ཧཱུྃ།')]
    end = TITLE_END.search(title)
    if end and re.search(r'[ཀ-ྼ]', title[end.end():]):
        return title[:end.end()]
    return title


def build(volume, sources, illustrations):
    num = volume['volume']
    key = f'v{num:02d}'
    sections = []
    for i, page in enumerate(volume['pages'], 1):
        if page['page'] != i:
            raise ValueError(f'{key}: expected page {i}, got {page["page"]}')
        bid = f'{key}-p{i:04d}'
        art = illustrations.get(bid, {})
        runs, margins, body = page_content(page, art)
        text = ''.join(r.get('text', '') for r in runs)
        # Typography can change layout whitespace. All extracted printing
        # characters must still occur on the same physical page.
        before = ''.join(l['text'] for l in body)
        if Counter(SPACE.sub('', before)) != Counter(SPACE.sub('', text)):
            raise ValueError(f'{bid}: source characters changed during formatting')
        title, heading = work_title(num, page, body, margins, text)
        if title:
            sections.append({'id': f'{bid}-section', 'title': title, 'inIndex': True, 'blocks': []})
        block = {'id': bid, 'type': 'SOURCE', 'sourcePage': i, 'heading': int(heading), 'runs': runs,
                 'sourceMargins': [compact(l['text']) for l in margins if l['text'].strip()]}
        if heading:
            block['align'] = 'center'
        if 'src' in art:
            block['illustration'] = {k: art[k] for k in ('src', 'width', 'height')}
            if 'folioSrc' in art:
                block['illustration']['folioSrc'] = art['folioSrc']
        sections[-1]['blocks'].append(block)
    volume_letter = VOLUME_LETTERS[num-1]
    catalogue_names = link_karchak(sections, volume_letter)
    for section in sections:
        section['title'] = selectable_title(section['blocks'][0]['id'], section['title'], catalogue_names)
    source = volume['source']
    letter = re.sub(r'^\d+\s*|\s*\d*\.pdf$', '', source, flags=re.I).capitalize()
    index = [dict(title=s['title'], sectionIdx=i, bid=s['blocks'][0]['id']) for i,s in enumerate(sections)]
    opening_text = ''.join(r.get('text', '') for r in sections[0]['blocks'][0]['runs'])
    manifest = dict(id=key, label=f'{num:02d} · {letter}', tibetan=volume_letter,
                    subject=volume_subject(num, volume_letter, opening_text),
                    pages=len(volume['pages']), sections=len(sections), source=source,
                    sha256=sha256((sources / source).read_bytes()).hexdigest(),
                    file=f'content/{key}.json', index=index)
    return sections, manifest


def dumps(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('extracted', type=Path)
    parser.add_argument('--sources', type=Path, required=True)
    content = Path(__file__).resolve().parents[1] / 'content'
    parser.add_argument('--out', type=Path, default=content)
    parser.add_argument('--illustrations', type=Path, default=content / 'illustrations.json',
                        help='Page illustration map generated by the facsimile importer')
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    if not args.illustrations.is_file():
        parser.error(f'Missing illustration map {args.illustrations}. Run the illustration importer first.')
    art = json.loads(args.illustrations.read_text(encoding='utf-8'))
    if not art:
        parser.error('The illustration map is empty.')
    manifest = []
    for n in range(1, 33):
        data = json.loads((args.extracted / f'{n:03d}.json').read_text(encoding='utf-8'))
        if n != data['volume']:
            raise ValueError(f'Incorrect volume in {n:03d}.json')
        sections, meta = build(data, args.sources, art)
        filename = args.out / f'{meta["id"]}.json'
        filename.write_text(dumps(sections) + '\n', encoding='utf-8')
        manifest.append(meta)
        print(f'{meta["label"]}: {meta["pages"]} pages, {meta["sections"]} indexed sections', flush=True)
    (args.out / 'volumes.js').write_text('window.PEDLING_VOLUMES = ' + dumps(manifest) + ';\n', encoding='utf-8')


if __name__ == '__main__':
    main()
