import { diffArrays, diffWordsWithSpace } from 'diff'
import { plainHeading } from '../assist/sections'

/**
 * Bringing the AI's reply back (Review notes v1.1, part 3; Implementation Context §55): the reply pasted in, cleaned
 * up, laid over the document (whole, or only the sections it changed), and cut into changes to accept or reject one
 * by one — each matched to the review notes it answers. Pure: the review screen (`ReplyReview`) holds the state, and
 * the reply is never stored. Loaded with that screen (it brings jsdiff), not with the document view.
 */

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/

/** Chatter around a reply, in either language: an opening line, a closing offer. */
const OPENING = /^(here(['’]s| is| are)|sure\b|certainly|of course|absolutely|below\b|i(['’]ve| have) (revised|updated|made|applied|changed|edited)|the (revised|updated)|aqui (está|estão)|claro\b|segue\b|abaixo\b|com certeza|pronto\b|fiz as|revisei|atualizei)/i
const CLOSING = /^(let me know|i(['’]ve| have) (made|kept|left|changed|applied|updated)|hope\b|if you|feel free|would you like|these changes|summary of (the )?changes|changes made|what changed|me avise|me diga|se quiser|se precisar|espero|fiz |quer que|resumo das (mudanças|alterações)|alterações feitas|o que mudou)/i

/**
 * The document inside a reply: the content of its one ```markdown fence when it has exactly one (whatever is said
 * around it is chatter); else the reply with an opening line before its first heading and a closing paragraph after
 * its text dropped — only when they read as chatter. Line endings become LF.
 */
export function unwrapReply(reply: string): string {
  const text = reply.replace(/\r\n?/g, '\n')
  const lines = text.split('\n')
  const fences: { from: number; to: number }[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = FENCE.exec(lines[i])
    if (!m) continue
    const mark = m[1]
    let end = -1
    for (let j = i + 1; j < lines.length; j++) {
      const c = FENCE.exec(lines[j])
      if (c && c[1][0] === mark[0] && c[1].length >= mark.length && !c[2].trim()) {
        end = j
        break
      }
    }
    if (/^\s*(markdown|md)\s*$/i.test(m[2])) fences.push({ from: i, to: end === -1 ? lines.length : end })
    if (end === -1) break
    i = end
  }
  if (fences.length === 1) return trimBlank(lines.slice(fences[0].from + 1, fences[0].to)).join('\n')
  return dropChatter(lines).join('\n')
}

function trimBlank(lines: string[]): string[] {
  let a = 0
  let b = lines.length
  while (a < b && !lines[a].trim()) a++
  while (b > a && !lines[b - 1].trim()) b--
  return lines.slice(a, b)
}

function dropChatter(all: string[]): string[] {
  let lines = trimBlank(all)
  const firstHeading = lines.findIndex((l) => HEADING.test(l))
  // An opening paragraph before the first heading: dropped when it reads as chatter or ends with a colon.
  if (firstHeading > 0) {
    const before = lines.slice(0, firstHeading).join(' ').trim()
    if (before && (OPENING.test(before) || /:$/.test(before)) && lines.slice(0, firstHeading).filter((l) => l.trim()).length <= 3) lines = lines.slice(firstHeading)
  }
  // A closing paragraph (after a blank line, maybe after a rule): dropped when it reads as chatter.
  for (let k = 0; k < 2; k++) {
    let end = lines.length
    let start = end
    while (start > 0 && lines[start - 1].trim()) start--
    const para = lines.slice(start, end).join(' ').trim()
    if (start > 0 && para && CLOSING.test(para.replace(/^[*_]+/, ''))) {
      lines = trimBlank(lines.slice(0, start))
      if (/^ {0,3}([-*_])( *\1){2,} *$/.test(lines[lines.length - 1] ?? '')) lines = trimBlank(lines.slice(0, -1))
      end = lines.length
    } else break
  }
  return lines
}

const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t#]*$/

export interface Heading {
  line: number
  level: number
  /** Plain text (Markdown stripped). */
  text: string
}

/** ATX headings outside fenced code. */
export function headingsOf(lines: string[]): Heading[] {
  const out: Heading[] = []
  let fence: string | null = null
  lines.forEach((l, line) => {
    const f = FENCE.exec(l)
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null
      return
    }
    if (f) {
      fence = f[1]
      return
    }
    const m = HEADING.exec(l)
    if (m) out.push({ line, level: m[1].length, text: plainHeading(m[2]) })
  })
  return out
}

/** A heading's section: its line to the line before the next heading at its level or above, trailing blanks out. */
function sectionEnd(lines: string[], heads: Heading[], k: number): number {
  let end = lines.length
  for (let j = k + 1; j < heads.length; j++)
    if (heads[j].level <= heads[k].level) {
      end = heads[j].line
      break
    }
  while (end > heads[k].line + 1 && !lines[end - 1].trim()) end--
  return end
}

export type ReplyMode = 'full' | 'changed'

/**
 * Whether a reply is the whole document or only the sections it changed: whole when it has most of the document's
 * headings (60 %) or most of its length; else the changed sections. The review screen lets the reader switch.
 */
export function detectMode(original: string, reply: string): ReplyMode {
  const a = original.split('\n')
  const b = reply.split('\n')
  const ours = headingsOf(a)
  if (!ours.length) return 'full'
  const theirs = new Set(headingsOf(b).map((h) => `${h.level}|${h.text}`))
  const kept = ours.filter((h) => theirs.has(`${h.level}|${h.text}`)).length
  return kept >= 0.6 * ours.length || b.length >= 0.7 * a.length ? 'full' : 'changed'
}

/**
 * The document with a changed-sections reply laid over it: each section of the reply replaces the document's section
 * with the same heading (level and text; of several, one with a note first — `noted` holds their heading lines — else
 * the first not yet replaced). A section the document doesn't have goes in after the one before it in the reply (at
 * the end when it's the first). Text before the reply's first heading is ignored.
 */
export function spliceSections(original: string, reply: string, noted: ReadonlySet<number> = new Set()): string {
  const a = original.split('\n')
  const b = reply.split('\n')
  const ours = headingsOf(a)
  const theirs = headingsOf(b)
  if (!theirs.length) return original
  // The reply in chunks: a heading and everything under it, down to the next heading at its level or above.
  const chunks: { head: Heading; lines: string[] }[] = []
  for (let k = 0; k < theirs.length; ) {
    let j = k + 1
    while (j < theirs.length && theirs[j].level > theirs[k].level) j++
    const end = j < theirs.length ? theirs[j].line : b.length
    chunks.push({ head: theirs[k], lines: trimBlank(b.slice(theirs[k].line, end)) })
    k = j
  }
  const used = new Set<number>()
  const edits: { from: number; to: number; lines: string[] }[] = []
  let after = a.length // where a new section goes: after the last one placed
  let lastEnd = -1
  for (const c of chunks) {
    const same = ours.flatMap((h, k) => (h.level === c.head.level && h.text === c.head.text && !used.has(k) ? [k] : []))
    const k = same.find((i) => noted.has(ours[i].line)) ?? same[0]
    if (k === undefined) {
      const at = lastEnd === -1 ? after : lastEnd
      edits.push({ from: at, to: at, lines: ['', ...c.lines] })
      continue
    }
    used.add(k)
    const end = sectionEnd(a, ours, k)
    edits.push({ from: ours[k].line, to: end, lines: c.lines })
    lastEnd = end
    after = end
  }
  // Bottom up, so earlier offsets stay right; insertions at the same place keep the reply's order.
  const out = [...a]
  edits
    .map((e, i) => ({ ...e, i }))
    .sort((x, y) => y.from - x.from || y.i - x.i)
    .forEach((e) => out.splice(e.from, e.to - e.from, ...e.lines))
  return out.join('\n')
}

/** `proposed` ending as `original` does: with its final line breaks, or without. */
export function sameEnding(original: string, proposed: string): string {
  const tail = /\n*$/.exec(original)![0]
  return proposed.replace(/\n*$/, '') + tail
}

export interface Hunk {
  id: number
  /** The document's lines it replaces: [oldStart, oldEnd) (equal for an insertion before oldStart). */
  oldStart: number
  oldEnd: number
  removed: string[]
  added: string[]
  /** Inserts a section the document doesn't have. */
  newSection: boolean
}

/** The changes between the document and the proposed text, line by line; a run of changed lines is one hunk. */
export function buildHunks(original: string, proposed: string): Hunk[] {
  const a = original.split('\n')
  const b = proposed.split('\n')
  const known = new Set(headingsOf(a).map((h) => h.text))
  const hunks: Hunk[] = []
  let line = 0
  let open: Hunk | null = null
  for (const part of diffArrays(a, b)) {
    if (!part.added && !part.removed) {
      open = null
      line += part.value.length
      continue
    }
    if (!open) {
      open = { id: hunks.length, oldStart: line, oldEnd: line, removed: [], added: [], newSection: false }
      hunks.push(open)
    }
    if (part.removed) {
      open.removed.push(...part.value)
      line += part.value.length
      open.oldEnd = line
    } else open.added.push(...part.value)
  }
  for (const h of hunks) {
    const first = h.added.find((l) => l.trim())
    const m = first !== undefined && !h.removed.some((l) => l.trim()) ? HEADING.exec(first) : null
    h.newSection = !!m && !known.has(plainHeading(m[2]))
  }
  return hunks
}

/** The document with the accepted hunks applied (the others left as they are). */
export function applyHunks(original: string, hunks: Hunk[], accepted: ReadonlySet<number>): string {
  const a = original.split('\n')
  const out: string[] = []
  let line = 0
  for (const h of hunks) {
    if (!accepted.has(h.id)) continue
    out.push(...a.slice(line, h.oldStart), ...h.added)
    line = h.oldEnd
  }
  out.push(...a.slice(line))
  return out.join('\n')
}

/** A note's lines in the document: its text's lines, else its section's (both inclusive). */
export interface NoteSpan {
  id: string
  /** Lines of the text it's on (a note on a selection or a line that was found). */
  text?: { from: number; to: number }
  /** Its section's lines, subsections included. */
  section?: { from: number; to: number }
}

/**
 * Which hunks answer which note: a note on text, the hunks touching its lines — or, when none do, those in its
 * section; a note on a section, the hunks in it. An insertion belongs where the text before it is: past the blank
 * lines that end a section (a paragraph added at a section's end lands after them). A hunk that answers no note is
 * a change nobody asked for.
 */
export function matchHunks(hunks: Hunk[], spans: NoteSpan[], lines: string[] = []): { byNote: Map<string, number[]>; unasked: number[] } {
  const at = (h: Hunk) => {
    let k = Math.max(0, h.oldStart - 1)
    while (k > 0 && lines[k] !== undefined && !lines[k].trim()) k--
    return k
  }
  const touches = (h: Hunk, r: { from: number; to: number }) => (h.oldEnd > h.oldStart ? h.oldStart <= r.to && h.oldEnd - 1 >= r.from : at(h) >= r.from && at(h) <= r.to)
  const byNote = new Map<string, number[]>()
  const asked = new Set<number>()
  for (const s of spans) {
    let ids = s.text ? hunks.filter((h) => touches(h, s.text!)).map((h) => h.id) : []
    if (!ids.length && s.section) ids = hunks.filter((h) => touches(h, s.section!)).map((h) => h.id)
    byNote.set(s.id, ids)
    ids.forEach((id) => asked.add(id))
  }
  return { byNote, unasked: hunks.filter((h) => !asked.has(h.id)).map((h) => h.id) }
}

/** Words added and removed inside a changed line pair, for showing what changed in a paragraph. */
export const wordDiff = (before: string, after: string) => diffWordsWithSpace(before, after)
