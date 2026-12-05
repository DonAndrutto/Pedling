"""Preserve each original inscription, portrait and diagram at its source folio."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
import math
from pathlib import Path

from PIL import Image, ImageChops, ImageOps
import pymupdf

from sources import numbered_volumes

# These leaves print short inscriptions in columns of two to four text rows.
STACKED_INSCRIPTIONS = {"v03-p0461":3, "v15-p0495":2, "v22-p0585":4}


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


def lettering_bitmap(block):
    """Recover the original ink and mask without capturing adjacent typeset glyphs."""
    source = Image.open(BytesIO(block["image"]))
    # PDF stencil masks are coverage images: their white pixels paint ink.
    if not block["colorspace"]:
        alpha = source.convert("L")
    else:
        ink = ImageOps.invert(source.convert("L"))
        if block.get("mask"):
            mask = Image.open(BytesIO(block["mask"])).convert("L")
            if mask.size != ink.size:
                mask = mask.resize(ink.size, Image.Resampling.BILINEAR)
            alpha = ImageChops.multiply(ink, mask)
        else:
            alpha = ink
    # Eliminate paper and nearly white compression noise while keeping the
    # antialiased edges of the printed black lettering.
    alpha = alpha.point(lambda value: 0 if value <= 4 else value)
    bounds = alpha.getbbox()
    if not bounds:
        return None
    bitmap = Image.new("RGBA", alpha.size, (0, 0, 0, 0))
    bitmap.putalpha(alpha)
    return bitmap.crop(bounds), bounds


def lettering_position(box, spans, lines):
    # A scan may occupy its own line. Keep that line in source reading order
    # even when the nearest native type is on the line above or below.
    expected = box.y0 + .85 * box.height / lines
    neighbors = [s for s in spans if s["size"] >= 9 and s["text"].strip()]
    nearest = min(neighbors, default=None, key=lambda s: abs(s["origin"][1] - expected))
    baseline = expected
    size = 15
    if nearest:
        size = nearest["size"]
        if abs(nearest["origin"][1] - expected) <= .65 * size:
            baseline = nearest["origin"][1]
    return {"x":round(box.x0, 2), "baseline":round(baseline, 2), "emWidth":round(box.width / size, 3)}


def save_image(bitmap, asset, output, by_digest):
    buffer = BytesIO()
    bitmap.save(buffer, format="WEBP", quality=92, method=4)
    data = buffer.getvalue()
    digest = sha256(data).digest()
    if digest not in by_digest:
        (output / asset).write_bytes(data)
        by_digest[digest] = asset.as_posix()
    return {"src":by_digest[digest], "width":bitmap.width, "height":bitmap.height}


def source_view(page, clip, asset, output, by_digest):
    pixmap = page.get_pixmap(matrix=pymupdf.Matrix(4, 4), clip=clip, annots=False)
    bitmap = Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)
    return save_image(bitmap, asset, output, by_digest)


def page_art(page, bid, folder, output, by_digest):
    for annotation in list(page.annots() or []):
        page.delete_annot(annotation)
    operations = {op for op, _ in page.get_bboxlog()}
    # Frames are strokes and the few white fills are printer's knockouts.
    # Preserve any genuinely painted vector composition as a whole leaf.
    vector = "fill-shade" in operations or ("fill-path" in operations and any(
        drawing.get("fill") and min(drawing["fill"]) < .995 for drawing in page.get_drawings()))
    if not vector and not operations.intersection({"fill-image", "fill-imgmask"}):
        return {}
    spans = horizontal_spans(page)
    blocks = [b for b in page.get_text("dict", flags=pymupdf.TEXT_PRESERVE_IMAGES,
                                       clip=pymupdf.INFINITE_RECT())["blocks"] if b["type"] == 1]
    inline = []
    figures = [page.rect] if vector else []
    page_name = f"p{page.number + 1:04d}"
    for index, block in enumerate(blocks, 1):
        box = pymupdf.Rect(block["bbox"])
        a, b, c, d, _, _ = block["transform"]
        # Three folios set writing in stacked groups within the recitation.
        # Keep those groups together with room for their original number of rows.
        lines = STACKED_INSCRIPTIONS.get(bid, 1) if box.height > 45 else 1
        # Some hand-lettered excerpts are tilted by a degree or two. Preserve
        # that tilt while keeping the complete ink inside the displayed bitmap.
        angle = math.degrees(math.atan2(b, a))
        if (box.height <= 45 or lines > 1) and a > 0 and d > 0 and abs(angle) < 4:
            letter = lettering_bitmap(block)
            if letter:
                bitmap, bounds = letter
                original = pymupdf.Rect(bounds)
                transform = pymupdf.Matrix(1 / block["width"], 1 / block["height"]) * pymupdf.Matrix(block["transform"])
                ink_box = original * transform
                if abs(angle) > .001:
                    bitmap = bitmap.rotate(-angle, resample=Image.Resampling.BICUBIC, expand=True)
                image = save_image(bitmap, folder / f"{page_name}-r{index}.webp", output, by_digest)
                entry = {**image, **lettering_position(ink_box, spans, lines)}
                if lines > 1:
                    entry["lines"] = lines
                inline.append(entry)
        else:
            figures.append(box)
    record = {}
    if figures:
        captions = caption_origins(page, spans)
        # Several pictures with intervening type or spatially arranged labels
        # form a complete composition. A bounding rectangle through its outer
        # pictures can sever native lines and labels at either edge.
        box = figures[0]
        crosses_type = any(s["text"].strip() and box.intersects(pymupdf.Rect(s["bbox"])) and
                           not box.contains(pymupdf.Rect(s["bbox"])) for s in spans)
        whole_folio = len(figures) > 1 or (crosses_type and not captions)
        record = source_view(page, page.rect if whole_folio else box & page.rect,
                             folder / f"{page_name}.webp", output, by_digest)
        if captions:
            record["captionOrigins"] = captions
            if inline and not whole_folio:
                record["folioSrc"] = source_view(page, page.rect, folder / f"{page_name}-folio.webp",
                                                 output, by_digest)["src"]
    if inline:
        record["inline"] = inline
    return record


def extract(source_dir, output):
    images = {}
    by_digest = {}
    for volume, path in numbered_volumes(source_dir).items():
        folder = Path(f"assets/illustrations/v{volume:02d}")
        (output / folder).mkdir(parents=True, exist_ok=True)
        with pymupdf.open(path) as document:
            for page in document:
                bid = f"v{volume:02d}-p{page.number + 1:04d}"
                record = page_art(page, bid, folder, output, by_digest)
                if record:
                    images[bid] = record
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
