import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { OutlineItem } from '../assist/outline'
import {
  loadNotes,
  newNoteId,
  NOTE_CHARS,
  NOTES_LIMIT,
  resolveNotes,
  saveNotes,
  sectionAnchors,
  type ResolvedNotes,
  type ReviewNote,
} from '../lib/reviewNotes'
import type { NoteTarget } from '../lib/noteTargets'

const OPTIONS_KEY = 'marksage:notes-options'
const TIP_KEY = 'marksage:notes-tip'

export interface NotesOptions {
  includeText: boolean
  onlyChanged: boolean
}

function loadOptions(): NotesOptions {
  try {
    const o = JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? '{}') as Partial<NotesOptions>
    return { includeText: o.includeText === true, onlyChanged: o.onlyChanged === true }
  } catch {
    return { includeText: false, onlyChanged: false }
  }
}

function loadTipSeen(): boolean {
  try {
    return localStorage.getItem(TIP_KEY) === '1'
  } catch {
    return true
  }
}

/** A note about to be written on text: what it's on, and the line to show with it. */
export interface NoteDraft {
  target: NoteTarget
  line: number
}

export interface ReviewNotesState {
  resolved: ResolvedNotes
  count: number
  /** A note on the section (outline item index) — or, with `target`, on that text in it. */
  add: (index: number, text: string, target?: NoteTarget) => void
  update: (id: string, text: string) => void
  remove: (id: string) => void
  /** Mark notes done (their change accepted) or not. */
  setDone: (ids: string[], done: boolean) => void
  /** Notes not done yet. */
  open: number
  clear: () => void
  attach: (id: string, index: number) => void
  /** The section whose note field is open (outline item index), or null. */
  composing: number | null
  setComposing: (index: number | null) => void
  /** The open field is for a note on text (a selection or a line), not the whole section. */
  draft: NoteDraft | null
  /** Open the note field on that section for a note on text. */
  composeOn: (index: number, draft: NoteDraft) => void
  options: NotesOptions
  setOptions: (o: NotesOptions) => void
  tipSeen: boolean
  dismissTip: () => void
  /** The browser refused to keep them (full storage). */
  saveFailed: boolean
}

/**
 * The open document's review notes (lib/reviewNotes): loaded when the document changes, saved on every change,
 * placed on the current outline. Notes found under a renamed or moved heading take their new anchor — only when
 * `fresh` (the outline was built from the document's current text: a stale outline, mid document switch, would
 * re-anchor notes onto another document's headings).
 */
export function useReviewNotes(docId: string | null, items: OutlineItem[], text: string, fresh: boolean): ReviewNotesState {
  const [notes, setNotes] = useState<ReviewNote[]>(() => (docId ? loadNotes(docId) : []))
  const [composing, setComposingState] = useState<number | null>(null)
  const [draft, setDraft] = useState<NoteDraft | null>(null)
  const setComposing = useCallback((index: number | null) => {
    setComposingState(index)
    setDraft(null)
  }, [])
  const composeOn = useCallback((index: number, d: NoteDraft) => {
    setComposingState(index)
    setDraft(d)
  }, [])
  const [saveFailed, setSaveFailed] = useState(false)
  const loadedFor = useRef(docId)
  if (loadedFor.current !== docId) {
    // Another document: its own notes, read during render so no frame shows the previous one's.
    loadedFor.current = docId
    const next = docId ? loadNotes(docId) : []
    setNotes(next)
    setComposingState(null)
    setDraft(null)
  }

  const dirty = useRef(false)
  useEffect(() => {
    if (!docId || !dirty.current) return
    dirty.current = false
    setSaveFailed(!saveNotes(docId, notes))
  }, [docId, notes])
  const change = useCallback((f: (n: ReviewNote[]) => ReviewNote[]) => {
    dirty.current = true
    setNotes(f)
  }, [])

  const resolved = useMemo(() => resolveNotes(notes, items, text), [notes, items, text])
  // A heading renamed or moved: its notes keep following it from now on.
  useEffect(() => {
    if (!fresh || !resolved.moved.length) return
    const byId = new Map(resolved.moved.map((n) => [n.id, n]))
    change((list) => list.map((n) => byId.get(n.id) ?? n))
  }, [resolved, fresh, change])

  const add = useCallback(
    (index: number, body: string, target?: NoteTarget) => {
      const anchor = sectionAnchors(items)[index]
      const note = body.trim().slice(0, NOTE_CHARS)
      if (!anchor || !note) return
      const now = Date.now()
      const n: ReviewNote = { id: newNoteId(), anchor, text: note, ...(target ? { target } : {}), createdAt: now, updatedAt: now }
      change((list) => (list.length >= NOTES_LIMIT ? list : [...list, n]))
    },
    [items, change],
  )
  const update = useCallback(
    (id: string, text: string) => {
      const body = text.trim().slice(0, NOTE_CHARS)
      change((list) => (body ? list.map((n) => (n.id === id ? { ...n, text: body, updatedAt: Date.now() } : n)) : list.filter((n) => n.id !== id)))
    },
    [change],
  )
  const remove = useCallback((id: string) => change((list) => list.filter((n) => n.id !== id)), [change])
  const setDone = useCallback(
    (ids: string[], done: boolean) => {
      const set = new Set(ids)
      if (set.size) change((list) => list.map((n) => (set.has(n.id) ? { ...n, done: done || undefined, updatedAt: Date.now() } : n)))
    },
    [change],
  )
  const clear = useCallback(() => change(() => []), [change])
  const attach = useCallback(
    (id: string, index: number) => {
      const anchor = sectionAnchors(items)[index]
      if (anchor) change((list) => list.map((n) => (n.id === id ? { ...n, anchor, updatedAt: Date.now() } : n)))
    },
    [items, change],
  )

  const [options, setOptionsState] = useState(loadOptions)
  const setOptions = useCallback((o: NotesOptions) => {
    setOptionsState(o)
    try {
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(o))
    } catch {
      // Ignore: a preference.
    }
  }, [])
  const [tipSeen, setTipSeen] = useState(loadTipSeen)
  const dismissTip = useCallback(() => {
    setTipSeen(true)
    try {
      localStorage.setItem(TIP_KEY, '1')
    } catch {
      // Ignore.
    }
  }, [])

  return { resolved, count: notes.length, open: notes.filter((n) => !n.done).length, add, update, remove, setDone, clear, attach, composing, setComposing, draft, composeOn, options, setOptions, tipSeen, dismissTip, saveFailed }
}
