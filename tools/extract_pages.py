"""Extract the printed lines of the numbered Pedling pechas into page-addressable JSON.

Requires PyMuPDF and fonttools. Supply the original DDC Uchen font, available in
https://deb.debian.org/debian/pool/main/f/fonts-ddc-uchen/fonts-ddc-uchen_1.0.orig.tar.gz
Example: python tools/extract_pages.py ../ /tmp/pedling-pages --font /tmp/DDC_Uchen.ttf
All PDF modifications take place in memory. Annotations are not rendered into text.
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import unicodedata

import pymupdf
from fontTools import agl
from fontTools.ttLib import TTFont

from sources import numbered_volumes


SECONDARY = json.loads(Path(__file__).with_name('secondary_font_maps.json').read_text())['fonts']
FONT_HASH = 'fb063e4779b50d3d959c520ab83e6901fabf1e77d696197ed5d132a8efefe323'


def make_cmap(font_path):
    data = font_path.read_bytes()
    if sha256(data).hexdigest() != FONT_HASH:
        raise ValueError('Use the DDC Uchen 1.000 preliminary font from the documented archive')
    original = TTFont(BytesIO(data))
    mappings = [(original.getGlyphID(name), chr(code)) for code, name in original.getBestCmap().items()
                if name in ('circledash', 'refmark')]
    for glyph_id, name in enumerate(original.getGlyphOrder()):
        # GSUB renders the written sequence ཨོཾ as U+0F00 and inserts a visual
        # tsheg before a contextual shad. Their original PDF encodings are valid.
        if name in ('uni0F00', 'uni0F0C0F0D'):
            continue
        value = agl.toUnicode(name)
        # The typeface has two shortened Tibetan glyph names ending in 7D.
        if name.startswith('uni0F617D'):
            value = agl.toUnicode(name.replace('0F617D', '0F610F7D'))
        if value and all(0x0f00 <= ord(c) <= 0x0fda for c in value):
            mappings.append((glyph_id, value))
    return original, dict(mappings)


def cid_ranges(stream):
    """Read which two-byte CID values occur in the source PDF's ToUnicode map."""
    result = set()
    for match in re.finditer(rb'beginbf(char|range)\b(.*?)endbf\1', stream, re.S):
        for line in match[2].splitlines():
            values = re.findall(rb'<([0-9a-fA-F ]+)>', line)
            if len(values) >= 2:
                start = int(values[0], 16)
                end = int(values[1], 16) if match[1] == b'range' else start
                result.update(range(start, end + 1))
    return result


def replace_font_maps(doc, original, mappings):
    # DDC_Uchen subsets retain the original TrueType glyph indices. At the same
    # index some ToUnicode tables add a phantom vowel or a following glyph. The
    # original font's uniXXXX ligature names identify the visible glyph itself.
    fonts = {entry[:5] for page in doc for entry in page.get_fonts()}
    checked = False
    seen = set()
    for xref, extension, kind, name, resource in sorted(fonts):
        family = name.split('+')[-1]
        if family != 'DDC_Uchen' and family not in SECONDARY:
            continue
        # InDesign also embeds a simple WinAnsi subset for Latin punctuation.
        if kind == 'TrueType' and doc.xref_get_key(xref, 'Encoding')[1] == '/WinAnsiEncoding':
            continue
        enc = doc.xref_get_key(xref, 'Encoding')[1]
        if (extension, kind, enc) != ('ttf', 'Type0', '/Identity-H'):
            raise ValueError(f'Unexpected DDC font encoding at object {xref}')
        desc_ref = int(re.search(r'(\d+)\s+\d+\s+R', doc.xref_get_key(xref, 'DescendantFonts')[1])[1])
        if doc.xref_get_key(desc_ref, 'CIDToGIDMap')[1] not in {'null', '/Identity'}:
            raise ValueError(f'Unexpected non-identity glyph indices at object {xref}')
        key = doc.xref_get_key(xref, 'ToUnicode')
        if key[0] != 'xref':
            raise ValueError(f'Missing ToUnicode at DDC font object {xref}')
        index = int(key[1].split()[0])
        if index in seen:
            continue
        seen.add(index)
        stream = doc.xref_stream(index)
        ids = cid_ranges(stream)
        if family == 'DDC_Uchen' and not checked and len(ids) >= 200:
            embedded = TTFont(BytesIO(doc.extract_font(xref)[3]))
            if len(embedded.getGlyphOrder()) != len(original.getGlyphOrder()):
                raise ValueError('Unrecognized DDC Uchen glyph order')
            for gid in [352, 368, 375, 389, 397, 407, 634]:
                if gid not in ids:
                    continue
                embedded_glyf = embedded['glyf']
                reference_glyf = original['glyf']
                outline = embedded_glyf[embedded.getGlyphName(gid)].getCoordinates(embedded_glyf)
                expected = reference_glyf[original.getGlyphName(gid)].getCoordinates(reference_glyf)
                if outline != expected:
                    raise ValueError(f'DDC Uchen outlines differ at reference glyph {gid}')
            checked = True
        # In a CMap, later definitions supersede earlier ones. Keep source
        # mappings for spacing, ornament fonts and all unrecognized glyphs.
        selected = mappings
        if family in SECONDARY:
            reference = SECONDARY[family]
            with TTFont(BytesIO(doc.extract_font(xref)[3])) as embedded:
                if embedded['maxp'].numGlyphs != reference['glyph_count']:
                    raise ValueError(f'Unrecognized {family} subset glyph order')
            selected = {int(i): value for i, value in reference['glyphs'].items()}
        entries = [f'<{i:04x}> <{selected[i].encode("utf-16be").hex()}>' for i in sorted(ids & selected.keys())]
        blocks = []
        for offset in range(0, len(entries), 100):
            batch = entries[offset:offset + 100]
            blocks.extend([f'{len(batch)} beginbfchar', *batch, 'endbfchar'])
        assert stream.count(b'endcmap') == 1
        doc.update_stream(index, stream.replace(b'endcmap', ('\n'.join(blocks) + '\nendcmap').encode()))
    if not checked:
        raise ValueError('No sufficiently complete DDC font to verify against the reference')


def bounds(box):
    x, y, right, bottom = box
    return dict(x=round(x, 2), y=round(y, 2), width=round(right-x, 2), height=round(bottom-y, 2))


def page_lines(page):
    flags = pymupdf.TEXT_INHIBIT_SPACES | pymupdf.TEXT_PRESERVE_WHITESPACE | pymupdf.TEXT_IGNORE_ACTUALTEXT
    display = page.get_displaylist(annots=False)
    text_page = pymupdf.TextPage(display.get_textpage(flags=flags))
    blocks = text_page.extractRAWDICT()['blocks']
    lines = []
    seen = set()
    for block in blocks:
        for line in block.get('lines', []):
            direction = [round(c, 4) for c in line['dir']]
            baseline_axis = 1 if abs(direction[0]) > 0.7 else 0
            runs = []
            for span in line['spans']:
                # InDesign sometimes paints the same passage twice with the
                # second copy embedded inside a longer text run. Compare marks
                # across spans, preserving repeated characters within a glyph.
                size = round(span['size'], 2)
                keys = [(c['c'], tuple(round(v, 2) for v in c['origin']), size, tuple(direction))
                        for c in span['chars']]
                chars = [c for c, key in zip(span['chars'], keys) if key not in seen]
                seen.update(keys)
                if not chars:
                    continue
                box = pymupdf.Rect(chars[0]['bbox'])
                for c in chars[1:]:
                    box.include_rect(c['bbox'])
                value = unicodedata.normalize('NFC', ''.join(c['c'] for c in chars))
                runs.append(dict(text=value, size=size,
                                 baseline=round(span['origin'][baseline_axis], 2), **bounds(box)))
            if runs:
                dominant = max(runs, key=lambda r: len(r['text']))
                box = (min(r['x'] for r in runs), min(r['y'] for r in runs),
                       max(r['x']+r['width'] for r in runs), max(r['y']+r['height'] for r in runs))
                lines.append(dict(text=''.join(r['text'] for r in runs), size=dominant['size'],
                                  baseline=dominant['baseline'], dir=direction, runs=runs, **bounds(box)))
    return lines


def extract(args):
    number, source, outdir, font = args
    original, cmap = make_cmap(font)
    with pymupdf.open(source) as doc:
        replace_font_maps(doc, original, cmap)
        # Reopen the revised streams so already-cached PDF fonts are discarded.
        corrected = doc.tobytes()
    pages = []
    with pymupdf.open(stream=corrected, filetype='pdf') as doc:
        for page in doc:
            pages.append(dict(page=page.number+1, width=round(page.rect.width, 2),
                              height=round(page.rect.height, 2), lines=page_lines(page)))
    result = {'volume': number, 'source': source.name, 'pages': pages}
    out = outdir / f'{number:03}.json'
    temp = out.with_suffix('.tmp')
    temp.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    temp.replace(out)
    print(f'{number:03}: {source.name}, {len(pages)} pages', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sources', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--font', type=Path, required=True)
    parser.add_argument('--volumes', type=int, nargs='+', default=list(range(1, 33)))
    parser.add_argument('--workers', type=int, default=3)
    args = parser.parse_args()
    args.output.mkdir(exist_ok=True, parents=True)
    sources = numbered_volumes(args.sources)
    jobs = [(number, sources[number], args.output, args.font) for number in args.volumes]
    with ProcessPoolExecutor(max_workers=args.workers) as executor:
        list(executor.map(extract, jobs))


if __name__ == '__main__':
    main()
