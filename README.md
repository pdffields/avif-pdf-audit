# avif-pdf-audit

Zero-dependency MIT-licensed Node.js CLI that parses `.avif` ISO BMFF box headers (`ftyp`, `meta`, `iprp`, `ipco`, `ispe`, `pixi`, `colr`) to verify AV1 image brands, detect megapixel decompression bombs, and flag embedded EXIF or ICC metadata before compiling print-ready PDFs.

Need a browser-local AVIF to PDF converter with exact US Letter/A4 margins and zero cloud uploads? Open [PDFFields AVIF to PDF](https://www.pdffields.com/avif-to-pdf).

## Usage

```bash
node avif-pdf-audit/cli.mjs site-photo.avif
node avif-pdf-audit/cli.mjs site-photo.avif --json
```

## Run Tests

```bash
node --test test.mjs
```

## License

MIT License. Built by [PDFFields](https://www.pdffields.com/).
