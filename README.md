# Manuscript Splitter

**→ https://ismasa.github.io/manuscript-splitter/**

Turn one Word manuscript into the files a journal asks for: a title page, a blinded manuscript and the supplement, with line numbers, double spacing, figures and tables placed where the journal wants them, and figures as separate files. Everything runs in your browser; nothing is uploaded.

## What it does

- **Detects the sections** (title, authors, affiliations, abstract, keywords, Introduction … References, statements, supplement), including inline “Abstract:” / “Keywords:” lines. You can correct any section in the list; each part shows which output file it goes into.
- **Real blinding** for double-blind review: author removed from file properties, comments removed, tracked-change authors replaced with “Author”, acknowledgements/funding/contributions moved to the title page. A blinding check lists author names still in the text (usually self-citations).
- **24 journal presets** (Biological Invasions, BioInvasions Records, Management of Biological Invasions, NeoBiota, Ecology Letters, Ecology, Ecosphere, Ecography, Global Change Biology, J. Animal Ecology, J. Applied Ecology, J. Ecology, Methods in Ecology and Evolution, Oikos, Diversity and Distributions, Global Ecology and Biogeography, J. Biogeography, Aquatic Conservation, Freshwater Biology, Hydrobiologia, Biological Conservation, Conservation Biology, Ecological Indicators, Science of the Total Environment). A preset sets the submission type and formatting and checks words (using each journal’s own counting rule), abstract, keywords, figures/tables and highlights against the author guidelines (checked December 2026; always confirm with the linked guidelines).
- **Formatting:** continuous line numbers, double spacing, figures kept / moved to the end / captions only, tables kept / at the end / in a separate file.
- **Keeps your formatting:** styles, equations, footnotes, headers and footers, images. The tool copies your document’s own XML instead of retyping it.

## Run locally

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

No build step. `vendor/jszip.min.js` (JSZip 3.10.1, MIT) reads and writes .docx files.
