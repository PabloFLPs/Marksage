# AGENTS.md — Marksage

Guidance for AI coding agents (and humans) working on this repo.

## Product rules (non-negotiable)
- **Local-first.** No backend, no network calls with user content, no analytics. Persist only to `localStorage`.
- **Minimal UI, fluid motion.** New UI must animate in *and* out, fast (enter 160–260 ms, exit 120–220 ms).
- **Suggest, never auto-apply.** Smart Assist only proposes edits; the user accepts (Tab) or dismisses (Esc).
  A command palette command is an explicit order from the user — also when Enter runs the intent model's
  preselected suggestion (ROADMAP §0.3) — not Smart Assist applying anything on its own.
- **Assist Off = original behavior.** With Smart Assist off, the editor must behave exactly as without it.

## Map
```
src/
  App.tsx                 composes the screen (about / empty / edit / preview) from the hooks below and holds the
                          document actions (open, new, paste, export, copy, close, the sample); the layout is its JSX
  components/
    DocumentView.tsx      everything while a document is open (preview, editor, Smart Assist, Outline, doc bar) — its
                          own chunk, kept out of the start screen's script (`lib/documentView.ts`: prefetched after the
                          first paint; with a stored document index.html preloads it and main.tsx renders once it's
                          here). Mounted on About too (renders nothing) so Smart Assist keeps its state. Anything only
                          a document needs goes here, not in App — `npm run size` (≤ 110 KB gzip) will say so.
    Header.tsx            toolbar; conditional items wrapped in <CollapseX>
    DocName.tsx           the document name in the header — click to rename (lib/file.ts `normalizeFilename`);
                          `RenameSheet` = the phone version, from MoreMenu's "Rename…" (the header has no room for the name)
    ExportMenu.tsx        Export button + "Export as" panel; ⌘/Ctrl S opens it (state in App), again downloads;
                          "Save as PDF" there = the print dialog on the rendered document (lib/printCopy.ts)
    DocBar.tsx            the bar above every rendered document and the docs pages: type (useDocKind → Document tab's
                          `computeDocStats().kind`, after typing settles) or name, Copy Markdown, one icon per panel tab
                          (`tabs` / `openTab` / `onTab`: open there, or close when that tab shows; the type = Document);
                          container queries. App watches it (IntersectionObserver): on screen → the header's Outline hides
    MarkdownEditor.tsx    textarea + line numbers (a hidden mirror wraps like the textarea; numbers in the gutter; pieces of
                          200 lines memoized) — keep the mirror's text classes = the textarea's. The mirror scrolls by a
                          scroll-driven animation (`.editor-lines`, `--scroll-max`; compositor, same frame as the text) —
                          a scroll listener only where unsupported (it trails a frame). Textarea: `overscroll-none`.
                          The caret line (brighter number): read `selectionStart` once per frame — it costs O(text).
                          Sizes (the mirror's width, `--scroll-max`) are read in ResizeObserver callbacks, after the
                          browser's layout — never in layout effects, where each read forced a layout of the whole screen.
                          The mirror's width is the textarea's content box + padding, to the fraction of a pixel (also for
                          `editorLineTops`, via `textBoxWidth`) — never `clientWidth`, which rounds: with a classic scrollbar
                          at a page zoom the numbers drifted rows off their lines (`tests/e2e/line-numbers.spec.ts`).
    EmptyState.tsx        start screen (<main>, the page's h1): tagline + one line on what Marksage is, the Smart Assist
                          demo (HomeDemo, lazy), Try it on a sample document (lib/sampleDocument), the story link and
                          (returning) the demo's toggle, one above the other,
                          Open / Paste / Start writing (one above the other, in the dashed drop box), Privacy link,
                          Recent — one column, always in this order, on two widths: boxes (pitch, demo, drop box,
                          Recent) max-w-xl, so the pitch takes 3 lines; filled buttons (the sample, Open / Paste / Start
                          writing) max-w-xs, the drop box p-4 on phones and the sample inset like it, so they match at any width. First visit
                          (Recent empty): the demo plays; returning: it's behind "See Smart Assist in action", so
                          Open / Paste and Recent come up first
    HomeDemo.tsx          the start screen's demo: three scenes (CSV → table; Assist → Rules + AI, its download notice shown
                          on purpose; an unlabeled fence gets "ts" ✦) played with the real SuggestionBar and AssistToggle's
                          parts (AssistButtonFace / AssistOption / AssistNotice, `assistParts.ts`) — a script of frames, no
                          settings or storage touched. Directed like a product film: a headline per scene, a camera
                          (`shot`: zoom on a target, fitted so it's never cropped — below 1 on a phone for the notice),
                          touches as iOS's "show touches" (`.demo-tap`: land, press — the control too, `.demo-pressed` —,
                          ripple, gone; nothing travels between taps), the edit menu's "Paste" callout, lines that arrive
                          one by one, one easing (iOS's sheet curve); on the text the header leaves the frame, on the
                          Assist button the document fades out, under the menu it dims. Scene buttons (found in the
                          script: a new `step` gets one, with `demo.stepN` / `demo.sceneN`) start a scene and fill as it
                          plays (the current label is accent-strong: accent is under 4.5 : 1 on its fill); Replay restarts the current one. `inert` + one sr-only line; plays only on screen;
                          Pause (WCAG 2.2.2); reduced motion = the last frame + Play
    SelectionNote.tsx     review notes: "+ Note" under text selected in the preview (its range → a note on that text)
    ReplyReview.tsx       review notes: the AI's reply, change by change (lazy chunk, jsdiff, its own CSS file)
    PageLoad.tsx          <PageLoading> + <PageLoadBoundary> (Try again / Back) for lazily loaded pages
    motion.tsx            <Presence> (exit animations) and <CollapseX> (toolbar width collapse)
    AboutPage.tsx         feature docs + Appearance (app icon, key style) — keep in sync with features
    StoryPage.tsx         #story: the architecture decisions and models as a timeline (showcase, not docs); content in
                          lib/storyContent.<lang>.ts, lazily loaded — neutral voice, date order, numbers = MODELS / training
    CommandPalette.tsx    ⌘/Ctrl + K: every action of the current screen + recent documents, ranked by a `Matcher` (default
                          `commands/fuzzyMatcher.ts`: either language's name, search words, accents, typos; best first,
                          each group's rows kept together);
                          the commands are defined once in `commands/registry.ts` (id, message keys, search words, `when`, `run`),
                          listed by `hooks/usePaletteCommands.tsx` (+ recent documents). Rules + AI from it opens the Assist menu on the notice
                          (`assistNoticeRequest`) until the notice was seen — never skip it. Each opening resets the query
                          while rendering, not in an effect: an effect showed the last query for a frame and could erase
                          what was typed before it ran (Enter then ran New document — Implementation Context §50).
    MermaidView.tsx       Mermaid, lazily imported, one drawing at a time, drawings cached by theme + source: `MermaidView`
                          (the docs' DocDiagram) and `MermaidBlock` — a document's ```mermaid block (MarkdownPreview's `pre`):
                          drawn when near the screen (its observer's root = the preview's `.scroll-area`, or the margin
                          never applies), a skeleton until drawn, then a fade; Diagram / Code switch; a parse error shows the code + Mermaid's reason
    HistoryMenu/HistoryList (the menu numbers the first 9 other documents — 1–9 open them while the search is empty;
                          `numberedEntries` in lib/history), SuggestionBar, AssistToggle, AppIconPicker, SplitPanes, Markdown*
  commands/registry.ts    every palette command, once: id (stable — tests and the future intent model use it), title as a
                          message key, EN + PT search words, `when(ctx)`, `run(ctx, actions)` (App's handlers), `destructive`,
                          `needsSelection`. Header and menus still call App's handlers directly (onto `run` later — ROADMAP §0.3)
  commands/edits.ts       the palette's Markdown edits, pure (text + selection → one replacement or null), by name in `EDITS`:
                          the registry names them only (type import) and App `import()`s them on use, so they ride the
                          editor's chunk, not the first load. Applied with `lib/editorText.ts` `insertInEditor` (one
                          `insertText` = one ⌘Z; Smart Assist's accept uses it too). App owns the editor's ref (`editorRef`,
                          passed to DocumentView); the palette reads the selection when it opens (`hasSelection`). After an
                          edit, a "Done · Undo" notice (`showNotice(text, action)`): Undo = `execCommand('undo')`, only when
                          `insertInEditor` made a native step and the text is still the edit's result; otherwise "Press ⌘Z"
  assist/                 Smart Assist — see "Smart Assist" below (model/ = own models: features + inference; sections.ts / outline.ts = Outline)
  hooks/                  useMarkdownFile (doc + history), useTheme, useAppIcon, useKeyStyle, useMediaQuery;
                          App's parts: useInfoPages (#about… navigation, Back, tab title, lazy docs/story pages),
                          useViewMode (preview / editor + its exit animation), useOutlinePanel (open, tab, doc-bar icons),
                          useGlobalInput (shortcuts ⌘K O S ⇧C — no ⌘N, Chrome, Edge and Opera never pass it to a page —,
                          drop, paste outside the editor, Esc on info pages), useTypeToEdit (typing in the preview opens
                          the editor), usePaletteCommands (the ⌘K list)
  lib/                    storage, history, appIcons (icons + accent), keyStyle, file, sampleDocument,
                          chunks (long-document preview pieces), docsContent(.en/.pt-BR) (docs pages per language), docStats (footer counts)
  index.css               theme tokens, accent palettes ([data-accent]), markdown styles, motion keyframes
scripts/eval-assist.ts    fixture evaluation for Smart Assist
scripts/check-docs.ts     Marksage's own documents and the sample, checked by Marksage's features
training/                 Own models' pipeline (collect → split → train; build-sections → train-sections; tried, not shipped: structure, pastes, link text;
                          intent/ = the palette's intent model: build → eval-fuzzy, Pablo's frozen test set); clones/train data gitignored.
                          `commands/registry.ts` and `lib/i18n.ts` import with `.ts` so these node scripts can load them
```

## Conventions
- **Colours:** use theme tokens (`accent`, `accent-strong`, `dark-accent`, …), never raw Tailwind hues —
  accents are re-themed per app icon via `:root[data-accent=…]` in `index.css` (+ the pre-paint script in `index.html`).
  Theme: a first visit is light (not the system setting — Pablo's call); `marksage:theme` = `dark` makes the pre-paint
  script add the app's own `dark` class (and a dark page background) before anything renders — keep `useTheme` and
  that script on the same rule.
- **Motion:** use the `anim-*` classes in `index.css`; wrap anything that unmounts in `<Presence>` (or
  `<CollapseX>` in the header). Presence wrappers must carry the positioning classes (`fixed`/`absolute`)
  because the animated wrapper becomes the containing block. Everything must respect `prefers-reduced-motion`.
- **Buttons:** header buttons lift on hover automatically (`header button:hover`); non-button controls use `.press`.
  Touch screens get ≥ 40 px targets (`@media (pointer: coarse)` in `index.css`): header buttons, tabs, `.code-copy`,
  the diagram switch and anything with `.tap` — add `.tap` to small tappable controls.
- **i18n:** every user-facing string goes through `useI18n().t(key)`; add keys to `src/lib/locales/en.ts` (source) and `pt-BR.ts` — except review notes' strings, in `notes.en.ts` / `notes.pt-BR.ts` through `useNotesText()` (they load with the document view, not the first page). Long-form copy (About page) uses the `x(en, pt)` helper; the Smart Assist docs exist as `docs/SMART-ASSIST.md` + `.pt-BR.md`.
- **PT-BR voice** (Pablo approved, 2026-11-05 — the rewrite of every PT surface): written as a Brazilian engineer
  would say it, from the meaning, not sentence by sentence. "Você"; the imperative in the UI; short sentences (one
  idea each, ~16 words on average — longer reads "formal" to the Document tab); active voice ("quem lê os arquivos é
  o navegador"); every claim says why; honest hedges; no marketing words; "para", not "pra"; headings are nouns, not
  English "-ing" forms. English stays the source of truth for facts: every number, name, unit and claim identical,
  in PT-BR number format (0,1 ms; 1.215; 1,7–2,2×). Glossary — EN → PT-BR (UI labels as the docs must name them):
  Outline / Document / Suggestions → **Estrutura / Documento / Sugestões**; Rules · Rules + AI · Off → **Regras ·
  Regras + IA · Desligado**; heuristics → **regras heurísticas** (then "regras"); engine → **engine** ("a engine");
  smart paste → **copia & cola inteligente** (paste types → **tipos de conteúdo colado**); structure hints → **dicas de formatação**; held-out set → **conjunto
  de teste**; dev set → **conjunto de desenvolvimento** (never "dev" alone); training → **treinamento** (never "treino"); bar (to ship) → **critério de aprovação** (never "régua"); confidence gate → **filtro de confiança**; key
  sentence → **frase-chave**; section types → **tipos de seção**; Worth a look → **Vale conferir**; untagged code
  block → **bloco de código sem linguagem**; fence backticks → **crases**; Live editor → **Escrita em tempo
  real**; Not done → **Pendente**; model card → **ficha técnica (model card)**; open-weight → **open weight**;
  tiny / small model → **pequeno modelo**, the adjective first ("dois pequenos modelos de IA", "um pequeno modelo treinado para…"; Pablo, 2026-11-09, reversing "modelo pequeno"; never "minúsculo"); "dar tipo a" → **classificar**; feature (product) → **recurso**, named the first
  time. Stays in English: build, commit, deploy (the Deployment section type is "Deploy"), changelog (also the
  section type), bundle, chunk, cache, dataset, prompt, token, pipeline, README, roadmap, issue, pull request,
  hash, slot, softmax, local-first, BYOK, app, link, download / upload; "feature" only as the ML term, next to
  "sinal" (feature → **sinal**, never "pista" or "sugestão": Sugestões is the tab).
- **Storage keys:** `marksage:{doc,history,split,theme,assist,app-icon,key-style,lang,model-notice,outline,remote-images}`, plus the Cache API store `marksage-models-v1` (Rules + AI mode's model files: `lang-v2.bin`, and `sections-v2.bin` once the Outline is opened in that mode) — wrap every access in try/catch.
- **Privacy:** everything stored must be needed by a feature the user chose (no cookies, analytics or third-party requests).
  Images from other websites load only with "Load images from the web" on (`lib/remoteImages.ts`, About → Privacy;
  off shows a placeholder + a bar linking there) and never send a referrer. Any new key or download must be listed in About → Privacy & storage (EN + PT-BR) and be removed by "Delete all Marksage data" (`deleteAllLocalData`). (Renamed from `markdown-preview:*`; `index.html` migrates old keys once on load.)
- **Security headers:** the built page carries a Content-Security-Policy as a `<meta>` (`marksage-csp` in
  `vite.config.ts`: `default-src 'self'`, inline scripts by hash computed at build, images from the web allowed for
  the opt-in setting) plus `vercel.json`'s headers (`frame-ancestors 'none'`, `nosniff`, `no-referrer`, a
  Permissions-Policy that turns off camera, microphone, geolocation, payment and USB — a speech feature would need
  the microphone back). `vite preview` sends the same headers; `tests/e2e/security.spec.ts` fails on any violation.
  A new third-party request, worker or embed needs the policy changed in the same commit.
- **Scroll sync:** preview blocks carry `data-line` (rehype plugin in `lib/scrollSync.ts`); the editor side is measured with a hidden mirror. Keep `rehypeSourceLines` on the preview.
  The preview renders after the editor (deferred): `useScrollSync` re-syncs when the preview's content resizes while
  the editor is the driver (a paste, typing at the end).
- **Focus:** call `focus({ preventScroll: true })` — plain focus during slide animations shifts the layout.
  Header menus and panels (Export, Assist, Recent) use `useReturnFocus(open, rootRef)`: closing with focus inside (Esc,
  a choice, a download) returns it to the editor when it's on screen, else to the menu's button (always the button on
  touch screens — the editor would pop up the keyboard). The editor textarea carries `data-editor`.
- **Files:** `lib/file.ts` `ACCEPTED_EXTENSIONS` — Markdown only (`.md .markdown .mdx .mdown .mkd .mkdn .mdwn`);
  `.txt` is refused on purpose; `looksBinary` refuses renamed binaries. Keep `error.notMarkdown` listing the same set.
  Text is LF inside the app (`unixLineEndings` where it comes in). `readFileAsText` also returns the file's `format`
  (CRLF by majority, a byte-order mark), kept on the document, in storage and in Recent; only the `.md` download
  writes it back (`withFileFormat`) — Copy, print and Review notes stay LF, and the Export panel says what's kept.
- **Saving:** `useMarkdownFile` debounces saves (300 ms) and also flushes on `pagehide` / `visibilitychange`; New
  saves the empty document at once. Don't remove either — a reload right after typing used to lose text.
  "Delete all Marksage data" sets `wiped` (`lib/storage.ts`, `isWiped()`) so that flush and any pending save write
  nothing until the reload — any new writer of user content must check it too.
  Tabs: a tab writes the document only when it differs from what it last wrote or read (`persisted`), follows
  another tab's save (`storage` event) when it has no changes of its own, and asks (conflict bar) when both do.
  Recent (`lib/history.ts`) is shared the same way: every change applies to what storage holds *now*, never the
  tab's own copy (a stale copy written over the key dropped the other tab's documents), and other tabs' changes
  refresh the menu.
- **Printing / Save as PDF:** Save as PDF and ⌘/Ctrl P print from a hidden iframe (`printDocument` in
  `lib/printCopy.ts`: the page's stylesheets and `<html>` attributes, a copy of the preview in `#print-root`), so the
  page on screen never switches to the print layout (it blinked). The browser's own File → Print falls back to
  the page: `installPrintCopy` copies the rendered preview into `#print-root` on `beforeprint`
  (the document's name as the title) and `@media print` in `index.css` shows only that copy, in the app's theme
  (backgrounds and the page margins printed, so dark prints dark). New app
  chrome needs nothing to stay off paper; controls inside the preview are hidden there by `#print-root button`.
- **Imports inside `src/assist/`** use explicit `.ts` extensions so `node --experimental-strip-types` can run the eval.

## Smart Assist
Full technical documentation: `docs/SMART-ASSIST.md` — also rendered in-app at `#smart-assist` (About → "How it works"), written for curious readers with basic dev knowledge — no repo-only instructions there (commands, file paths, contributing steps belong here). Keep EN + PT-BR in sync when changing heuristics or the model.
Jev (TypeSafe AI) and Laya (Convai Innovations) are named in the docs factually, as plain words — no logos, no
implied endorsement, the affiliation note stays (SMART-ASSIST §1.1).
`docs/MODELS.md` (+ `.pt-BR`, in-app at `#models`, linked from SMART-ASSIST §4 and About) explains both models from zero with real numbers from the shipped files — retraining a model means re-checking its walkthrough numbers, tables, diagrams and model cards (§7).
`examples/marksage-models.mjs` is the standalone runner documented there; keep it in step with `src/assist/model/`
(the eval fails parity otherwise).
- Contract: `DecisionEngine` (`choice` / `score` / `noul`) in `assist/types.ts`. The engine decides; our code edits.
- Modes: Off / Rules / Rules + AI (PT: Desligado / Regras / Regras + IA; stored as `off` / `heuristics` / `model` —
  renamed on 2026-10-29 from Heuristics / Hybrid, stored values unchanged). A first visit (nothing stored) starts in
  Rules (`loadAssistMode`); a stored `off` stays off. "AI" = Marksage's own small models, nothing hosted.
  Which question uses a model in each mode is a table in three places — SMART-ASSIST §1.3 (EN + PT), the About
  page (`ModeTable`) and the README — keep them in sync. A model is used in Rules + AI only where it gets clearly more
  answers right than the rules on a fresh held-out set, at about their precision (the code model: 1.7–2.2× the
  right answers, within 2 points of their precision); structure and paste models were tried on 2026-10-28 and
  didn't (structure: one line more in 227; paste: less precise — training/README.md). Say it that way everywhere.
- `HeuristicEngine` (always available) routes by question id (`assist/questions.ts`) to `assist/heuristics/*`.
- `ModelEngine` (Rules + AI mode; stored value `model`): Marksage's own code-language model (`assist/model/`, weights in `public/models/lang-v2.bin`)
  answers `fence.language` — plus confident heuristic answers the model agrees with, and heuristic answers ≥ 99% sure
  (`RULES_OVERRIDE`, `assist/model/hybrid.ts`); everything else falls back to `HeuristicEngine`. Lazy fetch + Cache API, main thread
  (~0.1 ms/decision). Retrain with `training/` (see its README); a new model must beat the current one on dev,
  then on a held-out set. (The earlier `LayaEngine` worker scaffold was removed on 2026-10-24 — it's in git history.)
- Flow: deterministic pre-filter (`prefilter.ts`) → engine → confidence gate (`passesGate`, 0.8 / 0.2 margin) → suggestion.
- Outline panel (`components/OutlinePanel.tsx`, `assist/useOutline.ts`, `hooks/useOutlineNav.ts`): sections from `assist/sections.ts`
  (shared with `training/build-sections.ts` — change the splitter or heading rules there and rebuild the section data);
  type = heading rule, else (Rules + AI mode) `sections-v2.bin` reading the text, gate 0.8 (badge) / 0.6 ("probably").
  Visual only — it never edits. Heading lines are 0-based; the preview's `data-line` is 1-based.
  `useOutline(text, enabled, useModel, panelOpen)`: items are built whenever a document is on screen (the document
  bar's type needs them), but the section model is fetched only once the panel opens (Privacy text depends on it).
  The hover tint is square and spans the pane in split view (`data-split-pane` on SplitPanes' left pane).
- Review notes (`lib/reviewNotes.ts`, `hooks/useReviewNotes.ts`, `components/ReviewNotes.tsx`, in the Outline tab):
  notes on sections, kept per document in `marksage:notes:<id>` (never in the .md; pruned with their document by
  `pruneNotes` in lib/storage — in the first page, so it doesn't pull Smart Assist's sections code in). Anchor = heading
  path (plain text) + occurrence; a renamed/moved heading is followed when its own text is unique at its level —
  re-anchored only when the outline was built from the current text (`fresh`) — else the note is orphaned (listed
  apart, "Attach to…"). "Copy for AI" = `notesPrompt` (EN / PT-BR instruction, path + lines, optional section text in
  a fence longer than any inside). Palette: `note-add`, `notes-copy`, `notes-show` through App's `notesApi` ref,
  which DocumentView fills. None on read-only documents (no `notes` prop). Options and the tip: `marksage:notes-*`.
  Preview headings: `HeadingNote` (in every h1–h6 of MarkdownPreview) — "+ Note" / the count, from
  `HeadingNotesContext` (DocumentView; counts by heading line, `add` / `open`), so the cached Markdown trees never
  re-render for notes; in pieces, `PieceStartsContext` gives the line. No text inside (CSS `content`): a heading's
  textContent (anchor slugs, tests) stays its own. No context, no button (docs pages, read-only).
  Notes on text (Implementation Context §54; `lib/noteTargets.ts`, `lib/noteHighlights.ts`): `ReviewNote.target` =
  `{ kind: 'selection' | 'line', quote, before, after }` — the quote as read (`plainText`: Markdown stripped,
  whitespace collapsed, each character mapped to its source offset; ≤ 500 chars, 32 of context either side). After
  its section is resolved: found there (best context match) → else the only one in the document → moved
  (re-anchored, saved when `fresh`) → else "Text changed" on its section (`places` null); no section either →
  orphaned. Made from the editor (⌘/Ctrl+Alt+M by `code` — Option+M types "µ" on a Mac; the gutter's "+",
  `GutterNote`; palette `note-selection` / `note-line`) and the preview (`SelectionNote`; `selectionTarget` reads the
  page's text the way `plainText` reads the source — a unit test holds the two equal on a mixed document). Shown:
  line + quote in the Outline (click → `locateNote`), `data-note` dots on the mirror's lines, the preview's text
  underlined with the CSS Custom Highlight API (`note-text`, `note-active`; nothing where unsupported). Their strings
  live in `lib/locales/notes.*.ts` (`useNotesText`, the document view's chunk), not en.ts — the first load had no room;
  the palette's titles stay in en.ts.
  The AI's reply (§55; `lib/aiReply.ts`, `components/ReplyReview.tsx` — its own chunk with jsdiff, and its own CSS:
  `ReplyReview.css` with `@apply`, index.css leaves the file out of Tailwind's scan so the first-load CSS stays under
  16 KB). NotesBar's "Review reply" / palette `notes-reply`: the clipboard's text (not our own prompt, not the
  document) or a paste field → `unwrapReply` (one ```markdown fence, else chatter around it dropped) → full document
  or changed sections (`detectMode`, switchable; `spliceSections` by heading level + text, a noted one first, unknown
  → new section after the previous) → `buildHunks` (line runs, `diffArrays`) → `matchHunks` (a note on text: hunks on
  its lines, else its section; a section note: its section; insertions belong past a section's trailing blanks) →
  groups by note, "Not addressed", "Changes nobody asked for". All start undecided; J / K / A / R; Apply = one
  minimal replacement through App's `runEdit` (the palette edit path: one ⌘Z, "Done · Undo"), refused when the text
  changed meanwhile; notes whose hunks were all accepted get `done` (kept; left out of Copy for AI, the gutter and the
  underline). The reply is never stored.
  `explanation`, `glossary`, `roadmap` are heading-only (`HEADING_ONLY_TYPES`; `SECTION_TYPES` vs `MODEL_SECTION_TYPES`,
  see training/README.md). A new type needs: phrases in `sections.ts`, an icon (`sectionIcons.ts`), EN + PT labels,
  fixtures, the About count, and docs §3/§4.4 + MODELS §7/§8; a model type also a rebuild + retrain + new file version. The docs pages
  show the same panel over their own Markdown (read-only by design: no "open in editor").
  Its Document tab (`components/DocumentTab.tsx`) renders `assist/docStats.ts` (facts, kind, readability, tone signals, flags);
  the active tab is session state only (no storage key). Regression sets: `__fixtures__/headings.json`, `docstats.json`.
- Fixtures: `*.json` = authored regression set, `*.dev.json` = real-world set to tune against, `*.real.json` = held-out real-world set (see `assist/__fixtures__/README.md`). Never tune heuristics against `*.real.json` — tune on dev, then run real once.
- Adding a feature: pre-filter candidates → feature in `assist/features/` returning a `Suggestion` with an
  `expected` guard → fixtures in `assist/__fixtures__/` → extend `scripts/eval-assist.ts` → document it on the About page.

## Navigation (info pages)
- Hashes: `#about`, `#privacy` (About scrolled to Privacy & storage), `#smart-assist`, `#models`, `#story`. The tab title
  names the page (`hooks/useInfoPages.tsx`, `title.page`); link previews (crawlers, no JS) always show the site's `og:` tags. Open them by setting
  `location.hash` — never `pushState` directly. Each history entry gets `{ ms: 1, from }` (`useInfoPages`, `navState`):
  the screen it was opened from. The in-app Back (`closeAbout`) calls `history.back()` when `from` is set, so it
  always matches the browser's Back; a direct link (`from: null`) goes to the parent (docs → About → app) with
  `replaceState`. The Back label names the target (`backLabel`).
- The docs pages load lazily per language: `loadDocsPage(lang)` = `TechDocsPage` chunk + `lib/docsContent.<lang>.ts`
  (Markdown + SVGs). Prefetched while About is open (skipped on Save-Data). A failed chunk shows
  `PageLoadBoundary` (Back / Try again → reload: browsers cache a failed module import, so re-importing fails).
- On About and the docs pages the header hides the open document's controls (name, Assist, Edit/Preview, Copy,
  Export; ⌘S and ⌘⇧C do nothing) — they'd act on a document that isn't on screen. The docs pages show a disabled
  "Read-only" in place of Edit (desktop; phones show a lock in the page bar, with the word where it fits, and a long Back label truncates). Their page bar is the same `DocBar` every
  document gets (type, **Copy Markdown** — here the page source as in the repo — and Outline). Docs stay
  read-only: no "open in editor" (Pablo's call).

## Preview rendering
- Performance contract: `MarkdownPreview` is `memo`ized and gets `useDeferredValue` text from `App.tsx` — keep its
  props referentially stable (no new `[]`/objects per render; `useSmartAssist` returns shared empty arrays for this).
  Documents ≥ 20,000 chars render in pieces split at column-0 ATX headings (`lib/chunks.ts`; not inside fences or
  `<pre>/<script>/<style>/<textarea>` blocks; reference definitions copied to every piece; documents with footnotes
  aren't split). Pieces tag `data-chunk` + `data-rel-line`; a layout effect writes the document's `data-line`. Output
  was checked identical to one parse (modulo whitespace between blocks) on the repo's docs. `CodeBlock` is memoized
  with a highlight cache; `buildOutline` caches per heading / section text. Measure typing with the 400-section file
  approach from the 2026-10-28 QA (see the Implementation Context, §29) before and after preview changes.
  Opening or closing the editor mounts the preview again (it moves into / out of the split view): its rendered
  Markdown is kept across mounts (`renderMarkdown`, per set of renderers — build `components` through `sharedMemo`,
  or every remount parses again). The split view animates the panes' width only under 12,000 characters
  (`ANIMATE_WIDTH_CHARS` in DocumentView); above, the panes start at their size and only the editor slides (§45).
- Fenced code: `components/CodeBlock.tsx` (Prism via refractor, `lib/highlight.ts`, lazy-loaded by `hooks/useHighlighter.ts` the
  first time a tagged block shows; ~30 KB gzip). Token colors are `.token.*` rules in `index.css` — keywords follow the accent.
  Untagged blocks stay plain on purpose. The wrapper div keeps the block's `data-line`. ```mermaid blocks are
  `MermaidBlock`s (`components/MermaidView.tsx`): the same Mermaid as the docs, `securityLevel: 'strict'` (the source
  is the user's), redrawn 400 ms after typing in them stops.
- Docs diagrams: `docs/*.svg` (architecture, models-inference, models-training) are generated by `scripts/diagrams.py`; the Markdown shows the SVG and the
  same diagram in Mermaid under `<details>` (GitHub renders both). In the app, `TechDocsPage` turns that group into a
  `DocDiagram` with a Drawn / Mermaid switch (Mermaid lazy-loads, ~650 KB gzip, only on that click). A Mermaid
  failure shows a message + Try again and logs `[diagram] Mermaid failed:` to the console — never a silent switch back.
  A failed *download* offers "Reload the page to try again" instead (a re-import of a failed module fails again).

## Roadmap and timeline
- `ROADMAP.md` — what's next (BYOK, Laya as a general decision model, dogfooding, small items, showcase).
- Docs must match the code: when a model, test set or number changes, update `docs/MODELS.md` §7 (model cards)
  and §8 (versions and test sets), `docs/SMART-ASSIST.md` §4–5 (EN + PT-BR), `training/README.md` and the timeline.
  Dates in the timeline and version tables are git commit dates (America/Sao_Paulo).
- Reproducibility (training/README.md): the shipped model file is the baseline — never compare against a "rebuilt"
  one; carry a same-data control. `train.ts --save public/models/…` writes `training/locks/<name>.json` (the section trainer doesn't yet) — commit it with
  the model, and run `fingerprint.ts --check` on a rebuild before training on it.

## Verify before committing
`npx tsc -b` · `npm run lint` · `npm test` (unit, `tests/unit`: logic, hooks and components with Testing Library,
the whole app in `app.test.tsx`; `npm run test:coverage` in CI, floor 50% of lines) · `npm run test:e2e` (Playwright, `tests/e2e`: the production build
in desktop + phone Chromium) · `npm run eval:assist` · `npm run check:docs` (`scripts/check-docs.ts`: the README and the
docs pages, EN + PT-BR, run through every Smart Assist and Document-tab feature in both modes — no suggestion, no
"Worth a look" flag, unless approved in its `ALLOWED`; fix the document, never the rules; and the sample's slips,
all of them and nothing else, also after accepting every suggestion; and no `---` right under a paragraph, which CommonMark reads as a heading) · manually check light/dark, desktop/mobile, and reduced motion.
A user-facing flow that changes needs its E2E test changed or added (`tests/e2e/helpers.ts`: openSample, palette, focused…);
wait on state (`expect`, `expect.poll`), never on time. `CROSS_BROWSER=1` adds WebKit (desktop + iPhone) and Firefox; CI runs
them in `e2e-cross-browser` (blocking, like the others, since its first green run on 2026-11-05).
`tests/e2e/a11y.spec.ts` runs axe (WCAG 2.1 A + AA) on every screen in light and dark, and the four accent palettes
(a new palette gets a line there): a new screen, panel or dialog
gets a scan there; fix what it finds rather than disabling rules (accent text on an accent tint: `text-accent-strong`).
Budgets: `npm run size` (after a build — first-load JS ≤ 110 KB gzip, CSS ≤ 16 KB; `scripts/size.ts`) and
`tests/e2e/perf.spec.ts` (typing on a 400-section, 250 KB document: median ≤ 150 ms per key, slowest ≤ 500 ms).
Raise one only in the commit that needs it, saying why; a new dependency in the first load should be lazy instead.
The JS budget is gzip level 9 on purpose: it matches what Vercel actually sends (Brotli at a low, on-the-fly
quality) within 1%. A small commit can still jump it through minifier renaming — check at Brotli 3 first (the
how and the 2026-11-12 numbers are in `scripts/size.ts`).
After editing a workflow, parse it (`python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"`):
an invalid file runs no job at all — GitHub only shows "Invalid workflow file" (a `: ` inside an unquoted step name
did it once). GitHub runs the same on every push and pull request (`.github/workflows/ci.yml`: type-check, lint, build, eval, docs check, version
check) and fails if the eval's "✗" count leaves `EVAL_BASELINE` — update it in the commit that changes the count.

## Versioning (since 2026-10-30)
The version comes from the git history (`scripts/version.ts`): `feat` → minor, `fix` / `perf` → patch, other types
don't change it; majors only at the three commits listed in `MAJORS` (the product's generations). Versions before
3.33.3 were assigned retroactively with the same rule. For every commit: `npm run version:next -- "<the commit
message>"` before committing (writes `package.json`, `package-lock.json`'s two version fields and `CHANGELOG.md` — include them in the commit), then
`npm run version:check` after it. About shows the version next to the commit.

**Tags are releases, made by CI** (since 2026-11-30, `.github/workflows/tag.yml` + `scripts/release-tag.ts`). After
every successful CI run on a push to main, the commit CI tested is tagged `v<version>` (annotated, "Marksage <version>
— <title> (<date>).") when something since the last tag asked for it: a **`Release: <what this release is>`
trailer** in a commit's last paragraph (next to Co-Authored-By), or a new major. The commit that completes something
worth a release carries the trailer — a feature, or a set of fixes before a big change; most commits don't. A release
whose CI failed gets its tag on the fix that passes, so no tag needs replacing. Never tag by hand; to tag the latest
green main without a trailer: Actions → Tag → Run workflow, with a title. The releases so far: v1.0.0, v2.0.0,
v3.0.0 (the generations), v3.33.3 (versioning adopted), v3.50.0 (public launch), v3.55.2 (Mermaid diagrams),
v3.57.0 (review notes), v3.61.0 (review notes v1.1 and the fixes before CodeMirror).
