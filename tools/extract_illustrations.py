"""Preserve original printed lettering, pictures and diagrams at their source page."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path

from PIL import Image
import pymupdf

from sources import numbered_volumes


def printed_art(page):
    # A review stamp may itself be a bitmap covering the entire folio. Remove
    # the annotation from this in-memory document before querying the display list.
    for annotation in list(page.annots() or []):
        page.delete_annot(annotation)
    boxes = []
    for operation, bounds in page.get_bboxlog():
        # Pecha frames are stroked paths. A handful of calligraphic glyphs are
        # filled paths, while almost all hand lettering is embedded raster art.
        if operation in {"fill-image", "fill-path", "fill-shade"}:
            area = pymupdf.Rect(bounds) & page.rect
            if area.width > 0 and area.height > 0:
                boxes.append(area)
    # A single scan may be tiled or painted in multiple passes. Keep abutting
    # tiles together, without merging lettering separated by native text.
    regions = []
    for box in boxes:
        pending = box
        remaining = []
        for other in regions:
            expanded = pending + (-.6, -.6, .6, .6)
            if expanded.intersects(other):
                pending |= other
            else:
                remaining.append(other)
        regions = remaining + [pending]
    return sorted(regions, key=lambda box: (box.y0, box.x0))


def horizontal_spans(page):
    flags = pymupdf.TEXT_INHIBIT_SPACES | pymupdf.TEXT_PRESERVE_WHITESPACE | pymupdf.TEXT_IGNORE_ACTUALTEXT
    return [span for block in page.get_text("dict", flags=flags)["blocks"]
            for line in block.get("lines", []) if line["dir"][0] > .95
            for span in line["spans"]]


def caption_origins(page, spans):
    """Find the seven-point legends centered just below the edition's portraits."""
    small = [s for s in spans if 6 <= s["size"] <= 8 and s["text"].lstrip().startswith("༄")]
    if not small:
        return []
    # Inspect the original rectangles individually. A portrait can overlap a
    # separate piece of hand lettering in the published folio crop.
    boxes = [pymupdf.Rect(im["bbox"]) for im in page.get_image_info()]
    portraits = [b for b in boxes if b.height >= 60 and .5 * b.height <= b.width <= 1.2 * b.height]
    origins = set()
    for span in small:
        left, _, right, _ = span["bbox"]
        baseline = span["origin"][1]
        if any(5 <= baseline - b.y1 <= 16 and abs((left + right - b.x0 - b.x1) / 2) <= 8
               for b in portraits):
            origins.add((round(left, 2), round(baseline, 2)))
    return sorted(origins)


def lettering_anchor(region, spans):
    # The typesetter reserved gaps for hand-lettered quotations on individual
    # baselines. Only insert a scan inline if its slot is clear of printed type.
    if region.height > 36:
        return None
    expected = region.y1 - .2 * region.height
    rows = [s for s in spans if abs(s["origin"][1] - expected) <= 6.5]
    if not rows:
        return None
    nearest = min(rows, key=lambda s: abs(s["origin"][1] - expected))
    baseline = nearest["origin"][1]
    row = [s for s in rows if abs(s["origin"][1] - baseline) <= 2]
    for span in row:
        if span["text"].strip():
            left, _, right, _ = span["bbox"]
            overlap = min(right, region.x1) - max(left, region.x0)
            if overlap > max(3, .12 * min(right - left, region.width)):
                return None
    return {"x": round(region.x0, 2), "baseline": round(baseline, 2),
            "emWidth": round(region.width / max(1, nearest["size"]), 3)}


def save_art(page, region, asset, output, by_digest):
    clip = (region + (-.6, -.6, .6, .6)) & page.rect
    pixmap = page.get_pixmap(matrix=pymupdf.Matrix(4, 4), clip=clip, annots=False)
    bitmap = Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)
    if all(low == 255 for low, high in bitmap.getextrema()):
        return None
    buffer = BytesIO()
    bitmap.save(buffer, format="WEBP", quality=92, method=4)
    data = buffer.getvalue()
    digest = sha256(data).digest()
    if digest not in by_digest:
        (output / asset).write_bytes(data)
        by_digest[digest] = asset.as_posix()
    return {"src": by_digest[digest], "width": pixmap.width, "height": pixmap.height}


def extract(source_dir, output):
    images = {}
    by_digest = {}
    for volume, path in numbered_volumes(source_dir).items():
        folder = Path(f"assets/illustrations/v{volume:02d}")
        (output / folder).mkdir(parents=True, exist_ok=True)
        with pymupdf.open(path) as document:
            for page in document:
                regions = printed_art(page)
                if not regions:
                    continue
                number = page.number + 1
                spans = horizontal_spans(page)
                remaining = pymupdf.Rect()
                inline = []
                for index, region in enumerate(regions, 1):
                    anchor = lettering_anchor(region, spans)
                    if anchor is None:
                        remaining |= region
                        continue
                    item = save_art(page, region, folder / f"p{number:04d}-r{index}.webp", output, by_digest)
                    if item:
                        inline.append({**item, **anchor})
                record = {}
                if not remaining.is_empty:
                    record = save_art(page, remaining, folder / f"p{number:04d}.webp", output, by_digest) or {}
                    if record:
                        captions = caption_origins(page, spans)
                        if captions:
                            record["captionOrigins"] = captions
                if inline:
                    record["inline"] = inline
                if record:
                    images[f"v{volume:02d}-p{number:04d}"] = record
        print(f"Volume {volume:02d} complete", flush=True)
    index = output / "content/illustrations.json"
    index.parent.mkdir(parents=True, exist_ok=True)
    index.write_text(json.dumps(images, indent=2) + "\n", encoding="utf-8")
    print(f"Preserved artwork on {len(images)} folios in {len(by_digest)} distinct images.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_dir", type=Path)
    parser.add_argument("output", type=Path, help="Reader repository root")
    args = parser.parse_args()
    extract(args.source_dir, args.output)
