import { createContext } from 'react'

/**
 * Review notes from the preview's headings (2026-11-30, Implementation Context §53): "+ Note" on each heading —
 * on hover or keyboard focus, always on touch screens — and, once a section has notes, their count instead.
 * The heading components never change for this (the preview's Markdown trees are cached by them): the counts and
 * actions come through context, so only these buttons re-render when notes change. No context (the docs pages, a
 * read-only document), no button.
 *
 * The button holds no text — its label and count are CSS `content` — so a heading's textContent (its anchor slug,
 * tests) stays the heading's own.
 */
export interface HeadingNotes {
  /** Notes per heading, by the heading's 0-based source line. */
  counts: ReadonlyMap<number, number>
  add: (line: number) => void
  open: (line: number) => void
}

export const HeadingNotesContext = createContext<HeadingNotes | null>(null)

/** Long documents render in pieces whose headings know only their line inside the piece: each piece's first line. */
export const PieceStartsContext = createContext<readonly number[] | null>(null)
