import { elementForLine } from '../hooks/useOutlineNav'
import { CONTEXT_CHARS, normalizeQuote, QUOTE_CHARS, targetFromQuote, type NotePlace, type NoteTarget, type PlainText } from './noteTargets'

/**
 * Review notes on text, in the rendered preview (Implementation Context §54): the text a selection there is about, and
 * where a note's text is — underlined with the CSS Custom Highlight API (no DOM change: the preview's cached Markdown
 * trees stay as they are). Browsers without the API show no underline; everything else works.
 *
 * The page's text is read the way `plainText` reads the source — whitespace collapsed, one space between blocks, no
 * text from controls (copy buttons, the heading's "+ Note") — so a quote compares the same on both sides.
 */

const SKIP = 'button, svg, script, style, textarea, .sr-only, [aria-hidden="true"]'
const BLOCK = 'p, li, td, th, h1, h2, h3, h4, h5, h6, pre, blockquote, dt, dd, figcaption'
/** How much page text is read from a block on: a quote is at most 500 characters, plus its repeats in the block. */
const READ_LIMIT = 20_000

interface PageText {
  text: string
  /** Where each character of `text` is on the page. */
  points: { node: Text; offset: number }[]
}

/** The page's text from `from` (its start) on, through the rest of `root`. */
function pageText(root: HTMLElement, from: Node): PageText {
  const doc = root.ownerDocument
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  })
  walker.currentNode = from
  const out: string[] = []
  const points: PageText['points'] = []
  let space = true
  let lastBlock: Element | null = null
  const first = from.nodeType === Node.TEXT_NODE ? (from as Text) : null
  for (let node = first ?? (walker.nextNode() as Text | null); node && out.length < READ_LIMIT; node = walker.nextNode() as Text | null) {
    if (!root.contains(node)) break
    const block = node.parentElement?.closest(BLOCK) ?? null
    if (block !== lastBlock && !space && out.length) {
      out.push(' ')
      points.push({ node, offset: 0 })
      space = true
    }
    lastBlock = block
    const v = node.data
    for (let i = 0; i < v.length; i++) {
      const c = v[i]
      if (/[\s ]/.test(c)) {
        if (space) continue
        out.push(' ')
        space = true
      } else {
        out.push(c)
        space = false
      }
      points.push({ node, offset: i })
    }
  }
  return { text: out.join(''), points }
}

/** The index in `page` of the first character at or after the boundary (node, offset), in document order. */
function indexAt(page: PageText, node: Node, offset: number): number {
  const range = node.ownerDocument!.createRange()
  range.setStart(node, offset)
  let lo = 0
  let hi = page.points.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    const p = page.points[mid]
    // comparePoint: -1 = the character is before the boundary.
    if (range.comparePoint(p.node, p.offset) < 0) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** The page's block that starts at a source line (the preview's `data-line` is that line + 1). */
const blockOf = (node: Node, root: HTMLElement): HTMLElement | null => {
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
  const block = el?.closest<HTMLElement>('[data-line]')
  return block && root.contains(block) ? block : null
}

/**
 * A note's target from what's selected in the preview: the selected text, found in the source from the line of the
 * block it starts in (the k-th time it appears from there, as on the page). When the source's plain text doesn't
 * match the page's (a construct the stripping reads differently), the quote is kept as the page shows it.
 */
export function selectionTarget(root: HTMLElement, range: Range, source: string, plain: PlainText): { target: NoteTarget; line: number } | null {
  const block = blockOf(range.startContainer, root)
  if (!block || !root.contains(range.endContainer)) return null
  const line = Number(block.dataset.line) - 1
  const page = pageText(root, block)
  let a = indexAt(page, range.startContainer, range.startOffset)
  let b = indexAt(page, range.endContainer, range.endOffset)
  while (a < b && page.text[a] === ' ') a++
  while (b > a && page.text[b - 1] === ' ') b--
  if (a >= b) return null
  const quote = normalizeQuote(page.text.slice(a, Math.min(b, a + QUOTE_CHARS)))
  let k = 0
  for (let i = page.text.indexOf(quote); i !== -1 && i < a; i = page.text.indexOf(quote, i + 1)) k++
  const found = targetFromQuote(source, plain, quote, line, k)
  if (found) return { target: found.target, line: found.place.line }
  return {
    target: { kind: 'selection', quote, before: page.text.slice(Math.max(0, a - CONTEXT_CHARS), a), after: page.text.slice(a + quote.length, a + quote.length + CONTEXT_CHARS) },
    line,
  }
}

/** The page range of a note's text: from the block at its line, the occurrence its source position says. */
export function rangeOf(root: HTMLElement, place: NotePlace, quote: string, source: string, plain: PlainText): Range | null {
  const block = elementForLine(root, place.line)
  if (!block) return null
  const blockLine = Number(block.dataset.line) - 1
  // How many times the quote appears in the source between the block's start and the note's text.
  let lineStart = 0
  for (let n = 0; n < blockLine; n++) lineStart = source.indexOf('\n', lineStart) + 1
  let k = 0
  for (let i = plain.text.indexOf(quote); i !== -1 && plain.map[i] < place.from; i = plain.text.indexOf(quote, i + 1)) if (plain.map[i] >= lineStart) k++
  const page = pageText(root, block)
  let i = page.text.indexOf(quote)
  for (let n = 0; n < k && i !== -1; n++) i = page.text.indexOf(quote, i + 1)
  if (i === -1) return null
  const start = page.points[i]
  const end = page.points[i + quote.length - 1]
  const range = root.ownerDocument.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(end.node, end.offset + 1)
  return range
}

type HighlightRegistry = Map<string, unknown>
const registry = (): HighlightRegistry | null =>
  typeof CSS !== 'undefined' && 'highlights' in CSS && typeof (globalThis as { Highlight?: unknown }).Highlight === 'function'
    ? (CSS as unknown as { highlights: HighlightRegistry }).highlights
    : null

/** Whether this browser can underline text without changing the page (CSS Custom Highlight API). */
export const canHighlight = () => registry() !== null

/** Underline these ranges under `name` (`::highlight(name)` in index.css); no ranges clears it. */
export function setHighlight(name: string, ranges: Range[]): void {
  const r = registry()
  if (!r) return
  if (!ranges.length) {
    r.delete(name)
    return
  }
  const H = (globalThis as unknown as { Highlight: new (...ranges: Range[]) => unknown }).Highlight
  r.set(name, new H(...ranges))
}
