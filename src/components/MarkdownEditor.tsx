import { memo, useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { editorLineTops, setTextBoxWidth } from '../lib/scrollSync'
import type { ClipboardEventHandler, CSSProperties, KeyboardEventHandler, ReactEventHandler, ReactNode, RefObject } from 'react'

interface MarkdownEditorProps {
  value: string
  onChange: (value: string) => void
  textareaRef?: RefObject<HTMLTextAreaElement | null>
  onKeyDown?: KeyboardEventHandler<HTMLTextAreaElement>
  onPaste?: ClipboardEventHandler<HTMLTextAreaElement>
  onSelect?: ReactEventHandler<HTMLTextAreaElement>
  /** Overrides the default placeholder (e.g. how to paste, when the clipboard couldn't be read). */
  placeholder?: string
  /** Overlay UI rendered over the editor (e.g. Smart Assist suggestion bar). */
  children?: ReactNode
  /** The overlay is showing: the text gets room below it, and the caret's line is kept above it. */
  overlayActive?: boolean
  /** Review notes on lines (0-based): an amber dot by their numbers. */
  notedLines?: ReadonlySet<number>
  /** A "+" in the gutter by the line under the pointer adds a note on it; its label names the line (1-based). */
  onLineNote?: (line: number) => void
  lineNoteLabel?: (line: number) => string
}

/** Room for the suggestion bar (phones wrap it to two rows). */
const OVERLAY_ROOM = 112
/** Lines per memoized piece of the line-number mirror: typing re-renders one piece, not every line. */
const PIECE = 200

/**
 * Text metrics shared by the textarea and the line-number mirror — they must wrap identically.
 * 16px on phones: iOS Safari auto-zooms into any field whose font is smaller.
 */
/**
 * Browsers that link an animation to a scroll position (scroll-driven animations): the line numbers then move on
 * the compositor, in the same frame as the text. A scroll listener runs a frame behind it — the numbers visibly
 * trailed the text while scrolling — so it's only the fallback.
 */
const SCROLL_LINKED = typeof CSS !== 'undefined' && CSS.supports('animation-timeline', 'scroll()')

const TEXT = 'font-mono text-base leading-7 sm:text-sm pl-3 pr-4 py-6 sm:pl-4 sm:pr-6 sm:py-8'

export function MarkdownEditor({
  value,
  onChange,
  textareaRef,
  onKeyDown,
  onPaste,
  onSelect,
  placeholder,
  children,
  overlayActive = false,
  notedLines,
  onLineNote,
  lineNoteLabel,
}: MarkdownEditorProps) {
  const { t } = useI18n()
  const localRef = useRef<HTMLTextAreaElement>(null)
  const ref = textareaRef ?? localRef

  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
  }, [ref])

  // The suggestion bar covered the last lines and took their taps (development check #19): when it appears, scroll the
  // caret's line above it if it would sit underneath.
  useEffect(() => {
    const ta = ref.current
    // Measuring wrapped lines mirrors the whole text: skipped on long documents, where it would stall typing.
    if (!overlayActive || !ta || window.document.activeElement !== ta || ta.value.length > 200_000) return
    const line = ta.value.slice(0, ta.selectionStart).split('\n').length - 1
    const top = editorLineTops(ta)[line]
    if (top == null) return
    const lineBottom = top - ta.scrollTop + 28
    const limit = ta.clientHeight - OVERLAY_ROOM
    if (lineBottom > limit) ta.scrollTop += lineBottom - limit
  }, [overlayActive, ref])

  const lineCount = countLines(value)
  // Gutter width follows the digits of the last line number (never under two), in the editor's own font.
  const digits = Math.max(2, String(lineCount).length)
  // With notes, room on the left for the "+" and the notes' dots — clear of the split view's resize handle, whose
  // hit area takes the gutter's first 8 px.
  const gutter = { '--gutter': `${digits * 0.6 + (onLineNote ? 2.1 : 1.5)}em` } as CSSProperties
  const mirrorRef = useRef<HTMLDivElement>(null)

  return (
    <div className="editor-lines relative flex h-full w-full overflow-hidden bg-surface dark:bg-dark-surface" style={gutter}>
      {onLineNote ? (
        <GutterNote textareaRef={ref} mirrorRef={mirrorRef} onLineNote={onLineNote} label={lineNoteLabel} />
      ) : (
        <div aria-hidden className="w-(--gutter) shrink-0 font-mono text-base sm:text-sm" />
      )}
      <div className="relative min-w-0 flex-1">
        <textarea
          ref={ref}
          data-editor=""
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onSelect={onSelect}
          spellCheck={false}
          placeholder={placeholder ?? t('editor.placeholder')}
          style={overlayActive ? { paddingBottom: OVERLAY_ROOM } : undefined}
          className={`relative block h-full w-full resize-none overscroll-none bg-transparent ${TEXT} text-ink caret-accent outline-none placeholder:text-ink-muted dark:text-dark-ink dark:caret-dark-accent dark:placeholder:text-dark-ink-muted`}
        />
        {/* After the textarea: its layout effects read the textarea's ref, which React attaches in tree order. */}
        <LineNumbers value={value} textareaRef={ref} mirrorRef={mirrorRef} notedLines={notedLines} />
      </div>
      {children}
    </div>
  )
}

function countLines(s: string): number {
  let n = 1
  for (let i = s.indexOf('\n'); i !== -1; i = s.indexOf('\n', i + 1)) n++
  return n
}

/**
 * Line numbers that follow soft wrapping: a hidden copy of the text, laid out at the textarea's width with the
 * same font and padding, puts each number at the first row of its line. Only the numbers are visible (they sit
 * in the gutter, left of the text). It follows the textarea's scroll with a transform, never a re-render: a
 * scroll-driven animation (`.editor-lines` in index.css, over `--scroll-max`) where supported, else a listener.
 * The textarea doesn't rubber-band (`overscroll-none`): the bounce moved the text but not its scroll position.
 */
function LineNumbers({
  value,
  textareaRef,
  mirrorRef,
  notedLines,
}: {
  value: string
  textareaRef: RefObject<HTMLTextAreaElement | null>
  mirrorRef: RefObject<HTMLDivElement | null>
  notedLines?: ReadonlySet<number>
}) {
  const text = useDeferredValue(value)
  const [caretLine, setCaretLine] = useState(0)

  // Two things measured from the textarea, both in ResizeObserver callbacks — they run after the browser's own
  // layout, so reading sizes there is free. Read in layout effects (as before 3.54.1), each read forced a layout of
  // the whole screen on top of the one the browser does anyway: opening the editor on a 600-line document spent
  // ~100 ms of its first frame on them, and the slide-in stuttered.
  // - The mirror's width = the textarea's text box: its content box (which leaves out a classic scrollbar; one that
  //   appears or goes away as the text grows changes it, so the observer sees it too) plus the padding, to the
  //   fraction of a pixel. It was `clientWidth`, which rounds: with a classic scrollbar at a page zoom (110 %,
  //   125 %…) the scrollbar is a fraction of a pixel wide, the mirror came out up to half a pixel off, lines that
  //   just fit wrapped in one and not the other, and from there every number sat rows away from its line.
  // - The scroll-driven animation maps 0–100 % of the scroll to 0…-max px: keep max current (typing changes the
  //   height — the input listener; the suggestion bar adds bottom padding and resizing changes both — the observer;
  //   text changed from outside, e.g. another tab's save — the effect on `text`, after the paint).
  // A layout effect only to observe before the first paint: it reads nothing. The mirror itself isn't observed: its
  // width changes inside the callback, and an observed element at the same depth would end in a "loop" error.
  useLayoutEffect(() => {
    const ta = textareaRef.current
    const mirror = mirrorRef.current
    if (!ta || !mirror) return
    let width = -1
    const ro = new ResizeObserver(([entry]) => {
      const cs = window.getComputedStyle(ta)
      const w = entry.contentBoxSize[0].inlineSize + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)
      if (w !== width) {
        width = w
        mirror.style.width = `${w}px`
        setTextBoxWidth(ta, w)
      }
      updateScrollMax(ta, mirror)
    })
    ro.observe(ta)
    const onInput = () => updateScrollMax(ta, mirror)
    ta.addEventListener('input', onInput)
    return () => {
      ro.disconnect()
      ta.removeEventListener('input', onInput)
    }
  }, [textareaRef, mirrorRef])
  useEffect(() => {
    if (textareaRef.current && mirrorRef.current) updateScrollMax(textareaRef.current, mirrorRef.current)
  }, [text, textareaRef, mirrorRef])

  useEffect(() => {
    const ta = textareaRef.current
    const mirror = mirrorRef.current
    if (!ta || !mirror) return
    const follow = () => {
      if (!SCROLL_LINKED) mirror.style.transform = `translate3d(0, ${-ta.scrollTop}px, 0)`
    }
    // The caret's line number is drawn brighter — where you are at a glance. Once per frame however many events
    // fire (a keystroke sends input, keyup and selectionchange), and the caret read once: `selectionStart` costs
    // time proportional to the text, so reading it for every newline made typing at the end of a 4,400-line
    // document take ~500 ms per key (pre-launch review).
    let frame = 0
    const caret = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const v = ta.value
        const end = ta.selectionStart
        let n = 0
        for (let i = v.indexOf('\n'); i !== -1 && i < end; i = v.indexOf('\n', i + 1)) n++
        setCaretLine(n)
      })
    }
    follow()
    caret()
    ta.addEventListener('scroll', follow, { passive: true })
    const CARET = ['select', 'keyup', 'pointerup', 'input', 'focus'] as const
    for (const ev of CARET) ta.addEventListener(ev, caret)
    // Arrow keys held down move the caret with no keyup until released.
    const onSelection = () => window.document.activeElement === ta && caret()
    window.document.addEventListener('selectionchange', onSelection)
    return () => {
      window.cancelAnimationFrame(frame)
      ta.removeEventListener('scroll', follow)
      for (const ev of CARET) ta.removeEventListener(ev, caret)
      window.document.removeEventListener('selectionchange', onSelection)
    }
  }, [textareaRef, mirrorRef])

  const pieces: string[] = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i += PIECE) pieces.push(lines.slice(i, i + PIECE).join('\n'))
  // Each piece gets its noted lines as a string, so a piece re-renders only when its own dots change.
  const noted = pieces.map(() => [] as number[])
  notedLines?.forEach((line) => noted[Math.floor(line / PIECE)]?.push(line))

  return (
    <div
      ref={mirrorRef}
      aria-hidden
      className={`line-mirror pointer-events-none absolute left-0 top-0 w-full select-none ${TEXT}`}
    >
      {pieces.map((p, i) => (
        <Piece key={i} text={p} first={i * PIECE} caret={caretLine >= i * PIECE && caretLine < (i + 1) * PIECE ? caretLine : -1} noted={noted[i].sort((a, b) => a - b).join(',')} />
      ))}
    </div>
  )
}

function updateScrollMax(ta: HTMLTextAreaElement, mirror: HTMLElement) {
  if (SCROLL_LINKED) mirror.style.setProperty('--scroll-max', String(Math.max(0, ta.scrollHeight - ta.clientHeight)))
}

const Piece = memo(function Piece({ text, first, caret, noted }: { text: string; first: number; caret: number; noted: string }) {
  const marks = noted ? new Set(noted.split(',').map(Number)) : null
  return text.split('\n').map((line, i) => (
    <div key={i} data-n={first + i + 1} data-caret={first + i === caret ? '' : undefined} data-note={marks?.has(first + i) ? '' : undefined}>
      {line || '​'}
    </div>
  ))
})

/**
 * The gutter with review notes (Implementation Context §54): pointing at a line's number shows a "+" by it, which
 * adds a note on that line. The line under the pointer is found from the mirror's line boxes (laid out already, so
 * reading them is cheap), in the same frame. A mouse convenience: the keyboard has ⌘/Ctrl + Alt + M and the palette,
 * so the button stays out of the Tab order.
 */
function GutterNote({
  textareaRef,
  mirrorRef,
  onLineNote,
  label,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>
  mirrorRef: RefObject<HTMLDivElement | null>
  onLineNote: (line: number) => void
  label?: (line: number) => string
}) {
  const [hover, setHover] = useState<{ line: number; top: number } | null>(null)
  const lineAt = (y: number) => {
    const ta = textareaRef.current
    const mirror = mirrorRef.current
    if (!ta || !mirror) return null
    const rows = mirror.children
    const at = y + ta.scrollTop
    let lo = 0
    let hi = rows.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if ((rows[mid] as HTMLElement).offsetTop <= at) lo = mid
      else hi = mid - 1
    }
    const row = rows[lo] as HTMLElement | undefined
    if (!row || at > row.offsetTop + row.offsetHeight || at < row.offsetTop) return null
    return { line: lo, top: row.offsetTop - ta.scrollTop }
  }
  useEffect(() => {
    const ta = textareaRef.current
    if (!ta) return
    const hide = () => setHover(null)
    ta.addEventListener('scroll', hide, { passive: true })
    return () => ta.removeEventListener('scroll', hide)
  }, [textareaRef])
  const name = hover && label ? label(hover.line + 1) : undefined
  return (
    <div
      className="relative w-(--gutter) shrink-0 font-mono text-base sm:text-sm"
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse') return
        const next = lineAt(e.clientY - e.currentTarget.getBoundingClientRect().top)
        setHover((h) => (h?.line === next?.line && h?.top === next?.top ? h : next))
      }}
      onPointerLeave={() => setHover(null)}
    >
      {hover && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={name}
          title={name}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onLineNote(hover.line)
            setHover(null)
          }}
          style={{ top: hover.top }}
          className="gutter-note anim-pop absolute left-2.5 inline-flex h-7 w-5 items-center justify-center rounded text-accent dark:text-dark-accent"
        >
          <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M8 3v10M3 8h10" />
          </svg>
        </button>
      )}
    </div>
  )
}
