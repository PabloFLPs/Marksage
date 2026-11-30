import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { MutableRefObject, RefObject } from 'react'
import { Eye, Gauge, ImageOff, Lock, X } from 'lucide-react'
import { MarkdownPreview } from './MarkdownPreview'
import { HeadingNotesContext, type HeadingNotes } from './headingNotes'
import { MarkdownEditor } from './MarkdownEditor'
import { SplitPanes } from './SplitPanes'
import { SuggestionBar } from './SuggestionBar'
import { ScrollJump } from './ScrollJump'
import { OutlinePanel, type PanelTab } from './OutlinePanel'
import { DocBar } from './DocBar'
import { Presence } from './motion'
import { useI18n } from '../hooks/useI18n'
import { useKeyStyle } from '../hooks/useKeyStyle'
import { useScrollSync } from '../hooks/useScrollSync'
import { elementForLine, useOutlineNav } from '../hooks/useOutlineNav'
import { useDocKind } from '../hooks/useDocKind'
import { useTypeToEdit } from '../hooks/useTypeToEdit'
import { useSmartAssist, type EngineStatus } from '../assist/useSmartAssist'
import { useOutline } from '../assist/useOutline'
import type { AssistMode, Suggestion } from '../assist/types'
import type { MarkdownDocument } from '../hooks/useMarkdownFile'
import type { ViewMode } from '../lib/viewMode'
import { LARGE_DOC_CHARS } from '../lib/file'
import { shortcut } from '../lib/keyStyle'
import { countRemoteImages } from '../lib/remoteImages'
import { editorLineTops } from '../lib/scrollSync'
import { copyTextToClipboard } from '../lib/file'
import { notesPrompt } from '../lib/reviewNotes'
import { lineTarget, plainText, targetAt } from '../lib/noteTargets'
import { canHighlight, rangeOf, selectionTarget, setHighlight } from '../lib/noteHighlights'
import { useReviewNotes, type NoteDraft } from '../hooks/useReviewNotes'
import { useNotesText } from '../hooks/useNotesText'
import type { NotesPanelProps } from './ReviewNotes'
import { SelectionNote } from './SelectionNote'
import { notesCountKey } from '../lib/notesText'

// The AI's reply, reviewed change by change: its own chunk (with jsdiff), loaded when asked for.
const loadReplyReview = () => import('./ReplyReview')
const ReplyReview = lazy(loadReplyReview)

const PANEL_TABS: PanelTab[] = ['outline', 'document', 'suggestions']
/**
 * The split view's panes grow and shrink with the editor's slide below this size; above it they start at their
 * width and only the editor slides. Each frame of the width animation lays out and paints both panes again: at
 * 35,000 characters (a 600-line document) the frames took 20–50 ms instead of 16 and the slide stuttered; at 10,000
 * they stayed at 16 ms (2026-11-24, measured in Chrome).
 */
const ANIMATE_WIDTH_CHARS = 12_000
/** How long a jump into the editor keeps its line in place while the editor's width settles (the slide is 260 ms). */
const SETTLE_MS = 600
const nullRef = { current: null }

export interface DocumentViewProps {
  document: MarkdownDocument
  /** False on About and the docs pages: nothing rendered, but Smart Assist and the Outline keep their state. */
  visible: boolean
  updateContent: (content: string) => void
  /** The editor's textarea, owned by App: the command palette's edits apply to its selection. */
  editorRef: RefObject<HTMLTextAreaElement | null>
  viewMode: ViewMode
  editorClosing: boolean
  changeViewMode: (mode: ViewMode) => void
  isDesktop: boolean
  isTouch: boolean
  assistMode: AssistMode
  /** Smart Assist's state for the header's Assist menu. */
  onAssistStatus: (status: EngineStatus, retry: () => void) => void
  outlineShown: boolean
  outlineClosing: boolean
  closeOutline: () => void
  panelTab: PanelTab
  setPanelTab: (tab: PanelTab) => void
  openPanelTab: PanelTab | null
  toggleTab: (tab: PanelTab) => void
  splitRatio: number
  onSplitRatio: (ratio: number) => void
  remoteImages: boolean
  openPrivacy: () => void
  copied: boolean
  onCopy: () => void
  pasteHint: boolean
  /** The editor just closed: the preview shows without its fade. */
  skipFade: boolean
  /** The document bar's element, watched by App (while on screen, the header's Outline button steps aside). */
  docBarRef: (el: HTMLDivElement | null) => void
  /** Review notes for the command palette: filled here, called by App's commands. */
  notesApi: MutableRefObject<NotesApi | null>
  /** How many review notes the open document has (the palette offers "Copy" only when there are some). */
  onNotesCount: (n: number) => void
  /** Something went wrong: App shows it (as for Copy Markdown). */
  onNotesError: () => void
  /** Replace part of the editor's text as one undo step, then say so (App's palette edit path). */
  onReplaceText: (edit: { from: number; to: number; insert: string }, doneText: string) => void
  /** An edit couldn't be made: App says so (this text, or its generic one). */
  onEditFailed: (text?: string) => void
}

/** What the palette's review-note commands do. */
export interface NotesApi {
  /** Open the Outline with a note field on the section at the caret (editor) or on screen (preview). */
  addHere: () => void
  /** A note on the editor's selection (none: the caret's line). */
  addOnSelection: () => void
  /** A note on the caret's line. */
  addOnLine: () => void
  copy: () => void
  show: () => void
  /** Bring the AI's reply back: the review screen, with the clipboard's text (or a field to paste into). */
  reviewReply: () => void
}

/**
 * Everything on screen while a document is open: the preview, the editor (split view on desktop), Smart Assist,
 * the Outline panel and the document bar. Its own chunk (pre-launch review, first load): the start screen doesn't
 * load the Markdown pipeline, the editor or Smart Assist — App prefetches this once the start screen is up, and an
 * inline script in index.html preloads it at once when a document is stored (vite.config.ts).
 */
export function DocumentView(p: DocumentViewProps) {
  const { document, visible, updateContent, viewMode, editorClosing, changeViewMode, isDesktop, isTouch, assistMode, onAssistStatus } = p
  const { outlineShown, outlineClosing, closeOutline, panelTab, setPanelTab, openPanelTab, toggleTab } = p
  const { t, lang } = useI18n()
  const { keyStyle } = useKeyStyle()
  const readOnly = !!document.readOnly
  const editing = viewMode === 'edit'
  const textareaRef = p.editorRef
  const previewPaneRef = useRef<HTMLDivElement>(null) // split view: the preview pane (scrolls with the editor)
  const previewScrollRef = useRef<HTMLElement>(null)
  const assist = useSmartAssist({
    mode: readOnly ? 'off' : assistMode, // a read-only giant isn't scanned
    text: document.content,
    textareaRef,
    onChange: updateContent,
    // The Suggestions count shows on the document bar out of the box, panel open or not (Pablo, 2026-11-12). The list
    // runs 600 ms after typing stops and yields as it goes: on the 400-section, 250 KB perf document the long tasks
    // after a pause were the same with it on (max 136 ms) as with it off (134 ms).
    listAll: true,
  })
  useEffect(() => onAssistStatus(assist.status, assist.retry), [assist.status, assist.retry, onAssistStatus])

  // "Show where" on the suggestion bar: bring its spot into view (the caret stays, so the suggestion does too)
  // and flash the matching block in the split view's preview.
  const locateSuggestion = useCallback((s: Suggestion) => {
    const ta = textareaRef.current
    if (!ta) return
    const line = ta.value.slice(0, s.edit.from).split('\n').length - 1
    const tops = editorLineTops(ta)
    const y = tops[line] ?? 0
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (y < ta.scrollTop || y > ta.scrollTop + ta.clientHeight - 80)
      ta.scrollTo({ top: Math.max(0, y - ta.clientHeight / 3), behavior: smooth ? 'smooth' : 'auto' })
    const block = previewPaneRef.current && elementForLine(previewPaneRef.current, line)
    if (block) {
      block.classList.remove('suggest-flash')
      void block.offsetWidth // restart the animation
      block.classList.add('suggest-flash')
      window.setTimeout(() => block.classList.remove('suggest-flash'), 2200)
    }
  }, [textareaRef])

  const pasteHere = t(isTouch ? 'editor.pasteHereTouch' : 'editor.pasteHere', { keys: shortcut(['mod', 'v'], keyStyle) })
  // Built where it's placed, below: it shows the review notes (defined further down).
  const renderEditor = () => (
    <MarkdownEditor
      value={document.content}
      onChange={updateContent}
      textareaRef={textareaRef}
      placeholder={p.pasteHint ? pasteHere : undefined}
      {...(assist.enabled ? assist.handlers : {})}
      overlayActive={assist.enabled && !!assist.suggestion}
      {...(readOnly || !outline.items.length ? {} : { notedLines, onLineNote: noteOnLine, lineNoteLabel })}
    >
      <Presence
        show={assist.enabled && !!assist.suggestion}
        enter=""
        exit="anim-slide-down"
        duration={160}
        className="pointer-events-none absolute inset-x-3 bottom-3 z-10"
      >
        {assist.enabled && assist.suggestion && (
          <SuggestionBar key={assist.suggestion.key} suggestion={assist.suggestion} onAccept={assist.accept} onDismiss={assist.dismiss} onLocate={locateSuggestion} />
        )}
      </Presence>
    </MarkdownEditor>
  )

  // The preview follows the text at low priority: keystrokes paint first, the preview catches up when idle
  // (long documents render in pieces React can pause between — see lib/chunks.ts).
  const previewContent = useDeferredValue(document.content)
  // Images from other websites: not loaded unless the reader allows it (About → Privacy & storage, development check #11).
  const blockedImages = useMemo(() => (p.remoteImages ? 0 : countRemoteImages(previewContent)), [p.remoteImages, previewContent])
  const remoteBar =
    blockedImages > 0 ? (
      <div role="note" className="anim-fade mx-auto mt-4 flex w-[calc(100%-2rem)] max-w-[868px] flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-line bg-surface-soft px-3 py-2 text-xs text-ink-muted sm:w-[calc(100%-3rem)] dark:border-dark-line dark:bg-dark-surface-soft dark:text-dark-ink-muted">
        <ImageOff aria-hidden className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 flex-1">{blockedImages === 1 ? t('remote.bar.one') : t('remote.bar.many', { n: blockedImages })}</span>
        <button type="button" onClick={p.openPrivacy} className="font-medium text-accent hover:underline dark:text-dark-accent">
          {t('remote.bar.settings')}
        </button>
      </div>
    ) : null
  // Big documents: over 5 M characters read-only, from 1 M a note that editing may be slow (dismissible per document).
  const [slowNoteHidden, setSlowNoteHidden] = useState<string | null>(null)
  const docChars = document.content.length
  const sizeLabel = `${(docChars / 1_000_000).toLocaleString(lang, { maximumFractionDigits: 1 })} MB`
  const sizeName = document.filename ?? t('doc.untitled')
  const sizeBar = readOnly ? (
    <div role="note" className="anim-fade mx-auto mt-4 flex w-[calc(100%-2rem)] max-w-[868px] items-center gap-2 rounded-md border border-line bg-surface-soft px-3 py-2 text-xs text-ink-muted sm:w-[calc(100%-3rem)] dark:border-dark-line dark:bg-dark-surface-soft dark:text-dark-ink-muted">
      <Lock aria-hidden className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1">{t('large.readOnly', { name: sizeName, size: sizeLabel })}</span>
    </div>
  ) : docChars > LARGE_DOC_CHARS && slowNoteHidden !== document.id ? (
    <div role="note" className="anim-fade mx-auto mt-4 flex w-[calc(100%-2rem)] max-w-[868px] items-center gap-2 rounded-md border border-line bg-surface-soft px-3 py-2 text-xs text-ink-muted sm:w-[calc(100%-3rem)] dark:border-dark-line dark:bg-dark-surface-soft dark:text-dark-ink-muted">
      <Gauge aria-hidden className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1">{t('large.slow', { name: sizeName, size: sizeLabel })}</span>
      <button type="button" onClick={() => setSlowNoteHidden(document.id)} aria-label={t('large.dismiss')} title={t('large.dismiss')} className="-m-1 inline-flex h-7 w-7 items-center justify-center rounded text-ink-muted hover:text-ink dark:text-dark-ink-muted dark:hover:text-dark-ink">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  ) : null

  // Split view: preview and editor scroll together (desktop only).
  useScrollSync(previewPaneRef, textareaRef, editing && isDesktop && visible)
  // Built with the panel closed too — the document bar shows the type the Document tab gives. The section model is
  // still fetched only once the panel opens.
  const outline = useOutline(document.content, visible, assistMode === 'model', outlineShown)
  const docKind = useDocKind(outline.text, outline.items, document.filename ?? null, document.id)
  // The preview on screen: the left pane in split view, the page in preview mode, none in the mobile editor.
  const visiblePreview = editing ? (isDesktop ? previewPaneRef : nullRef) : previewScrollRef
  const outlineNav = useOutlineNav(
    visiblePreview,
    textareaRef,
    outline.items.map((i) => i.line),
    outlineShown,
    `${editing ? 'edit' : 'preview'}|${isDesktop}|${document.id}`,
  )
  // Suggestions tab → the editor: open it if needed, put the caret on the spot, and show that suggestion there.
  const pickSuggestion = useCallback(
    (s: Suggestion) => {
      if (!isDesktop) closeOutline()
      if (viewMode !== 'edit') changeViewMode('edit')
      let tries = 0
      const go = () => {
        const ta = textareaRef.current
        if (!ta) {
          if (++tries < 30) requestAnimationFrame(go)
          return
        }
        const caret = s.edit.from
        const line = ta.value.slice(0, caret).split('\n').length - 1
        const place = () => {
          const top = editorLineTops(ta)[line] ?? 0
          ta.scrollTo({ top: Math.max(0, top - ta.clientHeight / 3) })
        }
        place()
        ta.focus({ preventScroll: true })
        ta.setSelectionRange(caret, caret)
        if (assist.enabled) assist.show(s, caret)
        // The editor may still be growing (the split view's slide-in widens it): the lines re-wrap and the same
        // scroll position points elsewhere — measured at the slide's first frame, the spot landed near the end of
        // the document. Place it again while the width settles.
        let lastWidth = ta.clientWidth
        const ro = new ResizeObserver(() => {
          if (ta.clientWidth === lastWidth) return
          lastWidth = ta.clientWidth
          place()
        })
        ro.observe(ta)
        window.setTimeout(() => ro.disconnect(), SETTLE_MS)
      }
      requestAnimationFrame(go)
    },
    [isDesktop, closeOutline, viewMode, changeViewMode, assist, textareaRef],
  )

  useTypeToEdit({ document, viewMode, showAbout: !visible, previewRef: previewScrollRef, textareaRef, changeViewMode, updateContent })
  const suggestionsTab = {
    items: assist.all,
    capped: assist.allCapped,
    enabled: assist.enabled,
    text: document.content,
    onPick: pickSuggestion,
  }
  const selectSection = useCallback(
    (line: number) => {
      outlineNav.goTo(line)
      if (!isDesktop) closeOutline()
    },
    [outlineNav, isDesktop, closeOutline],
  )
  // Review notes (lib/reviewNotes): on the Outline's sections; none for read-only documents.
  const notes = useReviewNotes(readOnly ? null : document.id, outline.items, outline.text, outline.text === document.content)
  const tn = useNotesText()
  const [notesCopied, setNotesCopied] = useState(false)
  const [notesFilter, setNotesFilter] = useState(false)
  const copiedTimer = useRef<number | null>(null)
  useEffect(() => () => void (copiedTimer.current && window.clearTimeout(copiedTimer.current)), [])
  const { onNotesCount, onNotesError } = p
  const copyNotes = useCallback(async () => {
    const prompt = notesPrompt({ notes: notes.resolved, items: outline.items, text: outline.text, filename: document.filename, untitled: t('doc.untitled'), options: notes.options, t: tn })
    if (!(await copyTextToClipboard(prompt))) return onNotesError()
    setNotesCopied(true)
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current)
    copiedTimer.current = window.setTimeout(() => setNotesCopied(false), 2500)
  }, [notes.resolved, notes.options, outline.items, outline.text, document.filename, t, tn, onNotesError])
  useEffect(() => onNotesCount(readOnly ? 0 : notes.count), [notes.count, readOnly, onNotesCount])
  const showOutlineTab = useCallback(() => {
    if (openPanelTab !== 'outline') toggleTab('outline')
  }, [openPanelTab, toggleTab])
  const { setComposing, composeOn, setDone } = notes
  // Notes on text (a selection or a line): on the innermost section at that line — the first one for an intro above
  // every heading. No headings, no notes (as for sections).
  const sectionAt = useCallback(
    (line: number) => {
      let index = 0
      outline.items.forEach((item, i) => {
        if (item.line <= line) index = i
      })
      return index
    },
    [outline.items],
  )
  const composeDraft = useCallback(
    (draft: NoteDraft | null, line: number) => {
      if (!outline.items.length) return
      showOutlineTab()
      if (draft) composeOn(sectionAt(draft.line), draft)
      else setComposing(sectionAt(line)) // a blank line: a note on its section
    },
    [outline.items.length, showOutlineTab, composeOn, setComposing, sectionAt],
  )
  const noteOnLine = useCallback(
    (line: number) => {
      const text = textareaRef.current?.value ?? document.content
      const target = lineTarget(text, plainText(text), line)
      composeDraft(target && { target, line }, line)
    },
    [composeDraft, textareaRef, document.content],
  )
  const noteOnSelection = useCallback(() => {
    const ta = textareaRef.current
    if (!ta) return
    const { selectionStart: from, selectionEnd: to, value } = ta
    const line = value.slice(0, from).split('\n').length - 1
    if (from === to) return noteOnLine(line)
    const target = targetAt(plainText(value), from, to, 'selection')
    if (!target) return noteOnLine(line)
    composeDraft({ target, line }, line)
  }, [textareaRef, noteOnLine, composeDraft])
  // ⌘/Ctrl + Alt + M in the editor (as Google Docs' "comment"): a note on the selection, or on the caret's line.
  // By the key's place (`code`): on a Mac, Option + M types "µ".
  useEffect(() => {
    if (readOnly || !editing) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target !== textareaRef.current || !(e.metaKey || e.ctrlKey) || !e.altKey || e.shiftKey || e.code !== 'KeyM') return
      e.preventDefault()
      noteOnSelection()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [readOnly, editing, textareaRef, noteOnSelection])
  useEffect(() => {
    p.notesApi.current = readOnly
      ? null
      : {
          addHere: () => {
            const ta = textareaRef.current
            const line = editing && ta ? ta.value.slice(0, ta.selectionStart).split('\n').length - 1 : (outlineNav.activeLine ?? 0)
            let index = 0
            outline.items.forEach((item, i) => {
              if (item.line <= line) index = i
            })
            if (!outline.items.length) return
            showOutlineTab()
            setComposing(index)
          },
          addOnSelection: () => (editing ? noteOnSelection() : p.notesApi.current?.addHere()),
          addOnLine: () => {
            const ta = textareaRef.current
            if (editing && ta) noteOnLine(ta.value.slice(0, ta.selectionStart).split('\n').length - 1)
            else p.notesApi.current?.addHere()
          },
          copy: () => void copyNotes(),
          reviewReply: () => void openReview(),
          show: () => {
            showOutlineTab()
            setNotesFilter(true)
          },
        }
  })
  // "+ Note" and the count on the preview's headings (HeadingNote): by the heading's line.
  const headingNotes = useMemo<HeadingNotes | null>(() => {
    if (readOnly) return null
    const counts = new Map<number, number>()
    for (const [index, list] of notes.resolved.byItem) {
      const line = outline.items[index]?.line
      if (line != null) counts.set(line, list.length)
    }
    const indexAt = (line: number) => outline.items.findIndex((item) => item.line === line)
    return {
      counts,
      add: (line) => {
        const index = indexAt(line)
        if (index < 0) return
        showOutlineTab()
        setComposing(index)
      },
      open: (line) => {
        // The Outline keeps the section being read in view: bring the heading to the top, then show the notes.
        outlineNav.goTo(line)
        showOutlineTab()
      },
    }
  }, [readOnly, notes.resolved, outline.items, showOutlineTab, setComposing, outlineNav])

  // Notes on text: dots in the editor's gutter, the text underlined in the preview, and a jump to it from the Outline.
  const notedLines = useMemo(() => {
    const lines = new Set<number>()
    for (const list of notes.resolved.byItem.values())
      for (const n of list) {
        const place = !n.done && notes.resolved.places.get(n.id)
        if (place) lines.add(place.line)
      }
    return lines
  }, [notes.resolved])
  const lineNoteLabel = useCallback((line: number) => tn('notes.addOnLine', { line }), [tn])
  const previewRoot = useCallback(() => (editing ? (isDesktop ? previewPaneRef.current : null) : previewScrollRef.current), [editing, isDesktop])
  const targetQuotes = useMemo(() => {
    const quotes = new Map<string, string>()
    for (const list of notes.resolved.byItem.values()) for (const n of list) if (n.target && !n.done) quotes.set(n.id, n.target.quote)
    return quotes
  }, [notes.resolved])
  useEffect(() => {
    const root = previewRoot()
    if (!visible || readOnly || !root || !canHighlight() || !targetQuotes.size) return
    let timer = 0
    const paint = () => {
      timer = 0
      const plain = plainText(outline.text)
      const ranges: Range[] = []
      for (const [id, quote] of targetQuotes) {
        const place = notes.resolved.places.get(id)
        const range = place && rangeOf(root, place, quote, outline.text, plain)
        if (range) ranges.push(range)
      }
      setHighlight('note-text', ranges)
    }
    paint()
    // The preview renders after the text (deferred, long documents in pieces): underline again once it settles.
    const mo = new MutationObserver(() => {
      if (!timer) timer = window.setTimeout(paint, 150)
    })
    mo.observe(root, { childList: true, subtree: true, characterData: true })
    return () => {
      mo.disconnect()
      window.clearTimeout(timer)
      setHighlight('note-text', [])
    }
  }, [visible, readOnly, previewRoot, targetQuotes, notes.resolved, outline.text])
  const flashTimer = useRef(0)
  useEffect(() => () => window.clearTimeout(flashTimer.current), [])
  const locateNote = useCallback(
    (id: string) => {
      const place = notes.resolved.places.get(id)
      const quote = targetQuotes.get(id)
      if (!place || !quote) return
      if (!isDesktop) closeOutline()
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const ta = textareaRef.current
      if (editing && ta) {
        // The editor: the text selected, its line a third of the way down.
        const top = editorLineTops(ta)[place.line] ?? 0
        ta.scrollTo({ top: Math.max(0, top - ta.clientHeight / 3), behavior: smooth ? 'smooth' : 'auto' })
        ta.focus({ preventScroll: true })
        ta.setSelectionRange(place.from, place.to)
      }
      const root = previewRoot()
      if (!root) return
      const block = elementForLine(root, place.line)
      if (!editing) block?.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' })
      const range = canHighlight() ? rangeOf(root, place, quote, outline.text, plainText(outline.text)) : null
      window.clearTimeout(flashTimer.current)
      if (range) {
        setHighlight('note-active', [range])
        flashTimer.current = window.setTimeout(() => setHighlight('note-active', []), 2000)
      } else if (block) {
        block.classList.remove('suggest-flash')
        void block.offsetWidth // restart the animation
        block.classList.add('suggest-flash')
        flashTimer.current = window.setTimeout(() => block.classList.remove('suggest-flash'), 2200)
      }
    },
    [notes.resolved, targetQuotes, isDesktop, closeOutline, textareaRef, editing, previewRoot, outline.text],
  )
  // "+ Note" by a selection in the preview: the note field opens on it.
  const noteOnPreviewRange = useCallback(
    (range: Range) => {
      const root = previewRoot()
      if (!root) return
      const found = selectionTarget(root, range, outline.text, plainText(outline.text))
      if (found) composeDraft(found, found.line)
    },
    [previewRoot, outline.text, composeDraft],
  )
  // Bringing the AI's reply back: the clipboard's text when it holds one (not our own prompt, not the document),
  // else a field to paste into. The reply stays in the review screen's state — never stored.
  const [review, setReview] = useState<{ original: string; reply: string | null } | null>(null)
  const { onReplaceText, onEditFailed } = p
  const openReview = useCallback(async () => {
    const original = outline.text
    const read = async () => {
      try {
        const text = (await navigator.clipboard?.readText?.()) ?? ''
        const ours = text.startsWith(tn('notes.prompt.intro')) || text.replace(/\r\n?/g, '\n').trim() === original.trim()
        return text.trim() && !ours ? text : null
      } catch {
        return null
      }
    }
    try {
      const [, reply] = await Promise.all([loadReplyReview(), read()])
      setReview({ original, reply })
    } catch {
      onEditFailed()
    }
  }, [outline.text, tn, onEditFailed])
  const applyReply = useCallback(
    (next: string, doneIds: string[], count: number) => {
      const original = review?.original ?? ''
      setReview(null)
      const edit = minimalEditOf(original, next)
      if (!edit) return
      // The edit goes through the editor (one ⌘Z): open it, wait for it, check nothing changed meanwhile.
      if (!editing) changeViewMode('edit')
      let tries = 0
      const go = () => {
        const ta = textareaRef.current
        if (!ta) {
          if (++tries < 60) requestAnimationFrame(go)
          else onEditFailed()
          return
        }
        if (ta.value !== original) return onEditFailed(tn('reply.changedMeanwhile'))
        onReplaceText(edit, tn(notesCountKey('reply.applied', count), { n: count }))
        setDone(doneIds, true)
      }
      requestAnimationFrame(go)
    },
    [review, editing, changeViewMode, textareaRef, onEditFailed, onReplaceText, tn, setDone],
  )
  const notesPanel: NotesPanelProps | undefined = readOnly
    ? undefined
    : { ...notes, onCopy: () => void copyNotes(), copied: notesCopied, filter: notesFilter, setFilter: setNotesFilter, onLocate: locateNote, onReviewReply: () => void openReview() }
  const selectionNote = (rootRef: RefObject<HTMLElement | null>) =>
    readOnly || !outline.items.length ? null : (
      <SelectionNote rootRef={rootRef} enabled={visible} label={tn('notes.selectionAdd')} short={tn('notes.selectionAddShort')} onNote={noteOnPreviewRange} />
    )

  const docBar = (
    <div ref={p.docBarRef}>
      <DocBar
        className="pt-5 sm:pt-6"
        kind={docKind}
        name={document.filename ?? t('doc.untitled')}
        copied={p.copied}
        onCopy={p.onCopy}
        copyTitle={t('action.copyTitle', { keys: shortcut(['mod', 'shift', 'c'], keyStyle) })}
        tabs={PANEL_TABS}
        openTab={openPanelTab}
        onTab={toggleTab}
        pending={assist.enabled ? assist.all.length : 0}
      />
    </div>
  )

  if (!visible) return null
  const panel = (variant: 'side' | 'sheet') => (
    <OutlinePanel
      variant={variant}
      items={outline.items}
      status={outline.status}
      activeLine={outlineNav.activeLine}
      onSelect={selectSection}
      onHover={outlineNav.hover}
      onClose={closeOutline}
      closing={outlineClosing}
      tab={panelTab}
      onTabChange={setPanelTab}
      text={outline.text}
      filename={document.filename}
      suggestions={suggestionsTab}
      notes={notesPanel}
    />
  )
  return (
    <>
      <div className="flex min-h-0 flex-1">
        {outlineShown && isDesktop && panel('side')}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {editing ? (
            isDesktop ? (
              <SplitPanes
                closing={editorClosing}
                leftRef={previewPaneRef}
                animateWidth={document.content.length < ANIMATE_WIDTH_CHARS}
                ratio={p.splitRatio}
                onRatioChange={p.onSplitRatio}
                left={
                  <main>
                    {docBar}
                    {sizeBar}
                    {remoteBar}
                    <HeadingNotesContext.Provider value={headingNotes}>
                      <MarkdownPreview content={previewContent} readability={assist.readability} emptyHint={p.pasteHint ? pasteHere : t('preview.empty')} remoteImages={p.remoteImages} />
                    </HeadingNotesContext.Provider>
                    <ScrollJump />
                    {selectionNote(previewPaneRef)}
                  </main>
                }
                right={<main className="h-full">{renderEditor()}</main>}
              />
            ) : (
              <>
                <main className={`min-h-0 flex-1 ${editorClosing ? 'anim-slide-out-right' : 'anim-slide-in-right'}`}>{renderEditor()}</main>
                <div className="shrink-0 border-t border-line bg-surface p-3 dark:border-dark-line dark:bg-dark-surface">
                  <button
                    type="button"
                    onClick={() => changeViewMode('preview')}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-strong dark:bg-dark-accent dark:text-dark-surface dark:hover:bg-dark-accent-strong"
                  >
                    <Eye className="h-4 w-4" />
                    {t('action.preview')}
                  </button>
                </div>
              </>
            )
          ) : (
            <main ref={previewScrollRef} key="preview" className={`scroll-area flex min-h-0 flex-1 flex-col overflow-y-auto ${p.skipFade ? '' : 'anim-fade'}`}>
              {docBar}
              {sizeBar}
              {remoteBar}
              <HeadingNotesContext.Provider value={headingNotes}>
                <MarkdownPreview content={previewContent} readability={assist.readability} remoteImages={p.remoteImages} emptyHint={readOnly ? undefined : t('preview.emptyDoc')} />
              </HeadingNotesContext.Provider>
              <ScrollJump />
              {selectionNote(previewScrollRef)}
            </main>
          )}
        </div>
      </div>
      {outlineShown && !isDesktop && panel('sheet')}
      <Presence show={!!review} enter="" exit="anim-fade-out" duration={180} className="fixed inset-0 z-50">
        {review && (
          <Suspense fallback={null}>
            <ReplyReview original={review.original} items={outline.items} resolved={notes.resolved} initialReply={review.reply} onApply={applyReply} onClose={() => setReview(null)} />
          </Suspense>
        )}
      </Presence>
    </>
  )
}

/** The smallest replacement turning `before` into `after` (lib/aiReply's, here so the reply's chunk loads only on use). */
function minimalEditOf(before: string, after: string): { from: number; to: number; insert: string } | null {
  if (before === after) return null
  let a = 0
  while (a < before.length && a < after.length && before[a] === after[a]) a++
  let b = 0
  while (b < before.length - a && b < after.length - a && before[before.length - 1 - b] === after[after.length - 1 - b]) b++
  return { from: a, to: before.length - b, insert: after.slice(a, after.length - b) }
}
