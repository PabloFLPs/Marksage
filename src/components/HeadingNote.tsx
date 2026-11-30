import { useContext } from 'react'
import { MessageSquarePlus } from 'lucide-react'
import { useNotesText } from '../hooks/useNotesText'
import { notesCountKey as countKey } from '../lib/notesText'
import { HeadingNotesContext, PieceStartsContext } from './headingNotes'

/** The button on a preview heading: "+ Note", or the count of its section's notes (see headingNotes.ts). */
export function HeadingNote({ dataLine, chunk, relLine }: { dataLine?: unknown; chunk?: unknown; relLine?: unknown }) {
  const notes = useContext(HeadingNotesContext)
  const starts = useContext(PieceStartsContext)
  const t = useNotesText()
  if (!notes) return null
  // data-line is the source line + 1 (lib/scrollSync); in a piece, its start + data-rel-line is the same.
  const line = dataLine != null ? Number(dataLine) - 1 : chunk != null && starts ? (starts[Number(chunk)] ?? 0) + Number(relLine) - 1 : NaN
  if (!Number.isFinite(line)) return null
  const n = notes.counts.get(line) ?? 0
  return n > 0 ? (
    <button
      type="button"
      onClick={() => notes.open(line)}
      aria-label={t(countKey('notes.headingCount', n), { n: String(n) })}
      data-count={n}
      className="heading-note heading-note-count anim-pop"
    />
  ) : (
    <button type="button" onClick={() => notes.add(line)} aria-label={t('notes.headingAdd')} data-label={t('notes.headingAddShort')} className="heading-note heading-note-add">
      <MessageSquarePlus aria-hidden className="h-3.5 w-3.5" />
    </button>
  )
}
