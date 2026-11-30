import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, CheckCheck, ClipboardPaste, MessageSquareWarning, Sparkles, StickyNote, X } from 'lucide-react'
import type { OutlineItem } from '../assist/outline'
import { useNotesText } from '../hooks/useNotesText'
import { applyHunks, buildHunks, detectMode, matchHunks, sameEnding, spliceSections, unwrapReply, wordDiff, type Hunk, type NoteSpan, type ReplyMode } from '../lib/aiReply'
import { notesCountKey } from '../lib/notesText'
import { sectionRange, type ResolvedNotes, type ReviewNote } from '../lib/reviewNotes'
import './ReplyReview.css'

/**
 * Bringing the AI's reply back (Implementation Context §55): the reply (pasted, or read from the clipboard) is laid
 * over the document and cut into changes, grouped by the note each answers; then "Not addressed" (notes the reply
 * changed nothing for) and "Changes nobody asked for" (in amber). Every change starts undecided; Accept / Reject one
 * by one (J / K move, A / R decide) or "Accept all on notes"; Apply makes the accepted ones one edit. The reply lives
 * in this screen's state only — never stored. Its own chunk, with jsdiff (lib/aiReply).
 */
export interface ReplyReviewProps {
  /** The document, as the notes were placed on it. */
  original: string
  items: OutlineItem[]
  resolved: ResolvedNotes
  /** Read from the clipboard; null opens the paste field. */
  initialReply: string | null
  /** The accepted changes, as the new text; the notes whose every change was accepted. */
  onApply: (next: string, doneIds: string[], count: number) => void
  onClose: () => void
}

type Decision = 'accept' | 'reject'

export default function ReplyReview({ original, items, resolved, initialReply, onApply, onClose }: ReplyReviewProps) {
  const t = useNotesText()
  const [reply, setReply] = useState<string | null>(initialReply)
  const [draft, setDraft] = useState('')
  const [modeChoice, setModeChoice] = useState<ReplyMode | null>(null)

  const unwrapped = useMemo(() => (reply === null ? null : unwrapReply(reply)), [reply])
  const mode: ReplyMode = modeChoice ?? (unwrapped === null ? 'full' : detectMode(original, unwrapped))
  const lines = useMemo(() => original.split('\n'), [original])

  // The open notes, in document order, with where each is.
  const notes = useMemo(() => {
    const list: { note: ReviewNote; span: NoteSpan }[] = []
    for (const index of [...resolved.byItem.keys()].sort((a, b) => a - b)) {
      const section = sectionRange(items, index, lines)
      for (const note of resolved.byItem.get(index) ?? []) {
        if (note.done) continue
        const place = resolved.places.get(note.id)
        list.push({ note, span: { id: note.id, section, ...(place ? { text: { from: place.line, to: place.endLine } } : {}) } })
      }
    }
    for (const note of resolved.orphans) if (!note.done) list.push({ note, span: { id: note.id } })
    return list
  }, [resolved, items, lines])

  const hunks = useMemo(() => {
    if (unwrapped === null) return []
    const noted = new Set([...resolved.byItem.keys()].map((i) => items[i]?.line).filter((l): l is number => l != null))
    const proposed = mode === 'full' ? unwrapped : spliceSections(original, unwrapped, noted)
    // A reply rarely ends the way the file does: the document's own last line break is kept.
    return buildHunks(original, sameEnding(original, proposed))
  }, [unwrapped, mode, original, resolved, items])
  const match = useMemo(() => matchHunks(hunks, notes.map((n) => n.span), lines), [hunks, notes, lines])
  const [decisions, setDecisions] = useState<Map<number, Decision>>(new Map())
  // A new reply or mode: every change undecided again.
  useEffect(() => setDecisions(new Map()), [hunks])
  const decide = (id: number, d: Decision) => setDecisions((m) => new Map(m).set(id, d))
  const accepted = useMemo(() => new Set([...decisions].filter(([, d]) => d === 'accept').map(([id]) => id)), [decisions])

  // What's on screen, in order: each note with its changes, then the notes not addressed, then the rest.
  const addressed = notes.filter((n) => match.byNote.get(n.note.id)?.length)
  const notAddressed = notes.filter((n) => !match.byNote.get(n.note.id)?.length)

  const listRef = useRef<HTMLDivElement>(null)
  const [focus, setFocus] = useState(0)
  const focusHunk = (k: number) => {
    const all = listRef.current?.querySelectorAll<HTMLElement>('[data-hunk]')
    if (!all?.length) return
    const i = Math.max(0, Math.min(all.length - 1, k))
    setFocus(i)
    all[i].focus({ preventScroll: true })
    all[i].scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  // Esc closes it wherever focus is — and only it (the phone's Outline sheet listens for Esc too).
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onEsc, true)
    return () => window.removeEventListener('keydown', onEsc, true)
  }, [onClose])
  const onKey = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement
    if (el.closest('textarea, input, select') || e.metaKey || e.ctrlKey || e.altKey) return
    const key = e.key.toLowerCase()
    if (key !== 'j' && key !== 'k' && key !== 'a' && key !== 'r') return
    e.preventDefault()
    if (key === 'j') return focusHunk(focus + 1)
    if (key === 'k') return focusHunk(focus - 1)
    const current = listRef.current?.querySelectorAll<HTMLElement>('[data-hunk]')[focus]
    if (!current) return
    decide(Number(current.dataset.hunk), key === 'a' ? 'accept' : 'reject')
    focusHunk(focus + 1)
  }

  // The dialog takes focus; closing gives it back.
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const panel = panelRef.current
    ;(panel?.querySelector<HTMLElement>('textarea') ?? panel?.querySelector<HTMLElement>('[data-hunk]') ?? panel?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
    return () => before?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    if (reply !== null) requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>('[data-hunk]')?.focus({ preventScroll: true }))
  }, [reply])

  const apply = () => {
    const done = notes.filter((n) => {
      const ids = match.byNote.get(n.note.id) ?? []
      return ids.length > 0 && ids.every((id) => accepted.has(id))
    })
    onApply(applyHunks(original, hunks, accepted), done.map((n) => n.note.id), accepted.size)
  }
  const acceptOnNotes = () =>
    setDecisions((m) => {
      const next = new Map(m)
      for (const n of addressed) for (const id of match.byNote.get(n.note.id)!) next.set(id, 'accept')
      return next
    })

  const byId = new Map(hunks.map((h) => [h.id, h]))
  const hunkView = (id: number, unasked = false) => {
    const h = byId.get(id)!
    return <HunkView key={`${id}`} hunk={h} decision={decisions.get(id)} onDecide={(d) => decide(id, d)} unasked={unasked} onFocus={(el) => setFocus([...(listRef.current?.querySelectorAll('[data-hunk]') ?? [])].indexOf(el))} />
  }
  const keys = t('reply.keys', { j: 'J', k: 'K', a: 'A', r: 'R' })

  return (
    <div className="rr-1" onKeyDown={onKey}>
      <button type="button" aria-label={t('reply.close')} tabIndex={-1} onClick={onClose} className="anim-fade rr-2" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reply-title"
        className="anim-rise rr-3"
      >
        <header className="rr-4">
          <ClipboardPaste aria-hidden className="rr-5" />
          <h2 id="reply-title" className="rr-6">
            {t('reply.title')}
          </h2>
          {reply !== null && hunks.length > 0 && (
            <span role="status" className="rr-7">
              {t(notesCountKey('reply.summary', hunks.length), { n: hunks.length, accepted: accepted.size })}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t('reply.close')}
            title={t('reply.close')}
            className="tap rr-8"
          >
            <X className="rr-9" />
          </button>
          {reply !== null && (
            <div role="radiogroup" aria-label={t('reply.modeLabel')} className="rr-10">
              <span className="rr-11">{t('reply.modeLabel')}</span>
              {(['full', 'changed'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => setModeChoice(m)}
                  className={`rr-69 ${
                    mode === m ? 'rr-56' : 'rr-57'
                  }`}
                >
                  {t(m === 'full' ? 'reply.modeFull' : 'reply.modeChanged')}
                </button>
              ))}
            </div>
          )}
        </header>

        {reply === null ? (
          <div className="rr-12">
            <p className="rr-13">{t('reply.pasteHint')}</p>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label={t('reply.pasteLabel')}
              placeholder={t('reply.pastePlaceholder')}
              spellCheck={false}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && draft.trim()) {
                  e.preventDefault()
                  setReply(draft)
                }
              }}
              className="rr-14"
            />
            <div className="rr-15">
              <button
                type="button"
                disabled={!draft.trim()}
                onClick={() => setReply(draft)}
                className="press rr-16"
              >
                {t('reply.compare')}
              </button>
            </div>
          </div>
        ) : hunks.length === 0 ? (
          <p className="rr-17">{t('reply.same')}</p>
        ) : (
          <div ref={listRef} className="scroll-area rr-18">
            {addressed.map(({ note }) => (
              <section key={note.id} className="rr-19" aria-label={note.text}>
                <NoteHead note={note} />
                <div className="rr-20">{match.byNote.get(note.id)!.map((id) => hunkView(id))}</div>
              </section>
            ))}
            {notAddressed.length > 0 && (
              <section className="rr-21" aria-labelledby="reply-not-addressed">
                <h3 id="reply-not-addressed" className="rr-22">
                  <MessageSquareWarning aria-hidden className="rr-23" />
                  {t('reply.notAddressed')}
                </h3>
                <p className="rr-24">{t('reply.notAddressedHint')}</p>
                <ul className="rr-25">
                  {notAddressed.map(({ note }) => (
                    <li key={note.id}>
                      <NoteHead note={note} quiet />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {match.unasked.length > 0 && (
              <section className="rr-26" aria-labelledby="reply-unasked">
                <h3 id="reply-unasked" className="rr-27">
                  <Sparkles aria-hidden className="rr-28" />
                  {t('reply.unasked')}
                </h3>
                <p className="rr-29">{t('reply.unaskedHint')}</p>
                <div className="rr-30">{match.unasked.map((id) => hunkView(id, true))}</div>
              </section>
            )}
          </div>
        )}

        {reply !== null && hunks.length > 0 && (
          <footer className="rr-31">
            <span className="rr-32" title={t('reply.doneNote')}>
              {keys}
              <span className="rr-33"> {t('reply.doneNote')}</span>
            </span>
            {addressed.length > 0 && (
              <button
                type="button"
                onClick={acceptOnNotes}
                className="press rr-34"
              >
                <CheckCheck aria-hidden className="rr-35" />
                {t('reply.acceptAll')}
              </button>
            )}
            <button
              type="button"
              onClick={apply}
              disabled={accepted.size === 0}
              title={accepted.size === 0 ? t('reply.applyNone') : t('reply.doneNote')}
              className="press rr-36"
            >
              {accepted.size ? t(notesCountKey('reply.apply', accepted.size), { n: accepted.size }) : t('reply.applyNone')}
            </button>
          </footer>
        )}
      </div>
    </div>
  )
}

function NoteHead({ note, quiet = false }: { note: ReviewNote; quiet?: boolean }) {
  return (
    <div className={`rr-70 ${quiet ? 'rr-58' : 'rr-59'}`}>
      <StickyNote aria-hidden className="rr-37" />
      <span className="rr-38">
        {note.target && <span className="rr-39">“{note.target.quote.length > 80 ? `${note.target.quote.slice(0, 80)}…` : note.target.quote}” </span>}
        <span className={quiet ? '' : 'rr-60'}>{note.text}</span>
      </span>
    </div>
  )
}

/** One change: where, what goes and what comes (word by word for a line changed in place), Accept / Reject. */
function HunkView({ hunk, decision, onDecide, unasked, onFocus }: { hunk: Hunk; decision?: Decision; onDecide: (d: Decision) => void; unasked: boolean; onFocus: (el: HTMLElement) => void }) {
  const t = useNotesText()
  const pairs = hunk.removed.length === hunk.added.length && hunk.removed.length <= 6
  const where = hunk.newSection ? t('reply.newSection') : t('reply.at', { line: hunk.oldStart + 1 })
  const tone =
    decision === 'accept'
      ? 'rr-62'
      : decision === 'reject'
        ? 'rr-63'
        : unasked
          ? 'rr-64'
          : 'rr-65'
  return (
    <div
      data-hunk={hunk.id}
      tabIndex={0}
      onFocus={(e) => onFocus(e.currentTarget)}
      role="group"
      aria-label={hunk.newSection ? t('reply.newSection') : t('reply.change', { line: hunk.oldStart + 1 })}
      className={`anim-rise rr-71 ${tone}`}
    >
      <div className="rr-40">
        <span className={`rr-72 ${unasked || hunk.newSection ? 'rr-61' : ''}`}>{where}</span>
        <span className="rr-41">
          <button
            type="button"
            aria-pressed={decision === 'accept'}
            onClick={() => onDecide('accept')}
            className="tap rr-42"
          >
            <Check aria-hidden className="rr-43" />
            {t('reply.accept')}
          </button>
          <button
            type="button"
            aria-pressed={decision === 'reject'}
            onClick={() => onDecide('reject')}
            className="tap rr-44"
          >
            <X aria-hidden className="rr-45" />
            {t('reply.reject')}
          </button>
        </span>
      </div>
      <div className="rr-46">
        {pairs
          ? hunk.removed.map((old, i) => <PairLines key={i} before={old} after={hunk.added[i]} />)
          : (
            <>
              {hunk.removed.map((l, i) => (
                <Line key={`r${i}`} sign="-" text={l} />
              ))}
              {hunk.added.map((l, i) => (
                <Line key={`a${i}`} sign="+" text={l} />
              ))}
            </>
          )}
      </div>
    </div>
  )
}

const LINE = 'rr-66'
const DEL = 'rr-67'
const INS = 'rr-68'

function Line({ sign, text }: { sign: '-' | '+'; text: string }) {
  return (
    <span className={`${LINE} ${sign === '-' ? DEL : INS}`}>
      <span aria-hidden className="rr-47">
        {sign}{' '}
      </span>
      {sign === '-' ? <del className="rr-48">{text || ' '}</del> : <ins className="rr-49">{text || ' '}</ins>}
    </span>
  )
}

/** A line changed in place: the words that went (struck) and came (marked), in one line each. */
function PairLines({ before, after }: { before: string; after: string }) {
  const parts = wordDiff(before, after)
  return (
    <>
      <span className={`${LINE} ${DEL}`}>
        <span aria-hidden className="rr-50">
          -{' '}
        </span>
        <del className="rr-51">
          {parts.filter((p) => !p.added).map((p, i) => (p.removed ? <mark key={i} className="rr-52">{p.value}</mark> : <span key={i}>{p.value}</span>))}
        </del>
      </span>
      <span className={`${LINE} ${INS}`}>
        <span aria-hidden className="rr-53">
          +{' '}
        </span>
        <ins className="rr-54">
          {parts.filter((p) => !p.removed).map((p, i) => (p.added ? <mark key={i} className="rr-55">{p.value}</mark> : <span key={i}>{p.value}</span>))}
        </ins>
      </span>
    </>
  )
}
