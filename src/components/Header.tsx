import { useKeyStyle } from '../hooks/useKeyStyle'
import { shortcut } from '../lib/keyStyle'
import { useI18n } from '../hooks/useI18n'
import {
  ArrowLeft,
  Check,
  Clipboard,
  FilePlus2,
  FolderOpen,
  PenLine,
  Info,
  Eye,
  ListTree,
  Lock,
  X,
} from 'lucide-react'
import type { ViewMode } from '../lib/viewMode'
import { ThemeToggle } from './ThemeToggle'
import { DocName } from './DocName'
import { ExportMenu } from './ExportMenu'
import type { Theme } from '../hooks/useTheme'
import { AssistToggle } from './AssistToggle'
import { CollapseX } from './motion'
import { HistoryMenu } from './HistoryMenu'
import { MoreMenu } from './MoreMenu'
import type { HistoryEntry } from '../lib/history'
import type { FileFormat } from '../lib/file'
import type { AssistMode } from '../assist/types'
import type { EngineStatus } from '../assist/useSmartAssist'

interface HeaderProps {
  hasDocument: boolean
  filename: string | null
  isDirty: boolean
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void
  onNew: () => void
  onOpen: () => void
  onCopy: () => void
  copied: boolean
  /** The Export panel (also opened by ⌘/Ctrl + S, so its state lives in App). */
  exportOpen: boolean
  onExportOpenChange: (open: boolean) => void
  exportName: string
  /** How the opened file was written: the Export panel says it's kept. */
  exportFormat?: FileFormat
  onExport: (name: string) => void
  /** Export → Save as PDF: the print dialog, under this name. */
  onPrintPdf: (name: string) => void
  onRename: (name: string) => void
  /** ✕ next to the name (the phone menu's "Close document"): back to the start screen; it stays in Recent. */
  onCloseDocument: () => void
  theme: Theme
  onToggleTheme: () => void
  isDesktop: boolean
  assistMode: AssistMode
  assistStatus: EngineStatus
  /** Try the Rules + AI model download again after it failed. */
  onAssistRetry: () => void
  onAssistModeChange: (mode: AssistMode) => void
  onAbout: () => void
  /** Logo / app name → back to the app (open document or start screen). */
  onHome: () => void
  appIconSrc: string
  history: HistoryEntry[]
  currentDocId?: string
  onOpenHistory: (entry: HistoryEntry) => void
  onRemoveHistory: (id: string) => void
  onClearHistory: () => void
  showingAbout?: boolean
  /** On a technical docs page (read-only): the header says so instead of offering Edit. */
  docsPage?: boolean
  /** The open document is read-only (over 5 MB): no Edit, a "Read-only" mark instead. */
  readOnly?: boolean
  outlineOpen: boolean
  onToggleOutline: () => void
  /** The document bar (with its own tab icons) is on screen: the Outline button steps aside. */
  outlineButtonHidden?: boolean
  /** Counter from the command palette: open the Assist menu on the Rules + AI download notice. */
  assistNoticeRequest?: number
}

const actionButton =
  'inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent dark:border-dark-line dark:bg-dark-surface-soft dark:text-dark-ink dark:hover:border-dark-accent dark:hover:text-dark-accent'

// Same button, highlighted (Outline open, just copied) — its own classes so the base border/text colors don't win.
const actionButtonOn =
  'inline-flex h-8 items-center gap-1.5 rounded-md border border-accent bg-surface px-2.5 text-xs font-medium text-accent transition-colors dark:border-dark-accent dark:bg-dark-surface-soft dark:text-dark-accent'

export function Header({
  hasDocument,
  filename,
  isDirty,
  viewMode,
  onViewModeChange,
  onNew,
  onOpen,
  onCopy,
  copied,
  exportOpen,
  onExportOpenChange,
  exportName,
  exportFormat,
  onExport,
  onPrintPdf,
  onRename,
  onCloseDocument,
  theme,
  onToggleTheme,
  isDesktop,
  assistMode,
  assistStatus,
  onAssistRetry,
  onAssistModeChange,
  onAbout,
  onHome,
  appIconSrc,
  history,
  currentDocId,
  onOpenHistory,
  onRemoveHistory,
  onClearHistory,
  showingAbout = false,
  docsPage = false,
  readOnly = false,
  outlineOpen,
  onToggleOutline,
  outlineButtonHidden = false,
  assistNoticeRequest,
}: HeaderProps) {
  const { t } = useI18n()
  const { keyStyle } = useKeyStyle()
  const compact = !isDesktop
  const showBackToEditor = compact && hasDocument && viewMode === 'preview' && !showingAbout && !readOnly
  const editing = viewMode === 'edit'

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center gap-2 border-b pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:gap-3 border-line bg-surface px-4 dark:border-dark-line dark:bg-dark-surface">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {showBackToEditor ? (
          <button
            key="back"
            type="button"
            onClick={() => onViewModeChange('edit')}
            className="anim-slide-in-left -ml-2 inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-sm font-medium text-ink transition-colors hover:text-accent dark:text-dark-ink dark:hover:text-dark-accent"
          >
            <ArrowLeft className="h-4 w-4" />
            {t('action.edit')}
          </button>
        ) : (
          <>
            {/* On About and the docs pages the logo leaves them, and says where to. Elsewhere it would do nothing, so it
                isn't a button there (development check #6: "Back to Marksage" on the editor read as a broken Back). */}
            {showingAbout ? (
              <button
                type="button"
                data-brand
                onClick={onHome}
                aria-label={`${t('app.name')} — ${hasDocument ? t('app.backToDocument') : t('app.backToStart')}`}
                title={hasDocument ? t('app.backToDocument') : t('app.backToStart')}
                className="group -ml-1 inline-flex min-w-0 shrink-0 cursor-pointer items-center gap-2.5 rounded-md px-1 py-0.5"
              >
                <img src={appIconSrc} alt="" className="h-5 w-5 shrink-0 transition-transform duration-200 group-hover:scale-110 group-active:scale-95 motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
                <span className="min-w-0 truncate text-sm font-semibold tracking-tight text-ink transition-colors group-hover:text-accent dark:text-dark-ink dark:group-hover:text-dark-accent">
                  {t('app.name')}
                </span>
              </button>
            ) : (
              <span data-brand className="-ml-1 inline-flex min-w-0 shrink-0 select-none items-center gap-2.5 px-1 py-0.5">
                <img src={appIconSrc} alt="" className="h-5 w-5 shrink-0" />
                <span className="min-w-0 truncate text-sm font-semibold tracking-tight text-ink dark:text-dark-ink">{t('app.name')}</span>
              </span>
            )}
            {/* About and the docs pages hide the document's controls: they'd act on a document that isn't on screen. */}
            {hasDocument && !showingAbout && (
              <>
                <DocName filename={filename} isDirty={isDirty} onRename={onRename} />
                <button
                  type="button"
                  onClick={onCloseDocument}
                  aria-label={t('action.closeDocument')}
                  title={t('action.closeTitle')}
                  className="anim-fade -ml-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-soft hover:text-ink dark:text-dark-ink-muted dark:hover:bg-dark-surface-soft dark:hover:text-dark-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </>
        )}
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
        <CollapseX show={hasDocument && editing && !showingAbout} gap={compact ? 6 : 8}>
          <AssistToggle mode={assistMode} status={assistStatus} onChange={onAssistModeChange} onRetry={onAssistRetry} compact={compact} noticeRequest={assistNoticeRequest} />
        </CollapseX>

        <CollapseX show={hasDocument && !compact && !showingAbout && !outlineButtonHidden}>
          <button
            type="button"
            onClick={onToggleOutline}
            aria-pressed={outlineOpen}
            title={t('outline.toggleTitle')}
            className={outlineOpen ? actionButtonOn : actionButton}
          >
            <ListTree className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">{t('outline.toggle')}</span>
          </button>
        </CollapseX>

        {/* The docs pages: a disabled "Read-only" in place of Edit — Marksage's docs aren't editable here. */}
        <CollapseX show={(docsPage || (readOnly && hasDocument && !showingAbout)) && isDesktop}>
          <span
            role="note"
            aria-disabled="true"
            title={docsPage ? t('docs.readOnlyTitle') : t('large.readOnlyTitle')}
            className="inline-flex h-8 cursor-not-allowed select-none items-center gap-1.5 rounded-md border border-dashed border-line px-2.5 text-xs font-medium text-ink-muted dark:border-dark-line dark:text-dark-ink-muted"
          >
            <Lock className="h-3.5 w-3.5" />
            {t('docs.readOnly')}
          </span>
        </CollapseX>

        <CollapseX show={hasDocument && isDesktop && !showingAbout && !readOnly}>
          <button
            type="button"
            onClick={() => onViewModeChange(editing ? 'preview' : 'edit')}
            title={editing ? t('action.previewTitle') : t('action.editTitle')}
            className={actionButton}
          >
            <span key={editing ? 'p' : 'e'} className="anim-spin-in inline-flex">
              {editing ? <Eye className="h-3.5 w-3.5" /> : <PenLine className="h-3.5 w-3.5" />}
            </span>
            <span key={editing ? 'pt' : 'et'} className="anim-rise hidden lg:inline">{editing ? t('action.preview') : t('action.edit')}</span>
          </button>
        </CollapseX>

        <CollapseX show={hasDocument && !compact && !showingAbout}>
          <button
            type="button"
            onClick={onCopy}
            title={t('action.copyTitle', { keys: shortcut(['mod', 'shift', 'c'], keyStyle) })}
            className={copied ? actionButtonOn : actionButton}
          >
            {copied ? <Check className="anim-pop h-3.5 w-3.5" /> : <Clipboard className="h-3.5 w-3.5" />}
            <span key={copied ? 'c' : 'n'} className={copied ? 'anim-rise' : 'hidden xl:inline'}>{copied ? t('action.copied') : t('action.copy')}</span>
          </button>
        </CollapseX>

        {!compact && (
          <>
            <button type="button" onClick={onNew} title={t('action.newDocument')} className={actionButton}>
              <FilePlus2 className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{t('action.new')}</span>
            </button>

            <button type="button" onClick={onOpen} title={t('action.openTitle', { keys: shortcut(['mod', 'o'], keyStyle) })} className={actionButton}>
              <FolderOpen className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{t('action.open')}</span>
            </button>
          </>
        )}

        <CollapseX show={hasDocument && !showingAbout} gap={compact ? 6 : 8}>
          <ExportMenu open={exportOpen} onOpenChange={onExportOpenChange} defaultName={exportName} format={exportFormat} onExport={onExport} onPrintPdf={onPrintPdf} compact={compact} />
        </CollapseX>

        <HistoryMenu
          entries={history}
          currentId={currentDocId}
          currentOpens={showingAbout}
          onOpen={onOpenHistory}
          onRemove={onRemoveHistory}
          onClear={onClearHistory}
          compact={compact}
        />

        {compact ? (
          <MoreMenu
            hasDocument={hasDocument && !showingAbout}
            copied={copied}
            theme={theme}
            onNew={onNew}
            onOpen={onOpen}
            onCopy={onCopy}
            onAbout={onAbout}
            onToggleTheme={onToggleTheme}
            onOutline={showingAbout ? undefined : onToggleOutline}
            filename={filename}
            isDirty={isDirty}
            onRename={onRename}
            onCloseDocument={onCloseDocument}
          />
        ) : (
          <>
        <button
          type="button"
          onClick={onAbout}
          aria-label={t('action.about')}
          title={t('action.about')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line bg-surface text-ink-muted transition-colors hover:border-accent hover:text-accent dark:border-dark-line dark:bg-dark-surface-soft dark:text-dark-ink-muted dark:hover:border-dark-accent dark:hover:text-dark-accent"
        >
          <Info className="h-4 w-4" />
        </button>

        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          </>
        )}
      </div>
    </header>
  )
}
