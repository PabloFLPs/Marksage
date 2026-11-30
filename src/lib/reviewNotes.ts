import type { OutlineItem } from '../assist/outline'
import { plainHeading } from '../assist/sections'
import type { MessageKey, Vars } from './i18n'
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

export function loadNotes(docId: string): ReviewNote[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(keyFor(docId)) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isNote).slice(0, NOTES_LIMIT) : []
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
  /** Outline item index → its notes, oldest first. */
  byItem: Map<number, ReviewNote[]>
  /** Notes whose section can't be found any more. */
  orphans: ReviewNote[]
  /** Notes found again under a renamed or moved heading, with their new anchor (to save). */
  moved: ReviewNote[]
}

/**
 * Where each note is now. In order: the same path (and occurrence); else the only section at the same level whose own
 * heading is the note's last heading (renamed parent, moved section); else orphaned.
 */
export function resolveNotes(notes: ReviewNote[], items: OutlineItem[]): ResolvedNotes {
  const anchors = sectionAnchors(items)
  const byKey = new Map(anchors.map((a, i) => [pathKey(a.path, a.occurrence), i]))
  const byItem = new Map<number, ReviewNote[]>()
  const orphans: ReviewNote[] = []
  const moved: ReviewNote[] = []
  const put = (i: number, n: ReviewNote) => byItem.set(i, [...(byItem.get(i) ?? []), n])
  for (const n of notes) {
    const exact = byKey.get(pathKey(n.anchor.path, n.anchor.occurrence))
    if (exact !== undefined) {
      put(exact, n)
      continue
    }
    const own = n.anchor.path[n.anchor.path.length - 1]
    const same = anchors.flatMap((a, i) => (a.level === n.anchor.level && a.path[a.path.length - 1] === own ? [i] : []))
    if (same.length === 1) {
      const m = { ...n, anchor: anchors[same[0]] }
      put(same[0], m)
      moved.push(m)
    } else orphans.push(n)
  }
  return { byItem, orphans, moved }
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

type Translate = (key: MessageKey, vars?: Vars) => string

/**
 * "Copy for AI": an instruction, the document's name and size, then each note under its section's path and lines.
 * Notes on removed sections come last, under their old path. In the app's language.
 */
export function notesPrompt(args: {
  notes: ResolvedNotes
  items: OutlineItem[]
  text: string
  filename: string | null
  options: PromptOptions
  t: Translate
}): string {
  const { notes, items, text, filename, options, t } = args
  const lines = text.split('\n')
  const anchors = sectionAnchors(items)
  const out: string[] = [
    t('notes.prompt.intro'),
    t('notes.prompt.keep'),
    t(options.onlyChanged ? 'notes.prompt.replyChanged' : 'notes.prompt.replyFull'),
    '',
    t('notes.prompt.document', { name: filename ?? t('doc.untitled'), lines: String(lines.length) }),
    '',
    `## ${t('notes.prompt.notes')}`,
    '',
  ]
  const sections = [...notes.byItem.keys()].sort((a, b) => a - b)
  sections.forEach((index, k) => {
    const { from, to } = sectionRange(items, index, lines)
    out.push(`${k + 1}. § ${anchors[index].path.join(' › ')} (${t('notes.prompt.lines', { from: String(from + 1), to: String(to + 1) })})`)
    for (const n of notes.byItem.get(index) ?? []) out.push(...bullet(n.text))
    if (options.includeText) {
      const body = lines.slice(from, to + 1).join('\n')
      const fence = fenceFor(body)
      out.push('', `   ${fence}markdown`, ...body.split('\n').map((l) => (l ? `   ${l}` : '')), `   ${fence}`)
    }
    out.push('')
  })
  if (notes.orphans.length) {
    out.push(`## ${t('notes.prompt.orphans')}`, '')
    for (const n of notes.orphans) out.push(`- § ${n.anchor.path.join(' › ')}`, ...bullet(n.text, '  '))
    out.push('')
  }
  return out.join('\n').trimEnd() + '\n'
}

/** A note as a list item; its own line breaks stay inside the item. */
function bullet(text: string, indent = '   '): string[] {
  const [first, ...rest] = text.trim().split('\n')
  return [`${indent}- ${first}`, ...rest.map((l) => (l.trim() ? `${indent}  ${l}` : ''))]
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
