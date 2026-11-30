/**
 * Review notes on a selection or a line (2026-11-30, Implementation Context §54). A note's target is the text it's
 * about, as a reader sees it — Markdown stripped, so a selection in the editor and the same words selected in the
 * preview are the same quote — plus a little text either side to tell repeats apart. It's found again by searching
 * the document's plain text (`plainText`), whose every character remembers its offset in the Markdown source.
 */

export interface NoteTarget {
  kind: 'selection' | 'line'
  /** The text the note is about, Markdown stripped, whitespace collapsed (≤ QUOTE_CHARS). */
  quote: string
  /** Plain text just before and after it (≤ CONTEXT_CHARS each): which of several equal quotes. */
  before: string
  after: string
}

/** Where a target is in the current source: offsets [from, to) and the 0-based line `from` is on. */
export interface NotePlace {
  from: number
  to: number
  line: number
  /** The 0-based line `to` ends on (a selection can span lines). */
  endLine: number
}

export const QUOTE_CHARS = 500
export const CONTEXT_CHARS = 32

export interface PlainText {
  /** The document as read: no Markdown syntax, every run of whitespace one space. */
  text: string
  /** For each character of `text`, its offset in the source. */
  map: number[]
}

/** Whitespace collapsed to single spaces and trimmed — how a quote is kept and compared. */
export const normalizeQuote = (s: string) => s.replace(/[\s ]+/g, ' ').trim()

const FENCE = /^ {0,3}(`{3,}|~{3,})/
const DELIMITER_ROW = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/
const RULE = /^ {0,3}([-*_])( *\1){2,} *$|^ {0,3}=+ *$/
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }
const ESCAPABLE = /[!-/:-@[-`{-~]/
const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c)

/**
 * The source as plain text, close to what the preview shows: block markers (headings, lists, quotes, task boxes),
 * fences, table rules and pipes, emphasis, code-span backticks, link and image syntax (the text stays, the URL goes),
 * autolink brackets, escapes and common entities are left out. Raw HTML stays (the preview shows it as text).
 */
export function plainText(source: string): PlainText {
  if (last?.source === source) return last.result
  const result = project(source)
  last = { source, result }
  return result
}
/** The last document's plain text: the outline, the gutter and the preview's underline all ask for the same one. */
let last: { source: string; result: PlainText } | null = null

function project(source: string): PlainText {
  const out: string[] = []
  const map: number[] = []
  let space = true // the last character out was whitespace (or nothing yet)
  const emit = (c: string, at: number) => {
    if (/[\s ]/.test(c)) {
      if (space) return
      out.push(' ')
      map.push(at)
      space = true
      return
    }
    out.push(c)
    map.push(at)
    space = false
  }
  const lines = source.split('\n')
  let offset = 0
  let fence: string | null = null
  let table = false
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n]
    const start = offset
    offset += line.length + 1
    const fenceMark = FENCE.exec(line)
    if (fence) {
      if (fenceMark && fenceMark[1][0] === fence[0] && fenceMark[1].length >= fence.length && !line.slice(fenceMark[0].length).trim()) fence = null
      else for (let i = 0; i < line.length; i++) emit(line[i], start + i)
      emit(' ', start + line.length)
      continue
    }
    if (fenceMark) {
      fence = fenceMark[1]
      emit(' ', start)
      continue
    }
    if (!line.trim()) table = false
    if (DELIMITER_ROW.test(line) && line.includes('-') && (line.includes('|') || table)) {
      table = true
      emit(' ', start)
      continue
    }
    if (RULE.test(line)) {
      emit(' ', start)
      continue
    }
    const next = lines[n + 1]
    if (!table && next !== undefined && line.includes('|') && DELIMITER_ROW.test(next) && next.includes('-')) table = true
    inline(line, start, block(line), table, emit)
    emit(' ', start + line.length)
  }
  const text = out.join('').trimEnd()
  return { text, map: map.slice(0, text.length) }
}

/** Where a line's text starts after its block markers: `> `, list bullets and numbers, `[ ]`, `#`s. */
function block(line: string): number {
  let i = 0
  for (;;) {
    const rest = line.slice(i)
    const m = /^[ \t]*(>[ \t]?|[-*+][ \t]+|\d{1,9}[.)][ \t]+|\[[ xX]\][ \t]+|#{1,6}(?:[ \t]+|$))/.exec(rest)
    if (!m || !m[0].length) return i + (/^[ \t]*/.exec(rest)?.[0].length ?? 0)
    i += m[0].length
  }
}

function inline(line: string, start: number, from: number, table: boolean, emit: (c: string, at: number) => void) {
  // A closing run of #s on a heading isn't text.
  let end = line.length
  if (/^[ \t]*(>[ \t]?)*#{1,6}[ \t]/.test(line)) {
    const m = /[ \t]+#+[ \t]*$/.exec(line)
    if (m) end = m.index
  }
  const skip = new Uint8Array(end)
  const text = line.slice(0, end)
  // Links and images: keep the text, drop `![`, `[`, `](url)` / `][ref]`.
  for (const m of text.matchAll(/(!?)\[((?:\\.|[^\]\\])*)\](\([^)]*\)|\[[^\]]*\])/g)) {
    const at = m.index
    const open = at + m[1].length
    for (let i = at; i <= open; i++) skip[i] = 1
    const close = open + 1 + m[2].length
    for (let i = close; i < at + m[0].length; i++) skip[i] = 1
  }
  // Autolinks: <https://…>, <name@host>.
  for (const m of text.matchAll(/<((?:https?|mailto|ftp):[^\s<>]*|[^\s<>@]+@[^\s<>]+)>/g)) {
    skip[m.index] = 1
    skip[m.index + m[0].length - 1] = 1
  }
  let code = 0 // inside a code span opened by this many backticks
  for (let i = from; i < end; i++) {
    const c = text[i]
    if (c === '`') {
      let run = 1
      while (text[i + run] === '`') run++
      if (code === run) code = 0
      else if (!code && text.indexOf('`'.repeat(run), i + run) !== -1) code = run
      else for (let k = 0; k < run; k++) emit('`', start + i + k)
      i += run - 1
      continue
    }
    if (code) {
      emit(c, start + i)
      continue
    }
    if (skip[i]) continue
    if (c === '\\' && i + 1 < end && ESCAPABLE.test(text[i + 1])) {
      emit(text[i + 1], start + i + 1)
      i++
      continue
    }
    if (c === '*' || c === '~' || (c === '_' && !(isWordChar(text[i - 1]) && isWordChar(text[i + 1])))) {
      let run = 1
      while (text[i + run] === c) run++
      const lone = c === '*' && run === 1 && text[i - 1] === ' ' && text[i + 1] === ' '
      if (lone || (c === '~' && run === 1)) emit(c, start + i)
      i += run - 1
      continue
    }
    if (c === '|' && table) {
      emit(' ', start + i)
      continue
    }
    if (c === '&') {
      const m = /^&(#?\w+);/.exec(text.slice(i))
      const ch = m && (ENTITIES[m[1]] ?? (m[1].startsWith('#') ? String.fromCodePoint(Number(m[1].slice(1).replace(/^x/i, '0x'))) : undefined))
      if (m && ch) {
        emit(ch, start + i)
        i += m[0].length - 1
        continue
      }
    }
    emit(c, start + i)
  }
}

/** The plain-text index of the first character at or after source offset `at`. */
function plainIndex(p: PlainText, at: number): number {
  let lo = 0
  let hi = p.map.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (p.map[mid] < at) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** A target for source offsets [from, to): its plain text and context. Null when it holds no text. */
export function targetAt(p: PlainText, from: number, to: number, kind: NoteTarget['kind']): NoteTarget | null {
  let a = plainIndex(p, from)
  let b = plainIndex(p, to)
  while (a < b && p.text[a] === ' ') a++
  while (b > a && p.text[b - 1] === ' ') b--
  if (a >= b) return null
  b = Math.min(b, a + QUOTE_CHARS)
  return { kind, quote: p.text.slice(a, b).trimEnd(), before: p.text.slice(Math.max(0, a - CONTEXT_CHARS), a), after: p.text.slice(b, b + CONTEXT_CHARS) }
}

/** A line's target (0-based line), or null for a blank one. */
export function lineTarget(source: string, p: PlainText, line: number): NoteTarget | null {
  const lines = source.split('\n')
  if (line < 0 || line >= lines.length) return null
  let from = 0
  for (let i = 0; i < line; i++) from += lines[i].length + 1
  return targetAt(p, from, from + lines[line].length, 'line')
}

/**
 * A target from text selected in the preview: `quote` as the page shows it, the `k`-th occurrence (0-based) counted
 * from the start of the source line `line` (the selection's block). Null when the plain text doesn't have it.
 */
export function targetFromQuote(source: string, p: PlainText, quote: string, line: number, k: number): { target: NoteTarget; place: NotePlace } | null {
  const q = normalizeQuote(quote).slice(0, QUOTE_CHARS).trimEnd()
  if (!q) return null
  const lineStart = lineOffset(source, line)
  let i = p.text.indexOf(q, plainIndex(p, lineStart))
  for (let n = 0; n < k && i !== -1; n++) i = p.text.indexOf(q, i + 1)
  if (i === -1) return null
  const place = placeOf(source, p, i, q.length)
  const target = targetAt(p, place.from, place.to, 'selection')
  return target && { target, place }
}

function lineOffset(source: string, line: number): number {
  let at = 0
  for (let n = 0; n < line; n++) {
    const nl = source.indexOf('\n', at)
    if (nl === -1) return source.length
    at = nl + 1
  }
  return at
}

const lineOf = (source: string, at: number) => {
  let n = 0
  for (let i = source.indexOf('\n'); i !== -1 && i < at; i = source.indexOf('\n', i + 1)) n++
  return n
}

/** How well an occurrence's surroundings match the target's: characters agreeing either side. */
function contextScore(p: PlainText, i: number, t: NoteTarget): number {
  let s = 0
  for (let k = 1; k <= t.before.length && p.text[i - k] === t.before[t.before.length - k]; k++) s++
  const end = i + t.quote.length
  for (let k = 0; k < t.after.length && p.text[end + k] === t.after[k]; k++) s++
  return s
}

/** Every occurrence of the target's quote, as plain-text indices. */
function occurrences(p: PlainText, t: NoteTarget): number[] {
  const found: number[] = []
  if (!t.quote) return found
  for (let i = p.text.indexOf(t.quote); i !== -1; i = p.text.indexOf(t.quote, i + 1)) found.push(i)
  return found
}

export function placeOf(source: string, p: PlainText, i: number, length: number): NotePlace {
  const from = p.map[i]
  const to = p.map[i + length - 1] + 1
  return { from, to, line: lineOf(source, from), endLine: lineOf(source, to - 1) }
}

/**
 * Where a target is now. `within` = its section's source offsets [from, to): the occurrence there whose
 * surroundings match best → `{ place }`. None there: the only occurrence in the whole document → `{ place, moved }`
 * (its section changes). Else null — the text changed.
 */
export function findTarget(source: string, p: PlainText, t: NoteTarget, within: { from: number; to: number } | null): { place: NotePlace; moved: boolean } | null {
  const all = occurrences(p, t)
  if (within) {
    let best = -1
    let bestScore = -1
    for (const i of all) {
      if (p.map[i] < within.from || p.map[i] >= within.to) continue
      const s = contextScore(p, i, t)
      if (s > bestScore) {
        best = i
        bestScore = s
      }
    }
    if (best !== -1) return { place: placeOf(source, p, best, t.quote.length), moved: false }
  }
  return all.length === 1 ? { place: placeOf(source, p, all[0], t.quote.length), moved: true } : null
}

export function isTarget(x: unknown): x is NoteTarget {
  const t = x as NoteTarget
  return !!t && (t.kind === 'selection' || t.kind === 'line') && typeof t.quote === 'string' && !!t.quote && typeof t.before === 'string' && typeof t.after === 'string'
}
