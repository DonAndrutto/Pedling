"""Check every published folio, index target and illustration using the standard library."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import unicodedata

from sources import numbered_volumes
from volume_subjects import volume_subject


ROOT = Path(__file__).resolve().parents[1]
# The original PDF ToUnicode maps add vowels in both passages.
PRINTED_SAMPLES = {"v01-p0004": "ཡེ་ནས་རྣམ་དག་སྤྲོས་པའི་",
                   "v28-p0004": "བདེ་བ་ཆེན་པོའི་དཀྱིལ་འཁོར་"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def characters(strings):
    return Counter(c for string in strings for c in string if not c.isspace())


def check_volume(volume, sources, extracted, assets):
    vid = volume["id"]
    sections = json.loads((ROOT / volume["file"]).read_text(encoding="utf-8"))
    blocks = [block for section in sections for block in section["blocks"]]
    opening = "".join(run.get("text", "") for run in blocks[0]["runs"])
    require(volume["subject"] == volume_subject(int(vid[1:]), volume["tibetan"], opening),
            f"{vid}: volume subject differs from the opening catalogue")
    index = [(row["sectionIdx"], row["title"], row["bid"]) for row in volume["index"]]
    require(index == [(i, s["title"], s["blocks"][0]["id"]) for i, s in enumerate(sections)],
            f"{vid}: index differs from printed section starts")
    require(len(sections) == volume["sections"] and len(blocks) == volume["pages"],
            f"{vid}: volume totals disagree")
    if sources:
        pdf = sources[int(vid[1:])]
        require(pdf.name == volume["source"] and sha256(pdf.read_bytes()).hexdigest() == volume["sha256"],
                f"{vid}: PDF differs from the source edition")
    raw = None
    if extracted:
        raw = json.loads((extracted / f"{int(vid[1:]):03d}.json").read_text(encoding="utf-8"))["pages"]
        require(len(raw) == len(blocks), f"{vid}: extraction and reader page counts differ")
    starts = {row[2] for row in index}
    totals = Counter(pages=len(blocks), sections=len(sections))
    for number, block in enumerate(blocks, 1):
        bid = block["id"]
        require(bid == f"{vid}-p{number:04d}" and number == block["sourcePage"], f"Misordered folio {bid}")
        text = "".join(run.get("text", "") for run in block["runs"])
        totals["characters"] += len(text)
        for char in set(text + "".join(block["sourceMargins"])):
            require(char != "\ufffd" and unicodedata.category(char) not in {"Cc", "Co", "Cn"},
                    f"{bid}: unmapped character U+{ord(char):04X}")
        if bid in PRINTED_SAMPLES:
            require(PRINTED_SAMPLES[bid] in text, f"{bid}: text disagrees with printed sample")
        end = len(text.encode("utf-16-le")) // 2
        for link in block.get("links", []):
            require(link["target"] in starts and 0 <= link["start"] < link["end"] <= end,
                    f"{bid}: broken printed contents link")
        pictures = [run["image"] for run in block["runs"] if "image" in run]
        totals["inline"] += len(pictures)
        if "illustration" in block:
            pictures.append(block["illustration"])
            if "folioSrc" in block["illustration"]:
                assets.add(block["illustration"]["folioSrc"])
            totals["figures"] += 1
        for pic in pictures:
            require(pic["width"] > 0 and pic["height"] > 0, f"{bid}: invalid image dimensions")
            assets.add(pic["src"])
        if raw is not None:
            source_page = raw[number - 1]
            require(source_page["page"] == number, f"{bid}: incorrect source page")
            body = [line["text"] for line in source_page["lines"] if abs(line["dir"][1]) <= .9]
            margins = [line["text"] for line in source_page["lines"] if abs(line["dir"][1]) > .9]
            require(characters(body) == characters([text]), f"{bid}: body character counts differ")
            require(characters(margins) == characters(block["sourceMargins"]), f"{bid}: margin character counts differ")
    return totals


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", type=Path, help="Also verify original PDF filenames and SHA-256 hashes")
    parser.add_argument("--extracted", type=Path, help="Also compare each page with the positioned extraction")
    args = parser.parse_args()
    js = (ROOT / "content/volumes.js").read_text(encoding="utf-8").strip()
    volumes = json.loads(js.removeprefix("window.PEDLING_VOLUMES = ").removesuffix(";"))
    require([v["id"] for v in volumes] == [f"v{i:02d}" for i in range(1, 33)], "Missing or unordered volume")
    sources = numbered_volumes(args.sources) if args.sources else {}
    totals, assets = Counter(), set()
    for volume in volumes:
        totals.update(check_volume(volume, sources, args.extracted, assets))
    shipped = {p.relative_to(ROOT).as_posix() for p in (ROOT / "assets/illustrations").rglob("*.webp")
               if not p.name.startswith("._")}
    require(shipped == assets, f"Image manifest mismatch: {sorted(shipped ^ assets)[:10]}")
    print(f"{len(volumes)} volumes, {totals['pages']:,} pages, {totals['sections']:,} indexed sections")
    print(f"{totals['inline']:,} inline images and {totals['figures']:,} illustrations, using {len(assets):,} assets")


if __name__ == "__main__":
    main()
