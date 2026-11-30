import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, ChevronUp, ClipboardPaste, FilePlus2, FileText, FolderOpen, Milestone, PlayCircle, Sparkles } from 'lucide-react'
import { Presence } from './motion'
import { searchHistory, type HistoryEntry } from '../lib/history'
import { HistoryList } from './HistoryList'
import { ClearHistory, HistorySearch } from './HistoryTools'
import { useI18n } from '../hooks/useI18n'

// The Smart Assist demo: its own chunk, so the start screen's first load doesn't pay for it.
const HomeDemo = lazy(() => import('./HomeDemo'))

interface EmptyStateProps {
  isDragging: boolean
  onOpenFile: () => void
  /** Read the clipboard: 'empty' shows a hint here; 'blocked' is handled by the app (opens the editor to paste into). */
  onPaste: () => Promise<'ok' | 'empty' | 'blocked'>
  onNew: () => void
  /** Phones and tablets: no drag & drop, no Ctrl/Cmd + V — the copy says so. */
  isTouch: boolean
  onPrivacy: () => void
  /** The sample document (Smart Assist tour) — the same one as About's "Try it on a sample document". */
  onTrySample: () => void
  onStory: () => void
  /** The app icon the user picked (About → Appearance), the same one as the header and the tab. */
  logoSrc: string
  history: HistoryEntry[]
  onOpenHistory: (entry: HistoryEntry) => void
  onRemoveHistory: (id: string) => void
  onClearHistory: () => void
}

export function EmptyState({ isDragging, onOpenFile, onPaste, onNew, isTouch, onPrivacy, onTrySample, onStory, logoSrc, history, onOpenHistory, onRemoveHistory, onClearHistory }: EmptyStateProps) {
  const { t } = useI18n()
  const [hint, setHint] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const matches = searchHistory(history, query, t('doc.untitled'))

  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(null), 4000)
    return () => window.clearTimeout(timer)
  }, [hint])

  const returning = history.length > 0
  const [demoOpen, setDemoOpen] = useState(false)

  const handlePaste = async () => {
    if ((await onPaste()) === 'empty') setHint(t('empty.clipboardEmpty'))
  }

  // The ways to open a file: drop, or the three buttons one above the other (Pablo, 2026-11-29: he preferred this to a
  // compact row). Two widths line the whole column up (2026-11-30): boxes (pitch, demo, this drop box, Recent) are
  // max-w-xl; filled buttons (Try it on a sample document, Open / Paste / Start writing) are max-w-xs — the sample's
  // longest label (PT-BR, ~308 px) fits it. On narrow phones the drop box's inset (2 px border + p-4 each side, 2.25rem)
  // caps its buttons first, so the sample takes the same inset and the two stay one width.
  const actions = (
    <div
      className={`flex w-full max-w-xl flex-col items-center rounded-xl border-2 border-dashed p-4 text-center sm:p-10 transition-all duration-200 ${
        isDragging
          ? 'scale-[1.02] border-accent bg-accent/5 dark:border-dark-accent dark:bg-dark-accent/10'
          : 'border-line dark:border-dark-line'
      }`}
    >
      <FileText
        className={`mb-4 h-10 w-10 transition-transform duration-300 ${isDragging ? '-translate-y-1 scale-110 ' : ''}${isDragging ? 'text-accent dark:text-dark-accent' : 'text-ink-muted dark:text-dark-ink-muted'}`}
      />
      <p className="text-sm font-medium text-ink dark:text-dark-ink">
        {isDragging ? t('empty.dropHere') : isTouch ? t('empty.titleTouch') : t('empty.drop')}
      </p>
      {!isTouch && <p className="mt-1 text-xs text-ink-muted dark:text-dark-ink-muted">{t('empty.or')}</p>}
      <div className="mt-4 flex w-full max-w-xs flex-col gap-2">
        <button type="button" onClick={onOpenFile} className="tap press inline-flex w-full items-center justify-center gap-2 rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-accent hover:text-accent dark:border-dark-line dark:bg-dark-surface-soft dark:text-dark-ink dark:hover:border-dark-accent dark:hover:text-dark-accent">
          <FolderOpen className="h-4 w-4" />
          {t('empty.open')}
        </button>
        <button type="button" onClick={handlePaste} className="tap press inline-flex w-full items-center justify-center gap-2 rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-accent hover:text-accent dark:border-dark-line dark:bg-dark-surface-soft dark:text-dark-ink dark:hover:border-dark-accent dark:hover:text-dark-accent">
          <ClipboardPaste className="h-4 w-4" />
          {t('empty.paste')}
        </button>
        <button type="button" onClick={onNew} className="tap press inline-flex w-full items-center justify-center gap-2 rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-accent hover:text-accent dark:border-dark-line dark:bg-dark-surface-soft dark:text-dark-ink dark:hover:border-dark-accent dark:hover:text-dark-accent">
          <FilePlus2 className="h-4 w-4" />
          {t('empty.new')}
        </button>
      </div>
      {hint && (
        <p role="status" className="anim-rise mt-3 text-xs text-accent dark:text-dark-accent">
          {hint}
        </p>
      )}
      <p className="mt-6 text-xs text-ink-muted dark:text-dark-ink-muted">
        {t('empty.supports')}{' '}
        <button type="button" onClick={onPrivacy} className="underline decoration-line underline-offset-2 transition-colors hover:text-accent dark:decoration-dark-line dark:hover:text-dark-accent">
          {t('empty.privacy')}
        </button>
      </p>
    </div>
  )
  // One above the other (Pablo, 2026-11-29): in a row, the wider column fit the sample and the story side by side,
  // and "See Smart Assist in action" wrapped alone under them.
  const links = (extra?: ReactNode) => (
    <div className="flex w-full flex-col items-center gap-1">
      <button
        type="button"
        onClick={onTrySample}
        className="tap press group inline-flex w-full max-w-[min(20rem,calc(100%_-_2.25rem))] items-center justify-center gap-2 rounded-md bg-accent px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-strong dark:bg-dark-accent dark:text-dark-surface dark:hover:bg-dark-accent-strong"
      >
        <Sparkles className="hover-sparkle h-4 w-4" /> {t('empty.trySample')}
      </button>
      <button
        type="button"
        onClick={onStory}
        className="tap group inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-accent hover:bg-accent/5 dark:text-dark-accent dark:hover:bg-dark-accent/10"
      >
        <Milestone className="h-4 w-4" /> {t('empty.story')}
        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
      </button>
      {extra}
    </div>
  )
  // The placeholder holds the demo's height (stage + controls), so nothing below jumps when it arrives.
  const demo = (
    <Suspense fallback={<div aria-hidden className="h-[23.75rem] w-full" />}>
      <HomeDemo />
    </Suspense>
  )

  // One column, always in the same order (Pablo, 2026-11-28: side-by-side columns that rearranged by state felt like a
  // Transformer): what Marksage is, the demo, the sample and the story, the ways to open a file, Recent. First visit
  // (nothing in Recent): the demo plays. Returning: it's one click away, so Open / Paste and Recent come up first.
  return (
    <main className="anim-rise scroll-area flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-5 overflow-y-auto p-5 sm:p-6">
      {/* What Marksage is, for someone landing here cold (a shared link): the line, the tour, the story. */}
      <section className="flex w-full max-w-xl flex-col items-center text-center">
        {/* drop-shadow, not box-shadow: it follows each icon's own corners (Classic's are tighter than the others'). */}
        <img src={logoSrc} alt="" aria-hidden width={56} height={56} className="anim-pop mb-3 h-12 w-12 drop-shadow-sm" />
        <h1 className="text-balance text-xl font-semibold tracking-tight text-ink dark:text-dark-ink">{t('empty.tagline')}</h1>
        <p className="mt-2 text-pretty text-sm leading-6 text-ink-muted dark:text-dark-ink-muted">{t('empty.pitch')}</p>
      </section>
      {!returning && <div className="w-full max-w-xl">{demo}</div>}
      <div className="flex w-full max-w-xl flex-col items-center">
        {links(
          returning && (
            <button
              type="button"
              aria-expanded={demoOpen}
              onClick={() => setDemoOpen((o) => !o)}
              className="tap group inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-accent hover:bg-accent/5 dark:text-dark-accent dark:hover:bg-dark-accent/10"
            >
              {demoOpen ? <ChevronUp className="h-4 w-4" /> : <PlayCircle className="h-4 w-4" />}
              {demoOpen ? t('demo.hide') : t('demo.watch')}
            </button>
          ),
        )}
        {returning && (
          <Presence show={demoOpen} enter="anim-rise" exit="anim-fade-out" className="mt-5 w-full">
            {demo}
          </Presence>
        )}
      </div>
      {actions}
      {history.length > 0 && (
        <section className="w-full max-w-xl">
          <div className="mb-2 flex items-center justify-between gap-2 px-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-dark-ink-muted">
              {t('history.title')}
            </h2>
            <ClearHistory count={history.length} onClear={onClearHistory} />
          </div>
          {history.length > 5 && (
            <div className="mb-1.5 px-1">
              <HistorySearch value={query} onChange={setQuery} />
            </div>
          )}
          {matches.length === 0 ? (
            <p className="anim-rise px-2.5 py-3 text-center text-xs text-ink-muted dark:text-dark-ink-muted">
              {t('history.noMatches', { q: query.trim() })}
            </p>
          ) : (
            <HistoryList entries={matches} onOpen={onOpenHistory} onRemove={onRemoveHistory} limit={query ? 8 : 5} />
          )}
        </section>
      )}
    </main>
  )
}
