import { useEffect, useRef, useState, type Ref } from 'react'
import { AlertTriangle, Check, ChevronDown, Download, RotateCw, Sparkles } from 'lucide-react'
import { Presence } from './motion'
import { ASSIST_OPTIONS, assistButtonClass } from './assistParts'
import type { AssistMode } from '../assist/types'
import type { EngineStatus } from '../assist/useSmartAssist'
import { useI18n } from '../hooks/useI18n'
import type { MessageKey, Vars } from '../lib/i18n'
import { loadModelNoticeSeen, saveModelNoticeSeen } from '../lib/storage'
import { useReturnFocus } from '../hooks/useReturnFocus'

interface AssistToggleProps {
  mode: AssistMode
  status: EngineStatus
  onChange: (mode: AssistMode) => void
  /** Try the model download again (after `fallback`). */
  onRetry?: () => void
  /** Icon-only (mobile): the native select sits invisibly on top. */
  compact?: boolean
  /** Bumped by the command palette's "Rules + AI" before the notice was seen: open here, on the notice. */
  noticeRequest?: number
}

function statusText(mode: AssistMode, status: EngineStatus, t: (k: MessageKey, v?: Vars) => string): string {
  if (mode === 'off') return t('assist.status.off')
  switch (status.state) {
    case 'loading':
      return status.progress != null ? t('assist.status.loadingPct', { pct: Math.round(status.progress * 100) }) : t('assist.status.loading')
    case 'fallback':
      return t('assist.status.fallback', { reason: status.reason })
    case 'ready':
      return status.kind === 'model' ? t('assist.status.model') : t('assist.status.heuristics')
    default:
      return t('assist.label')
  }
}


export function AssistToggle({ mode, status, onChange, onRetry, compact = false, noticeRequest = 0 }: AssistToggleProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [focus, setFocus] = useState(0)
  // First pick of Rules + AI: say what gets downloaded and stored before doing it.
  const [notice, setNotice] = useState(false)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  useReturnFocus(open, rootRef)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const active = mode !== 'off'
  // Rules + AI's model: progress and failure show on the button itself (a tooltip never reaches a phone).
  const warn = mode === 'model' && status.state === 'fallback'
  const loading = mode === 'model' && status.state === 'loading'
  const pct = loading && status.progress != null ? Math.round(status.progress * 100) : null
  const shortLabel = loading ? (pct != null ? `${pct}%` : '…') : warn ? t('assist.short.heuristics') : t(`assist.short.${mode}`)

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [open])

  useEffect(() => {
    if (!noticeRequest) return
    setOpen(true)
    setNotice(true)
  }, [noticeRequest])

  // Move DOM focus with the roving index while the menu is open.
  useEffect(() => {
    if (open && !notice) itemRefs.current[focus]?.focus({ preventScroll: true })
  }, [open, focus, notice])

  useEffect(() => {
    if (!open) setNotice(false)
    else if (notice) confirmRef.current?.focus({ preventScroll: true })
  }, [open, notice])

  const enabledIdx = ASSIST_OPTIONS.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0)
  const openMenu = () => {
    setFocus(Math.max(0, ASSIST_OPTIONS.findIndex((o) => o.id === mode)))
    setOpen(true)
  }
  const choose = (id: AssistMode) => {
    if (id === 'model' && mode !== 'model' && !loadModelNoticeSeen()) {
      setNotice(true)
      return
    }
    onChange(id)
    setOpen(false)
  }
  const confirmModel = () => {
    saveModelNoticeSeen(true)
    onChange('model')
    setOpen(false)
  }
  const onMenuKey = (e: React.KeyboardEvent) => {
    const pos = enabledIdx.indexOf(focus)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setFocus(enabledIdx[(pos + 1) % enabledIdx.length])
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setFocus(enabledIdx[(pos - 1 + enabledIdx.length) % enabledIdx.length])
    } else if (e.key === 'Escape') {
      setOpen(false)
    } else if (e.key === 'Tab') {
      // Tab closes the menu onto its button; the next Tab moves on (not into the menu while it fades out).
      e.preventDefault()
      rootRef.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
      setOpen(false)
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        title={statusText(mode, status, t)}
        // The visible words first ("Assist: Rules"), so the name matches what's on screen (WCAG 2.5.3).
        aria-label={compact ? t('assist.label') : `Assist: ${shortLabel} — ${t('assist.label')}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            openMenu()
          }
        }}
        className={assistButtonClass({ warn, active, open, compact })}
      >
        <AssistButtonFace warn={warn} loading={loading} pct={pct} shortLabel={shortLabel} compact={compact} open={open} />
      </button>

      <Presence
        show={open}
        enter="anim-menu-in"
        exit="anim-menu-out"
        duration={140}
        className={
          compact
            ? 'fixed inset-x-3 top-[3.75rem] z-40 origin-top'
            : 'absolute left-0 top-10 z-40 w-64 origin-top-left'
        }
      >
        <div
          role="menu"
          aria-label={t('assist.label')}
          onKeyDown={onMenuKey}
          className="whitespace-normal rounded-lg border border-line bg-surface p-1.5 shadow-lg dark:border-dark-line dark:bg-dark-surface-soft"
        >
          <p className="px-2.5 pb-1.5 pt-1 text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-dark-ink-muted">
            Smart Assist
          </p>
          {!notice && warn && (
            <div className="anim-rise mx-1 mb-1.5 rounded-md border border-amber-500/40 bg-amber-500/5 px-2.5 py-2">
              <p className="flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {t('assist.failed.title')}
              </p>
              <p className="mt-1 text-xs leading-5 text-ink-muted dark:text-dark-ink-muted">{t('assist.failed.body')}</p>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="press mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent dark:border-dark-line dark:text-dark-ink dark:hover:border-dark-accent dark:hover:text-dark-accent"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  {t('assist.failed.retry')}
                </button>
              )}
            </div>
          )}
          {!notice && loading && (
            <p className="mx-2.5 mb-1.5 text-xs text-ink-muted dark:text-dark-ink-muted">
              {pct != null ? t('assist.status.loadingPct', { pct }) : t('assist.status.loading')}
            </p>
          )}
          {notice ? (
            <AssistNotice confirmRef={confirmRef} onConfirm={confirmModel} onCancel={() => setNotice(false)} />
          ) : (
          <div className="anim-stagger flex flex-col">
            {ASSIST_OPTIONS.map((o, i) => (
              <AssistOption
                key={o.id}
                option={o}
                selected={o.id === mode}
                focused={focus === i}
                buttonRef={(el) => {
                  itemRefs.current[i] = el
                }}
                onClick={() => choose(o.id)}
                onMouseEnter={() => !o.disabled && setFocus(i)}
              />
            ))}
          </div>
          )}
        </div>
      </Presence>
    </div>
  )
}

// The pieces below are shared with the start screen's demo (HomeDemo), which plays them without touching settings —
// so the demo shows the real button, menu and notice, and can't drift from them.


/** What the Assist button shows: icon, download progress, "Assist: …" and the chevron. */
export function AssistButtonFace({ warn, loading, pct, shortLabel, compact, open }: { warn: boolean; loading: boolean; pct: number | null; shortLabel: string; compact: boolean; open: boolean }) {
  return (
    <>
      {warn ? (
        <AlertTriangle className="anim-pop h-3.5 w-3.5" />
      ) : (
        <Sparkles className={`hover-sparkle h-3.5 w-3.5 ${loading ? 'animate-pulse' : ''}`} />
      )}
      {loading && (
        // Download progress along the bottom edge — on phones too, where the button is icon-only.
        <span aria-hidden className="pointer-events-none absolute inset-x-1 bottom-0.5 h-0.5 overflow-hidden rounded-full bg-accent/15 dark:bg-dark-accent/20">
          <span
            className="block h-full origin-left rounded-full bg-accent transition-transform duration-200 dark:bg-dark-accent"
            style={{ transform: `scaleX(${pct != null ? pct / 100 : 0.15})` }}
          />
        </span>
      )}
      {!compact && (
        <>
          <span className="tabular-nums">Assist: {shortLabel}</span>
          <ChevronDown className={`h-3 w-3 opacity-60 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </>
      )}
    </>
  )
}

/** First pick of Rules + AI: what gets downloaded and stored, before doing it. */
export function AssistNotice({ confirmRef, onConfirm, onCancel }: { confirmRef?: Ref<HTMLButtonElement>; onConfirm?: () => void; onCancel?: () => void }) {
  const { t } = useI18n()
  return (
    <div className="anim-rise px-2.5 pb-1.5 pt-0.5">
      <p className="flex items-center gap-2 text-sm font-medium text-ink dark:text-dark-ink">
        <Download className="h-4 w-4 text-accent dark:text-dark-accent" />
        {t('assist.notice.title')}
      </p>
      <p className="mt-2 text-xs leading-5 text-ink-muted dark:text-dark-ink-muted">{t('assist.notice.body')}</p>
      <p className="mt-1.5 text-xs leading-5 text-ink-muted dark:text-dark-ink-muted">{t('assist.notice.remove')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          ref={confirmRef}
          type="button"
          onClick={onConfirm}
          className="press inline-flex min-h-9 items-center gap-1.5 rounded-md bg-accent px-3 text-xs font-medium text-white transition-colors hover:bg-accent-strong dark:bg-dark-accent dark:text-dark-surface dark:hover:bg-dark-accent-strong"
        >
          {t('assist.notice.confirm')}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-9 items-center rounded-md px-3 text-xs text-ink-muted transition-colors hover:text-ink dark:text-dark-ink-muted dark:hover:text-dark-ink"
        >
          {t('assist.notice.cancel')}
        </button>
      </div>
    </div>
  )
}

type AssistOptionDef = (typeof ASSIST_OPTIONS)[number]

/** One mode in the menu: icon, name, what it does, ✓ on the current one. */
export function AssistOption({
  option,
  selected,
  focused,
  buttonRef,
  onClick,
  onMouseEnter,
}: {
  option: AssistOptionDef
  selected: boolean
  focused: boolean
  buttonRef?: (el: HTMLButtonElement | null) => void
  onClick?: () => void
  onMouseEnter?: () => void
}) {
  const { t } = useI18n()
  const o = option
  const Icon = o.icon
  return (
    <button
      ref={buttonRef}
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      disabled={o.disabled}
      tabIndex={focused ? 0 : -1}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      className={`flex min-h-11 items-center gap-3 rounded-md px-2.5 py-2 text-left outline-none transition-colors md:min-h-0 ${
        o.disabled
          ? 'cursor-not-allowed opacity-50'
          : focused
            ? 'bg-surface-soft dark:bg-dark-surface-raised'
            : ''
      }`}
    >
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
          selected
            ? 'bg-accent text-white dark:bg-dark-accent dark:text-dark-surface'
            : 'bg-surface-soft text-ink-muted dark:bg-dark-surface-raised dark:text-dark-ink-muted'
        }`}
      >
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink dark:text-dark-ink">{t(`assist.short.${o.id}`)}</span>
        <span className="block text-[11px] text-ink-muted dark:text-dark-ink-muted">{t(`assist.desc.${o.id}`)}</span>
      </span>
      {selected && <Check className="anim-pop h-4 w-4 shrink-0 text-accent dark:text-dark-accent" />}
    </button>
  )
}

