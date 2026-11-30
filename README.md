# Marksage

[![CI](https://github.com/PabloFLPs/Marksage/actions/workflows/ci.yml/badge.svg)](https://github.com/PabloFLPs/Marksage/actions/workflows/ci.yml)

**The Markdown editor that notices.** A local-first Markdown editor whose assistant, Smart Assist, suggests fixes
as you write: rules, plus two small AI models trained for it if you turn them on, all running in your browser. Your
files never leave it.

**Try it: [marksage.vercel.app](https://marksage.vercel.app)** — *Try it on a sample document* on the start screen
is a one-minute tour of Smart Assist.

![Marksage suggesting a language for a code block](https://marksage.vercel.app/og-image.png)

- **Local-first.** No backend, no accounts, no analytics: documents and settings stay in your browser, each one
  listed in About → Privacy & storage and removable with one click.
- **Its own small models, measured honestly.** Two 385 KB models trained in this repo — code-block language and
  section types — used only where they get clearly more answers right than the rules on repositories they never saw: about
  twice the right code-language suggestions at about the same precision, on three held-out sets.
- **What didn't ship is documented too.** Models for structure hints, paste types and a v3 code model were trained,
  judged against a bar written down before the run, and left out — with the numbers.

Built with AI assistance (Claude) for implementation and review. The architecture, the measurement bars and the calls
on the models that didn't ship are mine.

**Read more:** [the story](https://marksage.vercel.app/#story) — the decisions and models with their numbers ·
[How Smart Assist works](docs/SMART-ASSIST.md) · [How the models work](docs/MODELS.md) · [Training pipeline](training/README.md) · [Roadmap](ROADMAP.md)

## Features

- **Preview-first** rendering with GFM (tables, task lists, strikethrough, autolinks)
- **Open** via file picker, drag & drop, or paste, or **start writing** from the start screen — Markdown files
  only: `.md`, `.markdown`, `.mdx` (JSX shows as text), `.mdown`, `.mkd`, `.mkdn`, `.mdwn`; plain `.txt` and
  binary files are refused. If the browser won't let "Paste Markdown" read the clipboard, a new document opens
  ready to paste into. **Live split editor** with a resizable divider and **synced scrolling** (preview and
  editor stay on the same passage); start/end buttons on long documents
- **Fast on long documents** — the preview follows the text at low priority and renders in pieces split at
  headings, so a keystroke re-renders only the piece it's in (same HTML as one parse). On a 270 KB, 400-section file typing went from ~400 ms to ~20 ms extra per key;
  opening the editor on a 600-line, 35 KB document went from a ~190 ms stall and a stuttering slide to ~70 ms
- **Smart Assist** (local, on by default in Rules mode; one click to turn off): code-fence language, smart paste (CSV/TSV/aligned text → table,
  lists, JSON/code → fenced block), structure hints (`**Title**` → heading, `-item` / `• item` → list,
  `[text] (url)` → link…), per-section readability dots. Suggest-only: `Tab` accepts, `Esc` dismisses, undo
  still works. Two modes: **Rules** (instant, no download) and **Rules + AI** — Marksage's own tiny models
  where they get clearly more right than the rules (385 KB each, ~0.1 ms per decision, trained in this repo), downloaded once after
  a notice:

  | Question | Rules | Rules + AI |
  |---|---|---|
  | Code-block language | rules | AI model, or the rules when the model agrees or they're ≥ 99% sure |
  | Smart paste | rules | rules (a pasted code block's language: as above) |
  | Structure hints | rules | rules |
  | Readability | rules | rules |
  | Outline section types | rules (from the heading) | rules (from the heading), then the section AI model |

  Models for structure hints and paste types were trained too and didn't do clearly better than the rules on
  real text ([docs/MODELS.md](docs/MODELS.md) §8).
- **Outline panel** — every section with its type (setup, reference, explanation…) and key sentence. Its
  **Document** tab shows what the file looks like, reading time, readability, tone signals and things worth a
  look (heading jumps, untagged code, images without alt text…). Its **Suggestions** tab lists every fix Smart
  Assist would offer in the document (click → it opens in the editor)
- **Review notes** — reviewing a document an AI wrote? Leave notes on its sections, lines or any selected text
  (the Outline's **+**, a heading's **Note**, the editor's gutter, `⌘/Ctrl ⌥ M`), then **Copy for AI**: one precise
  request for the AI chat. Paste its reply back to accept or reject each change, grouped by the note it answers;
  applied as one undo step. Kept in the browser, never in the file
- **Code blocks** with syntax colors (~30 languages, loaded only when needed) and a copy button
- **Mermaid diagrams** — a ` ```mermaid ` block is drawn as its diagram (Mermaid loads the first time a document has
  one, ~650 KB), with a Diagram / Code switch; a diagram with a mistake shows its code and Mermaid's reason
- **Recent documents** — up to 15, kept in this browser, searchable (`⌘/Ctrl ⇧ H`); in the menu, `1`–`9` open one
- **Close document** — the ✕ next to its name (phone: the ••• menu); the document stays in Recent
- **Privacy & storage** — no cookies, accounts or tracking; everything stored is listed on the About page
  (linked from the start screen, `#privacy`), who runs the site, and removable with one click
- **Rename** by clicking the name in the header; **Export** asks for the file name first (the document's name, or
  one from its first heading) and keeps it; **Save as PDF** there (or `⌘/Ctrl P`) prints the rendered document
  alone — in the app's theme, paginated, code highlighting included
- **Document bar** above every rendered document — its type (README, technical docs…, from the Document tab) or
  its name, **Copy Markdown**, and one icon per Outline tab (Outline, Document, Suggestions): a click opens the panel
  there, a second one closes it; while the bar is on screen, the header's Outline button steps aside
- **Line numbers** in the editor (they follow wrapped lines)
- **Autosave** (also on reload, tab close or app switch), export `.md` (with the opened file's CRLF and
  BOM), copy Markdown; the footer shows lines, words, characters and file size
- **English and Português (BR)** — auto-detected, switchable on the About page, remembered
- **Command palette** (`⌘/Ctrl K`) — every action of the current screen and the recent documents, searchable in
  English or Portuguese, with or without accents, typos forgiven; the best match comes first. Filler words (*the*,
  *from*, *please*, *de*, *para*…) don't have to match. Its **Format** group
  turns the selected lines into a list, a quote, a table or a code block. It also moves a heading one level up or
  down, or removes bold, italic and links. Lists, headings and quotes need only the caret's line. Each change is one
  step: **Undo** on the notice that follows, or ⌘Z.
- **Two tabs, one document** — an idle tab follows the other's saves; when both changed it, a bar asks which to
  keep; Recent keeps every tab's documents
- **Images from the web** load only when you allow it (About → Privacy & storage); until then a placeholder, and
  never a referrer
- **The story** (`#story`) — the architecture decisions and the models, in date order, with their numbers; ends
  with the source and the author
- **Appearance** — app icon + accent palette (Classic, Mono, Line, Sunset), light/dark theme (a first visit is
  light with Classic; a chosen dark theme shows from the first paint, no flash),
  macOS or Windows keyboard-shortcut labels
- **Sample document** — a small made-up README with slips left in on purpose: a one-minute tour of every
  Smart Assist feature (code languages, structure hints, smart paste, readability, the Outline's three tabs,
  and what Rules + AI adds), from the start screen and About
- **About page** (`#about`) documenting every feature, and two technical
  pages: how Smart Assist works (`#smart-assist`) and how the two models work (`#models`) — loaded on demand,
  only in the current language, prefetched while About is open; a failed download shows *Try again* instead of
  a blank page. Back always returns to the page you came from. The docs are read-only (the header says so instead
  of offering Edit) and have a **Copy Markdown** button; About and the docs hide the open document's actions
- Fluid, fast animations; all disabled under `prefers-reduced-motion`

## Shortcuts

| Keys | Action |
|---|---|
| `⌘/Ctrl K` | Command palette — every action and recent document, searchable (either language, typos forgiven) |
| `⌘/Ctrl S` | Export — opens the name field; again (or `Enter`) downloads |
| `⌘/Ctrl P` | Print or save as PDF (the browser's own print) — the rendered document alone, in the app's theme |
| `⌘/Ctrl O` | Open file \* |
| `⌘/Ctrl ⇧ C` | Copy Markdown \* |
| `⌘/Ctrl ⇧ H` | Recent documents \* |
| `Tab` / `Esc` | Accept / dismiss a suggestion |

\* A browser may keep these keys for itself (Opera opens its assistant on `⌘O`); `⌘/Ctrl K` always works. There's
no shortcut for New: Chrome, Edge and Opera never pass `⌘/Ctrl N` to a page.

## Development

```bash
npm install
npm run dev          # dev server
npm test             # unit tests (Vitest, tests/unit): logic, hooks, components and the app in happy-dom
npm run test:coverage  # the same, with line coverage (CI fails under 50%)
npm run test:e2e     # end-to-end tests (Playwright, tests/e2e), incl. an axe accessibility scan (WCAG 2.1 AA)
                     # of every screen, light and dark, and a typing benchmark on a 400-section document
                     # — once before: npx playwright install chromium
                     # CROSS_BROWSER=1 adds WebKit (desktop + iPhone) and Firefox (install them: webkit firefox)
npm run build        # type-check + production build
npm run size         # first-load JS / CSS against their gzip budgets (after a build): the start screen's
                     # script only — the document view is its own chunk
npm run lint         # oxlint
npm run eval:assist  # Smart Assist fixture evaluation (Node ≥ 22.6)
npm run check:docs   # this README, the docs pages and the sample, checked by Marksage's own features
```

The data pipeline and trainers for Smart Assist's own models live in [`training/`](training/README.md).
[`examples/marksage-models.mjs`](examples/marksage-models.mjs) runs both models outside the app (no
dependencies; the model cards are in `docs/MODELS.md` §7).

### Link previews

Shared links show a preview card (`public/og-image.png`, 1200×630) on WhatsApp, Slack, Discord, X, etc. It's
rendered from [`scripts/og-image.html`](scripts/og-image.html) (the commands are at its top); a light variant,
`public/og-image-light.png`, is kept ready — point the `og:image` / `twitter:image` tags at it to switch.
The Open Graph spec asks for absolute URLs, so set your deployed URL before building (automatic on Vercel):

```bash
cp .env.example .env   # then edit VITE_SITE_URL, or set it in your host's env vars
```

Stack: React 19 + TypeScript + Vite + Tailwind CSS 4, `react-markdown` + `remark-gfm`, `lucide-react`,
`refractor` (Prism grammars, lazy) and `mermaid` (documents' and docs' diagrams, lazy).
See [AGENTS.md](AGENTS.md) for architecture and conventions. The Smart Assist technical documentation
(heuristics, Marksage's own models, evaluation) is [docs/SMART-ASSIST.md](docs/SMART-ASSIST.md), and
[docs/MODELS.md](docs/MODELS.md) explains the models from zero (model cards, version history). The model pipeline
is in [training/](training/README.md), what's next in [ROADMAP.md](ROADMAP.md), and the design notes and timeline
in [the Implementation Context](IMPLEMENTATION-CONTEXT.md).

## Versioning

Marksage's version is computed from its git history by `scripts/version.ts` — `feat` commits raise the minor,
`fix` / `perf` the patch, and the majors mark the product's three generations (1 the previewer, 2 Smart Assist, 3
its own models). Every version and the commit that made it: [`CHANGELOG.md`](CHANGELOG.md) (versions before 3.33.3
were assigned retroactively on 2026-10-30 with the same rule). `npm run version:check` verifies it. Releases are git
tags, made by CI once it passes: a commit marks one with a `Release: <what it is>` trailer.

## License

Copyright (C) 2026 PabloFLPs.

Marksage — the app, the training code and the model files — is free software under the
[GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). You can use, study, change and share it;
if you distribute it, or run a modified version for others over a network, you must offer your source under
the same license.
