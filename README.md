[日本語のREADMEはこちら](./README.ja.md)

# DofuPDF

**Privacy-first PDF tools for the Japanese market that run entirely in your browser.** Process confidential PDFs (password protection, true redaction & metadata wipe, electronic Japanese hanko seals, e-invoice renaming, pre-submit checks, compression, merging, and more) without your files ever leaving your device. All 14 single-file tools and batch processing up to 3 files are free; larger batches (4–50 files) and local preset saving require a one-time Pro license.

Live site: <https://dofupdf.com> (Japanese-language interface, targeted at users in Japan)

## What makes it different

- **No Uploads** — PDF processing runs locally in your browser (WebAssembly / Web Workers). Your files never leave your device.
- **No Sign-Up** — no account or email address required to use the free tier.
- **Free for individual files & small batches** — all 14 single-file tools and batches up to 3 files are free with no watermarks. Batch processing for 4–50 files and local preset saving require DofuPDF Pro (one-time purchase).

Don't take our word for it: disconnect from the internet after a page loads and the tools still work; watch the Network tab in DevTools and see zero file uploads; audit the source code — it's open source (AGPL-3.0).

## Tools (14 live)

### Security & Redaction
- **Protect PDF** (`/protect-pdf/`) — AES-256 encryption with printing / copying / editing permissions (batch mode + permission presets)
- **Unlock PDF** (`/unlock-pdf/`) — remove password protection from PDFs you own (batch unlock + batch password change)
- **Redact PDF** (`/redact-pdf/`) — drag-to-redact pages by rasterizing them so underlying text/vectors cannot be copied or AI-extracted, plus `/Info` & XMP metadata stripping (single + batch sanitize)

### Accounting & Submission
- **Invoice Rename** (`/invoice-rename/`) — extract transaction date & amount locally (with OCR fallback) and rename to `YYYYMMDD_金額_取引先` + `index.csv` (free preview, up to 3 exports free / 50 with Pro)
- **Pre-submit Check** (`/pdf-check/`) — inspect size, pages, PDF version, encryption, form fields, and blank pages against immigration, e-Tax, email, or custom rules
- **Receipt Sheet** (`/receipt-sheet/`) — lay out multiple electronic receipt PDFs onto a single A4 page with binding margin and cut guides
- **Compress PDF** (`/compress-pdf/`) — Ghostscript WASM compression in 3 levels (single + batch mode)

### Stamp & Sign
- **Hanko PDF** (`/hanko-pdf/`) — generate transparent Japanese seals locally (丸印・データ印・角印) or upload an image to stamp cross-page seam seals (契印・割り印) and chain seals
- **Sign PDF** (`/sign-pdf/`) — draw, generate an electronic hanko stamp, or upload a signature image and place it on any page

### Organize & Convert
- **Merge PDF** (`/merge-pdf/`) — combine multiple PDFs in custom order
- **Split PDF** (`/split-pdf/`) — extract ranges, split every N pages, or burst into single pages
- **Organize PDF** (`/organize-pdf/`) — drag-and-drop page reordering, rotation, and deletion
- **JPG to PDF** (`/jpg-to-pdf/`) — convert JPG/PNG images to A4 PDF (EXIF orientation aware)
- **HEIC to PDF** (`/heic-to-pdf/`) — decode iPhone HEIC photos locally with `heic-to/csp` into A4 PDF

Plus the **PDFパスワード hub** at [/pdf-password/](https://dofupdf.com/pdf-password/) linking all password tools and guides.

### DofuPDF Pro

One-time purchase (**¥4,980 including tax**, no subscription), sold through **Dodo Payments**. After checkout, Dodo emails a license key that the customer activates on `/pricing/` (cross-tab sync unlocks open tool tabs immediately):

- Batch protect, unlock, and password change (**4–50 files/run**, naming rules + `log.csv`)
- Batch PDF compress (**4–50 files/run**, size reduction stats + `log.csv`)
- Invoice rename Pro (**4–50 files/run** ZIP export; extraction preview is free for 4+)
- Batch metadata wipe / full-page raster sanitize (**4–50 files/run**, naming rules + `log.csv`)
- Local `localStorage` presets (up to **5** electronic seals, **10** invoice vendor/template presets, **5** protect permission presets)
- License key valid on up to **3 devices**

Activation calls the site's minimal Worker proxy (`/api/license/*`) to Dodo's public license endpoints. Only the license key and an anonymous device ID (kept on our Worker / KV) travel during activation/validation; PDF files and passwords never touch the network.

### Retired tools

13 additional tools (rotate, remove-pages, extract-pages, reorder-pages, docx/xlsx/pdf-to-markdown, extract-images, pdf-to-jpg, watermark, page-numbers, qr-code, ocr-pdf) and 10 guides remain retired with HTTP `410 Gone`. Their route source is preserved in `src/offline-pages/` and `src/worker/index.js` is the single source of truth for the retired URL list (23 URLs).

## Tech stack

- **Next.js 15** (App Router, `output: 'export'` static export to `out/`) + **React 19** + **TypeScript** (strict)
- **Tailwind CSS 3.4** — no UI framework, system font stack
- Hand-rolled lightweight i18n (no next-intl): **Japanese-only** — `ja` is both the single and default locale, served at the root path with no prefix
- PDF / OCR / image engines: `@cantoo/pdf-lib` (dynamically imported), `pdfjs-dist` v6, `@jspawn/ghostscript-wasm` + `@jspawn/qpdf-wasm` (Web Workers), `tesseract.js` (`eng+jpn`), `heic-to/csp` (LGPL-3.0), `jszip`, `@dnd-kit`
- **Cloudflare Workers Static Assets** + a small site Worker (`src/worker/index.js`): answers 410 for 23 retired URLs and proxies the Dodo Payments license API (`/api/license/activate|status|deactivate`) backed by `LICENSE_KV`
- No file-processing backend: PDFs are processed in the browser; the only server-side state is hashed license activations

## Local development

```bash
npm install          # install dependencies (+ copy wasm/OCR assets into public/)
npm run dev          # dev server on http://localhost:3000
npm run build        # static export to out/
npm run lint         # ESLint (next/core-web-vitals)
npm run type-check   # tsc --noEmit
npm run check:lang   # Japanese copy language gate (no foreign tokens leaking in)
npm run check:copy   # copy baseline guard (scripts/copy-baseline.json)
```

For local DEMO E2E, set `ALLOW_DEMO=true` in `.dev.vars` and run `npx wrangler dev`; the demo key is `DEMO-PRO-0000-0000` (response header `X-License-Mode: demo`). Never enable it in production.

## Deployment (Cloudflare Workers Static Assets)

- **Config:** `wrangler.jsonc` (assets → `./out`, `main: src/worker/index.js`), deploy with `npx wrangler deploy` — or just push to `main`: GitHub integration (Cloudflare Workers Builds) auto-deploys
- ⚠️ **Never delete `wrangler.jsonc`**: without it, Wrangler misdetects a full-stack Next.js app and injects the OpenNext adapter, which always fails for a static export
- ⚠️ **Never delete the search-engine verification files** in `public/`: `BingSiteAuth.xml` (Bing Webmaster auth) and `58395c2f24c9698dc16736b1d5933a51.txt` (IndexNow key; deleting it makes IndexNow submissions 403)
- Cloudflare Dashboard requires only the existing `LICENSE_KV` namespace binding. Dodo's activation, validation, and deactivation endpoints are public, so no API key or Worker secret is needed
- Build-time environment variables (all optional, see `.env.example`):
  - `NEXT_PUBLIC_SITE_URL` — canonical URL used for metadata/sitemap (default `https://dofupdf.com`)
  - `NEXT_PUBLIC_GITHUB_URL` — GitHub link target (default `https://github.com/Jimsnote/dofupdf`)
  - `NEXT_PUBLIC_CF_ANALYTICS_TOKEN` — enables the cookieless Cloudflare Web Analytics beacon
  - `NEXT_PUBLIC_ADSENSE_CLIENT` — enables the AdSense ad component (not currently in use)
- After each deploy: `npm run smoke:live` (live checks: redirects, security headers, cache policy, 404/410s, engines, all 53 sitemap URLs, canonicals, `/pricing/` Dodo link, and safe `/api/license/*` probes). After adding/changing pages: `npm run indexnow` (full submit needs `npm run build` first; Google does not participate in IndexNow — use GSC's indexing request)
- `public/_headers` sets a strict CSP (`connect-src 'self' blob:`); `public/_redirects` 301-redirects legacy language-prefixed URLs to the root; `public/sw.js` + `public/manifest.webmanifest` make the site installable and offline-capable

## Project structure

```
src/
├── app/(ja)/               # live pages (root path, Japanese): home, 14 tool pages,
│                           # pdf-password hub, pricing, tokushoho (commerce-law page),
│                           # about/faq/privacy/terms, tools/guides/compare indexes
├── offline-pages/          # 13 retired tool routes (not compiled, not generated; kept for restore)
├── worker/index.js         # site Worker (wrangler main): 410 for 23 retired URLs + Dodo license API
├── app/sitemap.ts          # derived from live tools/guides in lib (53 URLs, explicit CONTENT_DATES)
├── app/robots.ts           # allow all + explicit AI-crawler rules
├── components/
│   ├── layout/             # Header, Footer (with contact email), SiteShell, ServiceWorkerRegister
│   ├── pages/              # shared page bodies (PricingPage, LicenseCard, etc.) + ToolPageScaffold
│   ├── tools/              # ToolShell, ProGateBanner, HankoStampGenerator, Batch*Tool, etc.
│   ├── seo/                # JsonLd, FactSummary (canonical GEO summary)
│   └── ads/                # AdBanner (AdSense placeholder, off unless configured)
├── i18n/
│   ├── config.ts           # locales = ['ja'], defaultLocale, isLocale()
│   ├── get-dictionary.ts
│   └── locales/ja.ts       # the only dictionary — defines the Dictionary type contract
├── lib/
│   ├── site.ts / seo.ts    # SITE_NAME / SITE_URL / GITHUB_URL / CONTACT_EMAIL / metadata helpers
│   ├── tools.ts            # tool registry (14 live + 13 offline, category & status flags)
│   ├── license.ts          # Pro license client state (localStorage, cross-tab sync, 7-day cache)
│   ├── presets.ts          # localStorage presets (seals/invoices/protect)
│   ├── guides/             # guide content system (25 live guides; 10 retired kept unregistered)
│   ├── compare/            # 3 competitor comparison pages (ilovepdf / smallpdf / sejda)
│   └── pdf/                # pure processing layer (redact, hanko-stamp, check, protect, etc.)
└── workers/                # Web Workers for heavy wasm engines (qpdf / ghostscript)
public/
├── llms.txt                # site summary for LLM crawlers (14 tools, 25 guides)
├── logo.svg                # tofu-themed brand mark (also src/app/icon.svg)
└── icons/                  # PWA icons generated from logo.svg by scripts/generate-pwa-icons.mjs
```

## Contributing

Issues and pull requests are welcome on GitHub: <https://github.com/Jimsnote/dofupdf>

## License

DofuPDF is free software licensed under the **GNU Affero General Public License v3.0** (AGPL-3.0). See [LICENSE](./LICENSE).
