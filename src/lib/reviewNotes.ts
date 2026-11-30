import type { OutlineItem } from '../assist/outline'
import { plainHeading } from '../assist/sections'
import type { NotesT } from './notesText'
import { findTarget, isTarget, plainText, type NotePlace, type NoteTarget } from './noteTargets'
import { isWiped, NOTES_PREFIX } from './storage'

export { NOTES_PREFIX }

/**
 * Review notes: your notes on a document's sections, kept next to it and handed to an AI as one precise edit request
 * ("Copy for AI"). The AI writes the Markdown; you review it here, section by section, and send back what to change.
 *
 * - Kept per document in this browser (`marksage:notes:<id>`), never written into the .md, removed with the document.
 * - A note hangs on its section's heading path (`AIF-C01 › Exam facts`), so it follows the section when text around
 *   it changes. A renamed or moved heading is found again when its own text is unique at that level; otherwise the
 *   note is "orphaned" — listed apart, ready to attach to another section, never dropped.
 * - A note can also be on a selection or a line (`target`, lib/noteTargets): found in its section; else, when the text
 *   is now only elsewhere, moved there (with its section); else "Text changed", still on its section.
 */

export interface NoteAnchor {
  /** Headings from the top level down to the section, as plain text. */
  path: string[]
  level: number
  /** Among sections with this same path, which one (0 = the first). */
  occurrence: number
}

export interface ReviewNote {
  id: string
  anchor: NoteAnchor
  text: string
  /** On a selection or a line, not the whole section (v1.1). */
  target?: NoteTarget
  /** The AI's change for it was accepted (v1.1: bringing the reply back). Kept, left out of Copy for AI. */
  done?: boolean
  createdAt: number
  updatedAt: number
}

export const NOTES_LIMIT = 200
export const NOTE_CHARS = 2000

const keyFor = (docId: string) => `${NOTES_PREFIX}${docId}`

const isNote = (n: unknown): n is ReviewNote => {
  const x = n as ReviewNote
  return (
    !!x &&
    typeof x.id === 'string' &&
    typeof x.text === 'string' &&
    !!x.anchor &&
    Array.isArray(x.anchor.path) &&
    x.anchor.path.every((p) => typeof p === 'string') &&
    typeof x.anchor.level === 'number' &&
    typeof x.anchor.occurrence === 'number'
  )
}

/** A target that doesn't read right is dropped (the note stays, on its section). */
const withValidTarget = (n: ReviewNote): ReviewNote => {
  if (n.target === undefined || isTarget(n.target)) return n
  const { target: _, ...rest } = n
  return rest
}

export function loadNotes(docId: string): ReviewNote[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(keyFor(docId)) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isNote).map(withValidTarget).slice(0, NOTES_LIMIT) : []
  } catch {
    return []
  }
}

/** Saves the document's notes (no notes: no key). False when the browser refused it. */
export function saveNotes(docId: string, notes: ReviewNote[]): boolean {
  if (isWiped()) return true
  try {
    if (notes.length) localStorage.setItem(keyFor(docId), JSON.stringify(notes))
    else localStorage.removeItem(keyFor(docId))
    return true
  } catch {
    return false
  }
}

const norm = (heading: string) => plainHeading(heading)
const pathKey = (path: string[], occurrence: number) => `${JSON.stringify(path)}#${occurrence}`

/** Every outline item's heading path and occurrence, in order. */
export function sectionAnchors(items: OutlineItem[]): NoteAnchor[] {
  const stack: { level: number; text: string }[] = []
  const seen = new Map<string, number>()
  return items.map((item) => {
    while (stack.length && stack[stack.length - 1].level >= item.level) stack.pop()
    stack.push({ level: item.level, text: norm(item.heading) })
    const path = stack.map((s) => s.text)
    const k = JSON.stringify(path)
    const occurrence = seen.get(k) ?? 0
    seen.set(k, occurrence + 1)
    return { path, level: item.level, occurrence }
  })
}

export interface ResolvedNotes {
  /** Outline item index → its notes: the section's own first, then those on its text in document order. */
  byItem: Map<number, ReviewNote[]>
  /** Notes whose section can't be found any more. */
  orphans: ReviewNote[]
  /** Notes found again under a renamed or moved heading — or their text in another section — with their new anchor (to save). */
  moved: ReviewNote[]
  /** Notes on a selection or a line: where that text is now, or null when it changed (the note stays on its section). */
  places: Map<string, NotePlace | null>
}

/**
 * Where each note is now. Its section, in order: the same path (and occurrence); else the only section at the same
 * level whose own heading is the note's last heading (renamed parent, moved section); else orphaned. A note on text
 * (`target`) is then looked for in that section; else, when the text is now in one place only, it moves there; else
 * it stays put as "Text changed" — or, with no section either, orphaned.
 */
export function resolveNotes(notes: ReviewNote[], items: OutlineItem[], text = ''): ResolvedNotes {
  const anchors = sectionAnchors(items)
  const byKey = new Map(anchors.map((a, i) => [pathKey(a.path, a.occurrence), i]))
  const byItem = new Map<number, ReviewNote[]>()
  const orphans: ReviewNote[] = []
  const moved: ReviewNote[] = []
  const places = new Map<string, NotePlace | null>()
  const put = (i: number, n: ReviewNote) => byItem.set(i, [...(byItem.get(i) ?? []), n])
  let plain: ReturnType<typeof plainText> | null = null
  let sections: { from: number; to: number }[] | null = null
  const lines = text.split('\n')
  const starts: number[] = []
  for (let i = 0, at = 0; i < lines.length; at += lines[i].length + 1, i++) starts.push(at)
  // A section's source offsets; the first one also holds whatever comes before it (an intro under no heading).
  const sectionOffsets = (index: number) => {
    sections ??= items.map((_, i) => {
      const r = sectionRange(items, i, lines)
      return { from: i === 0 ? 0 : starts[r.from], to: (starts[r.to + 1] ?? text.length + 1) - 1 }
    })
    return sections[index]
  }
  const innermost = (line: number) => {
    let index = 0
    items.forEach((item, i) => {
      if (item.line <= line) index = i
    })
    return index
  }
  for (const n of notes) {
    const exact = byKey.get(pathKey(n.anchor.path, n.anchor.occurrence))
    let index = exact
    let note = n
    if (index === undefined) {
      const own = n.anchor.path[n.anchor.path.length - 1]
      const same = anchors.flatMap((a, i) => (a.level === n.anchor.level && a.path[a.path.length - 1] === own ? [i] : []))
      if (same.length === 1) {
        index = same[0]
        note = { ...n, anchor: anchors[index] }
      }
    }
    if (n.target && items.length) {
      plain ??= plainText(text)
      const found = findTarget(text, plain, n.target, index === undefined ? null : sectionOffsets(index))
      if (found) {
        places.set(n.id, found.place)
        if (found.moved) {
          index = innermost(found.place.line)
          note = { ...n, anchor: anchors[index] }
        }
      } else places.set(n.id, null)
    }
    if (index === undefined) {
      places.delete(n.id)
      orphans.push(n)
      continue
    }
    put(index, note)
    if (note !== n) moved.push(note)
  }
  // The section's own notes first, then those on its text in document order; "Text changed" last.
  const order = (n: ReviewNote) => (!n.target ? -1 : (places.get(n.id)?.from ?? Number.MAX_SAFE_INTEGER))
  for (const [i, list] of byItem) if (list.some((n) => n.target)) byItem.set(i, [...list].sort((a, b) => order(a) - order(b)))
  return { byItem, orphans, moved, places }
}

/**
 * A section's source lines (0-based, inclusive): its heading down to the line before the next heading at its level or
 * above — subsections included, as "a section" means in Markdown — without trailing blank lines.
 */
export function sectionRange(items: OutlineItem[], index: number, lines: string[]): { from: number; to: number } {
  const item = items[index]
  let end = lines.length
  for (let j = index + 1; j < items.length; j++)
    if (items[j].level <= item.level) {
      end = items[j].line
      break
    }
  let to = end - 1
  while (to > item.line && !lines[to].trim()) to--
  return { from: item.line, to }
}

/** A fence that can't be closed by anything inside `text`. */
function fenceFor(text: string): string {
  let longest = 0
  for (const m of text.matchAll(/^ {0,3}(`{3,}|~{3,})/gm)) if (m[1][0] === '`') longest = Math.max(longest, m[1].length)
  return '`'.repeat(Math.max(3, longest + 1))
}

export interface PromptOptions {
  /** After each note, the section's Markdown — for an AI that no longer has the document. */
  includeText: boolean
  /** Ask for only the changed sections, not the whole document. */
  onlyChanged: boolean
}

/**
 * "Copy for AI": an instruction, the document's name and size, then each note under its section's path and lines —
 * a note on text says where and what: `- Line 146, “quote”: note`. Notes on removed sections come last, under their
 * old path. In the app's language; `untitled` names a document that has no file name.
 */
export function notesPrompt(args: {
  notes: ResolvedNotes
  items: OutlineItem[]
  text: string
  filename: string | null
  untitled: string
  options: PromptOptions
  t: NotesT
}): string {
  const { notes, items, text, filename, untitled, options, t } = args
  const lines = text.split('\n')
  const anchors = sectionAnchors(items)
  const out: string[] = [
    t('notes.prompt.intro'),
    t('notes.prompt.keep'),
    t(options.onlyChanged ? 'notes.prompt.replyChanged' : 'notes.prompt.replyFull'),
    '',
    t('notes.prompt.document', { name: filename ?? untitled, lines: String(lines.length) }),
    '',
    `## ${t('notes.prompt.notes')}`,
    '',
  ]
  // Done notes (their change accepted) aren't asked for again.
  const open = (list: ReviewNote[] = []) => list.filter((n) => !n.done)
  const sections = [...notes.byItem.keys()].filter((i) => open(notes.byItem.get(i)).length).sort((a, b) => a - b)
  sections.forEach((index, k) => {
    const { from, to } = sectionRange(items, index, lines)
    out.push(`${k + 1}. § ${anchors[index].path.join(' › ')} (${t('notes.prompt.lines', { from: String(from + 1), to: String(to + 1) })})`)
    for (const n of open(notes.byItem.get(index))) out.push(...bullet(n.text, '   ', where(n, notes.places, t)))
    if (options.includeText) {
      const body = lines.slice(from, to + 1).join('\n')
      const fence = fenceFor(body)
      out.push('', `   ${fence}markdown`, ...body.split('\n').map((l) => (l ? `   ${l}` : '')), `   ${fence}`)
    }
    out.push('')
  })
  if (open(notes.orphans).length) {
    out.push(`## ${t('notes.prompt.orphans')}`, '')
    for (const n of open(notes.orphans)) out.push(`- § ${n.anchor.path.join(' › ')}`, ...bullet(n.text, '  ', where(n, notes.places, t)))
    out.push('')
  }
  return out.join('\n').trimEnd() + '\n'
}

/**
 * What a note on text is about, before its text: `Line 146, “quote”: ` (`Lines 146–148` when it spans lines), or
 * `“quote” (text changed since): ` when it's no longer there. Nothing for a note on its whole section.
 */
function where(n: ReviewNote, places: Map<string, NotePlace | null>, t: NotesT): string {
  if (!n.target) return ''
  const place = places.get(n.id)
  const quote = `“${n.target.quote}”`
  if (!place) return `${quote} (${t('notes.prompt.changed')}): `
  const line =
    place.endLine > place.line
      ? t('notes.prompt.linesRange', { from: String(place.line + 1), to: String(place.endLine + 1) })
      : t('notes.prompt.line', { line: String(place.line + 1) })
  return `${line}, ${quote}: `
}

/** A note as a list item; its own line breaks stay inside the item. */
function bullet(text: string, indent = '   ', lead = ''): string[] {
  const [first, ...rest] = text.trim().split('\n')
  return [`${indent}- ${lead}${first}`, ...rest.map((l) => (l.trim() ? `${indent}  ${l}` : ''))]
}

export function newNoteId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
}

/**
 * The side insets of a row's notes: the same on both sides, so a note sits centered under its row's highlight
 * (Pablo, 2026-11-28: aligned with the heading's text it looked off-center). The heading's indent isn't repeated —
 * a note belongs to the row right above it.
 */
export const NOTES_INSET = '0.5rem'
