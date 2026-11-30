import { useEffect, useRef, useState } from 'react'
import { Check, ClipboardCopy, Filter, Lightbulb, MessageSquarePlus, Settings2, StickyNote, X } from 'lucide-react'
import type { OutlineItem } from '../assist/outline'
import { plainHeading } from '../assist/sections'
import { useI18n } from '../hooks/useI18n'
import { useKeyStyle } from '../hooks/useKeyStyle'
import type { NotesOptions, ReviewNotesState } from '../hooks/useReviewNotes'
import { countKey } from '../lib/i18n'
import { shortcut } from '../lib/keyStyle'
import { NOTE_CHARS, NOTES_INSET, type ReviewNote } from '../lib/reviewNotes'

/** What the Outline panel needs for review notes (DocumentView builds it; the read-only docs pages have none). */
export interface NotesPanelProps extends ReviewNotesState {
  onCopy: () => void
  copied: boolean
  /** Show only the sections that have notes. */
  filter: boolean
  setFilter: (on: boolean) => void
}

const ICON_BUTTON =
  'tap inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:text-accent aria-pressed:bg-accent/10 aria-pressed:text-accent dark:text-dark-ink-muted dark:hover:text-dark-accent dark:aria-pressed:bg-dark-accent/15 dark:aria-pressed:text-dark-accent'

/** The bar above the Outline: count, filter, copy options and Copy for AI — or a one-time tip while there are none. */
export function NotesBar({ notes, sections }: { notes: NotesPanelProps; sections: number }) {
  const { t } = useI18n()
  const [optionsOpen, setOptionsOpen] = useState(false)
  const total = notes.count
  if (total === 0) {
    if (notes.tipSeen || sections < 3) return null
    return (
      <div className="anim-rise flex shrink-0 items-start gap-2 border-b border-line px-3 py-2 text-xs text-ink-muted dark:border-dark-line dark:text-dark-ink-muted">
        <Lightbulb aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent dark:text-dark-accent" />
        <span className="flex-1 leading-snug">{t('notes.tip')}</span>
        <button type="button" onClick={notes.dismissTip} aria-label={t('notes.tipDismiss')} title={t('notes.tipDismiss')} className="-m-1 rounded p-1 hover:text-ink dark:hover:text-dark-ink">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    )
  }
  return (
    <div className="shrink-0 border-b border-line dark:border-dark-line">
      <div className="flex items-center gap-1 px-2 py-1.5">
        <StickyNote aria-hidden className="ml-1 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink dark:text-dark-ink">{t(countKey('notes.count', total), { n: String(total) })}</span>
        <button type="button" aria-pressed={notes.filter} onClick={() => notes.setFilter(!notes.filter)} aria-label={t('notes.onlyWithNotes')} title={t('notes.onlyWithNotes')} className={ICON_BUTTON}>
          <Filter className="h-3.5 w-3.5" />
        </button>
        <button type="button" aria-pressed={optionsOpen} aria-expanded={optionsOpen} onClick={() => setOptionsOpen((o) => !o)} aria-label={t('notes.options')} title={t('notes.options')} className={ICON_BUTTON}>
          <Settings2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={notes.onCopy}
          className="press inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-accent px-2 text-xs font-medium text-white transition-colors hover:bg-accent-strong dark:bg-dark-accent dark:text-dark-surface"
        >
          {notes.copied ? <Check aria-hidden className="anim-pop h-3.5 w-3.5" /> : <ClipboardCopy aria-hidden className="h-3.5 w-3.5" />}
          {notes.copied ? t('notes.copiedShort') : t('notes.copy')}
        </button>
      </div>
      <p role="status" className={notes.copied ? 'anim-rise px-3 pb-1.5 text-[11px] text-ink-muted dark:text-dark-ink-muted' : 'sr-only'}>
        {notes.copied ? t('notes.copied') : ''}
      </p>
      {optionsOpen && <NotesOptionsPanel options={notes.options} setOptions={notes.setOptions} count={total} onClear={notes.clear} />}
      {notes.saveFailed && <p className="px-3 pb-1.5 text-[11px] text-red-600 dark:text-red-400">{t('notes.saveFailed')}</p>}
    </div>
  )
}

function NotesOptionsPanel({ options, setOptions, count, onClear }: { options: NotesOptions; setOptions: (o: NotesOptions) => void; count: number; onClear: () => void }) {
  const { t } = useI18n()
  const [confirming, setConfirming] = useState(false)
  const box = 'h-3.5 w-3.5 accent-accent dark:accent-dark-accent'
  return (
    <div className="anim-rise flex flex-col gap-1.5 px-3 pb-2 text-xs text-ink dark:text-dark-ink">
      <label className="flex items-center gap-2">
        <input type="checkbox" className={box} checked={options.includeText} onChange={(e) => setOptions({ ...options, includeText: e.target.checked })} />
        {t('notes.includeText')}
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" className={box} checked={options.onlyChanged} onChange={(e) => setOptions({ ...options, onlyChanged: e.target.checked })} />
        {t('notes.onlyChanged')}
      </label>
      {confirming ? (
        <span className="anim-rise flex items-center gap-2" role="group" aria-label={t(countKey('notes.clearAsk', count), { n: String(count) })}>
          <span className="text-ink-muted dark:text-dark-ink-muted">{t(countKey('notes.clearAsk', count), { n: String(count) })}</span>
          <button
            type="button"
            autoFocus
            onClick={() => {
              setConfirming(false)
              onClear()
            }}
            className="rounded px-1 font-medium text-red-600 hover:underline dark:text-red-400"
          >
            {t('notes.clearYes')}
          </button>
          <button type="button" onClick={() => setConfirming(false)} className="rounded px-1 text-ink-muted hover:underline dark:text-dark-ink-muted">
            {t('notes.cancel')}
          </button>
        </span>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="self-start rounded text-ink-muted transition-colors hover:text-red-600 dark:text-dark-ink-muted dark:hover:text-red-400">
          {t('notes.clearAll')}
        </button>
      )}
    </div>
  )
}

/** The "+" on an Outline row: opens the note field under it. Shown on hover / focus; always on touch screens. */
export function AddNoteButton({ section, onClick }: { section: string; onClick: () => void }) {
  const { t } = useI18n()
  const label = t('notes.addTo', { section: plainHeading(section) })
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="tap absolute right-1 top-[0.3rem] inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted opacity-0 transition-[opacity,color] hover:text-accent focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100 dark:text-dark-ink-muted dark:hover:text-dark-accent"
    >
      <MessageSquarePlus className="h-3.5 w-3.5" />
    </button>
  )
}

/** A section's notes, under its Outline row; click one to edit it. */
export function SectionNotes({ notes, onUpdate, onRemove }: { notes: ReviewNote[]; onUpdate: (id: string, text: string) => void; onRemove: (id: string) => void }) {
  const [editing, setEditing] = useState<string | null>(null)
  return (
    // Centered under its row (the same inset on both sides), with room above it: the row's highlight and the note
    // never touch (Pablo, 2026-11-28).
    <div className="flex flex-col gap-1 pb-1.5 pt-1.5" style={{ paddingInline: NOTES_INSET }}>
      {notes.map((n) =>
        editing === n.id ? (
          <NoteField
            key={n.id}
            initial={n.text}
            onSave={(text) => {
              onUpdate(n.id, text)
              setEditing(null)
            }}
            onCancel={() => setEditing(null)}
          />
        ) : (
          <NoteCard key={n.id} note={n} onEdit={() => setEditing(n.id)} onRemove={() => onRemove(n.id)} />
        ),
      )}
    </div>
  )
}

function NoteCard({ note, onEdit, onRemove, children }: { note: ReviewNote; onEdit?: () => void; onRemove: () => void; children?: React.ReactNode }) {
  const { t } = useI18n()
  return (
    <div className="anim-rise group/note flex items-start gap-1 rounded-md border border-amber-500/25 bg-amber-500/[0.07] py-1 pl-2 pr-1 text-xs leading-snug text-ink dark:border-amber-400/25 dark:bg-amber-400/[0.08] dark:text-dark-ink">
      <span className="min-w-0 flex-1">
        {onEdit ? (
          <button type="button" onClick={onEdit} title={t('notes.edit')} className="line-clamp-4 w-full whitespace-pre-wrap break-words text-left">
            {note.text}
          </button>
        ) : (
          <span className="line-clamp-4 block whitespace-pre-wrap break-words">{note.text}</span>
        )}
        {children}
      </span>
      <button type="button" onClick={onRemove} aria-label={t('notes.delete')} title={t('notes.delete')} className="tap -my-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-muted hover:text-red-600 dark:text-dark-ink-muted dark:hover:text-red-400">
        <X className="h-3 w-3" />
      </button>
    </div>
  )
}

/** The note field: ⌘/Ctrl+Enter saves, Esc cancels (without closing the phone sheet); saving it empty deletes. */
export function NoteField({ initial = '', onSave, onCancel, label }: { initial?: string; onSave: (text: string) => void; onCancel: () => void; label?: string }) {
  const { t } = useI18n()
  const { keyStyle } = useKeyStyle()
  const [text, setText] = useState(initial)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
    el.scrollIntoView({ block: 'nearest' })
  }, [])
  return (
    <div className="anim-rise flex flex-col gap-1.5 rounded-md border border-accent/40 bg-surface p-1.5 dark:border-dark-accent/40 dark:bg-dark-surface">
      <textarea
        ref={ref}
        value={text}
        maxLength={NOTE_CHARS}
        rows={3}
        aria-label={label ?? t('notes.add')}
        placeholder={t('notes.placeholder')}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onCancel()
          } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            onSave(text)
          }
        }}
        className="w-full resize-none bg-transparent px-1 text-base leading-snug text-ink outline-none placeholder:text-ink-muted sm:text-xs dark:text-dark-ink dark:placeholder:text-dark-ink-muted"
      />
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate text-[10.5px] text-ink-muted pointer-coarse:invisible dark:text-dark-ink-muted">{t('notes.keys', { keys: shortcut(['mod', 'enter'], keyStyle) })}</span>
        <button type="button" onClick={onCancel} className="rounded px-1.5 py-0.5 text-xs text-ink-muted hover:text-ink dark:text-dark-ink-muted dark:hover:text-dark-ink">
          {t('notes.cancel')}
        </button>
        <button
          type="button"
          onClick={() => onSave(text)}
          className="press rounded-md bg-accent px-2 py-0.5 text-xs font-medium text-white hover:bg-accent-strong dark:bg-dark-accent dark:text-dark-surface"
        >
          {t('notes.save')}
        </button>
      </div>
    </div>
  )
}

/** Notes whose heading is gone: attach each to a section, or delete it. */
export function OrphanNotes({ notes, items, onAttach, onRemove }: { notes: ReviewNote[]; items: OutlineItem[]; onAttach: (id: string, index: number) => void; onRemove: (id: string) => void }) {
  const { t } = useI18n()
  if (!notes.length) return null
  return (
    <section className="mt-2 border-t border-line px-1.5 pt-2 dark:border-dark-line" aria-labelledby="orphan-notes">
      <h3 id="orphan-notes" className="px-1 text-xs font-semibold text-ink dark:text-dark-ink">
        {t('notes.orphans')}
      </h3>
      <p className="mb-1.5 px-1 text-[11px] leading-snug text-ink-muted dark:text-dark-ink-muted">{t('notes.orphansHint')}</p>
      <div className="flex flex-col gap-1">
        {notes.map((n) => (
          <NoteCard key={n.id} note={n} onRemove={() => onRemove(n.id)}>
            <span className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-muted dark:text-dark-ink-muted">
              <span className="min-w-0 truncate">§ {n.anchor.path.join(' › ')}</span>
              <select
                aria-label={t('notes.attach')}
                value=""
                onChange={(e) => e.target.value !== '' && onAttach(n.id, Number(e.target.value))}
                className="ml-auto max-w-[9rem] shrink-0 rounded border border-line bg-surface px-1 py-0.5 text-[11px] text-ink dark:border-dark-line dark:bg-dark-surface dark:text-dark-ink"
              >
                <option value="">{t('notes.attach')}</option>
                {items.map((item, i) => (
                  <option key={item.line} value={i}>
                    {'  '.repeat(Math.max(0, item.level - 1))}
                    {plainHeading(item.heading)}
                  </option>
                ))}
              </select>
            </span>
          </NoteCard>
        ))}
      </div>
    </section>
  )
}
