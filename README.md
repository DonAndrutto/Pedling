# Pedling Choekhor

Read the 32 numbered Tibetan volumes of the collected termas of Pema Lingpa. The digital edition follows the supplied PDFs across 21,176 physical pages. The separately published E and Wam volumes are available in Ewam. [Open the Pedling reader](https://donandrutto.github.io/Pedling/) · [Open the Ewam reader](https://ewam.arybszleger.com)

## Reading

The [bilingual catalogue](https://donandrutto.github.io/Pedling/catalogue.html) lists the subjects of all 32 volumes and their 1,112 indexed titles. Select **Catalogue** beside **Introduction**, or **Browse the catalogue** inside the introduction, to return to the current volume. Select a title in either language to open its first folio. **Show English** controls English subjects, titles and edition notes and remembers your preference.

Choose a volume by number, Tibetan letter and subject. The short descriptions give the teaching cycles and their divisions. The opening catalogue in each volume preserves the full printed description and any named revelation sites. The **Index** and the split-screen selectors use the Tibetan title where the source supplies one. The index contains 1,112 sections, of which 1,038 are linked from the printed opening catalogues. The Nga catalogue records one work whose exemplar was unavailable. Search looks across all 32 volumes online.

**Continuous text** joins a work across its printed folios. Running ornaments drop out of a continued passage, and portrait captions appear with their figures. A search can find a phrase that crosses a folio boundary. **Source folios** displays the original page divisions and opening marks. In this view, **Folio labels** can show the page number and original marginal text. Where the printed pagination differs from the PDF page number, the page number’s tooltip gives the printed value. The layout choice applies to scrolling, page turning and split screen.

The reader keeps a place in each volume. Use scrolling, automatic scrolling, or page turning, adjust the type size, switch theme, enter fullscreen, or read two texts side by side. Select an illustration or hand-lettered excerpt to enlarge it.

After opening the reader from your desktop shortcut or browser, select **Offline reading** beside **Index**. Choose an individual volume or the entire collection, then select **Download**. The reader shows the size before you download and displays progress. Each volume download includes its text and artwork, the fonts and the bilingual catalogue. Offline search covers the volumes saved on your device.

## Text and images

Each physical page has a stable identifier. For example, `v15-p0441` points to PDF page 441 in the fifteenth volume. The UTF-8 files in `content/v01.json` through `content/v32.json` contain sections, headings, styled text runs, illustrations, and marginal text. The volume manifest records the source filenames, SHA-256 checksums and section anchors.

The importer reads the PDFs’ text layers. Several embedded font maps produce extra vowels or private-use characters when copied normally. The importer uses the source typefaces’ glyph mappings to recover the printed characters. Printed line wraps reflow on screen. Dakini-script inserts retain their original lettering on a transparent background and scale with the Tibetan type. Diagrams retain their spatial arrangement. On a folio that combines a captioned portrait and an inscription, select the portrait to see the complete printed folio. Full-text search covers the Unicode text.

The reading text for volume 028 comes from `028 Saa.pdf`. Its 746 pages have the same embedded text as the annotated review copy. Editorial annotations remain in the original PDFs for a later review.

## Rebuilding the edition

The published reader is static. GitHub Pages serves the root of `main`. A local preview requires Node.js.

```sh
npm run dev
```

Open the project-path preview at [localhost](http://127.0.0.1:4173/Pedling/). To run the browser checks, install the development dependencies and Chromium.

```sh
npm ci
npx playwright install chromium
npm test
```

To regenerate the edition from the original PDFs, use Python 3.11 or newer in a virtual environment. Place the source PDFs in one directory. Obtain the DDC Uchen reference font from the [versioned source archive](https://deb.debian.org/debian/pool/main/f/fonts-ddc-uchen/fonts-ddc-uchen_1.0.orig.tar.gz). The extractor checks the font checksum.

```sh
python -m pip install -r tools/requirements.txt
python tools/extract_pages.py /path/to/pdfs /tmp/pedling-pages --font /path/to/DDC_Uchen.ttf
python tools/extract_illustrations.py /path/to/pdfs .
python tools/build_corpus.py /tmp/pedling-pages --sources /path/to/pdfs
python tools/verify_corpus.py --sources /path/to/pdfs --extracted /tmp/pedling-pages
npm run build
```

The verifier checks physical page order, index targets, catalogue links and artwork references. With the source PDFs and positioned extraction it also verifies source checksums and compares non-whitespace character counts for every page’s body and margins.

Edit English subjects and titles in `content/catalogue/en-v01.json` through `en-v32.json`. For identified translations, the optional `editionNotes` map records the English edition or the translated sections. Each English title is keyed to its opening folio. Run `npm run build` to check coverage against the Tibetan index, verify the reader destinations and regenerate `catalogue.html` and the offline edition.

Reader typography and controls derive from [DonAndrutto/Ewam at 6fe44c8](https://github.com/DonAndrutto/Ewam/tree/6fe44c8a5862103379443bae995e73b579e0efcf). Font notices accompany the bundled reader fonts in `assets/fonts/`.
