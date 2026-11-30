import { Children, cloneElement, isValidElement, memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { HTMLAttributes, ReactElement, ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Components, Options } from 'react-markdown'
import type { ReadabilityMark } from '../assist/types'
import { rehypeSourceLines } from '../lib/scrollSync'
import { useI18n } from '../hooks/useI18n'
import { CodeBlock } from './CodeBlock'
import { MermaidBlock } from './MermaidView'
import { codeOf } from '../lib/codeOf'
import { splitMarkdown } from '../lib/chunks'
import { remoteHost } from '../lib/remoteImages'
import { ImageOff } from 'lucide-react'
import { HeadingNote } from './HeadingNote'
import { PieceStartsContext } from './headingNotes'

interface MarkdownPreviewProps {
  content: string
  /** Smart Assist readability — per-`##` marks. */
  readability?: ReadabilityMark[]
  /** Replace a fenced block with something else (the docs page renders its diagrams this way). */
  renderBlock?: (lang: string, code: string) => ReactNode | null
  /** Relative links that stay in the app: href → in-app hash (the docs link to each other this way). */
  internalLinks?: Record<string, string>
  /** Shown in place of an empty document (the split view's preview pane). */
  emptyHint?: string
  /** Load images from other websites (About → Privacy & storage); off shows a placeholder instead. */
  remoteImages?: boolean
}

const DOT_COLORS = ['bg-emerald-500/70', 'bg-emerald-500/70', 'bg-amber-500/70', 'bg-orange-500/80', 'bg-red-500/80']

const REMARK = [remarkGfm]
const REHYPE = [rehypeSourceLines]

/**
 * Rendered Markdown (React elements), kept across mounts. Opening or closing the editor moves the preview to another
 * place in the page, so React mounts it again — and parsing a 600-line document again took ~50 ms of the editor's
 * opening frame. The same text with the same renderers gives the same elements, so they're reused: only the DOM is
 * built again. Per set of renderers (`sharedMemo` keeps them the same object across mounts), least recently used out.
 */
const trees = new WeakMap<Components, Map<string, ReactElement>>()
const TREE_CACHE = 600

function renderMarkdown(text: string, components: Components, chunk: number | null): ReactElement {
  let byText = trees.get(components)
  if (!byText) trees.set(components, (byText = new Map()))
  const key = `${chunk ?? ''}\u0000${text}`
  let tree = byText.get(key)
  if (tree) byText.delete(key) // re-inserted below: most recent last
  else {
    const rehype: Options['rehypePlugins'] = chunk === null ? REHYPE : [[rehypeSourceLines, { chunk }]]
    // react-markdown's component is a plain function (no hooks): called directly, its output can be kept.
    tree = ReactMarkdown({ children: text, remarkPlugins: REMARK, rehypePlugins: rehype, components })
    if (byText.size >= TREE_CACHE) byText.delete(byText.keys().next().value!)
  }
  byText.set(key, tree)
  return tree
}

/** Like `useMemo`, but shared by every mount: the same inputs give the same object, also after a remount. */
const shared: { deps: unknown[]; value: unknown }[] = []
function sharedMemo<T>(factory: () => T, deps: unknown[]): T {
  const hit = shared.find((e) => e.deps.length === deps.length && e.deps.every((d, i) => Object.is(d, deps[i])))
  if (hit) return hit.value as T
  const value = factory()
  shared.unshift({ deps, value })
  shared.length = Math.min(shared.length, 8)
  return value
}

/** One piece of a long document; re-renders only when its own text (or the renderers) change. */
const Piece = memo(function Piece({ text, index, components }: { text: string; index: number; components: Components }) {
  return useMemo(() => renderMarkdown(text, components, index), [text, components, index])
})

/** Memoized: it re-renders only when the (deferred) content or its options change — not on every App render. */
export const MarkdownPreview = memo(function MarkdownPreview({ content, readability, renderBlock, internalLinks, emptyHint, remoteImages = false }: MarkdownPreviewProps) {
  const { t } = useI18n()
  const components = sharedMemo<Components>(() => {
    // Headings carry the review-notes button (HeadingNote: nothing without its context).
    const heading =
      (Tag: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6') =>
      ({ node: _node, children, ...rest }: HTMLAttributes<HTMLHeadingElement> & { node?: unknown }) => {
        const data = rest as Record<string, unknown>
        return (
          <Tag {...rest}>
            {children}
            <HeadingNote dataLine={data['data-line']} chunk={data['data-chunk']} relLine={data['data-rel-line']} />
          </Tag>
        )
      }
    const base: Components = {
      h1: heading('h1'),
      h2: heading('h2'),
      h3: heading('h3'),
      h4: heading('h4'),
      h5: heading('h5'),
      h6: heading('h6'),
      a: ({ href, children }) => {
        // In-document links (`[x](#install)`, footnotes) scroll the preview — never a new tab, and never the
        // page's hash, which is the app's own navigation (#about…).
        if (href?.startsWith('#'))
          return (
            <a
              href={href}
              onClick={(e) => {
                e.preventDefault()
                scrollToAnchor(e.currentTarget, href.slice(1))
              }}
            >
              {children}
            </a>
          )
        const internal = href ? internalLinks?.[href.replace(/^\.\//, '')] : undefined
        return internal ? (
          <a href={internal}>{children}</a>
        ) : (
          <a href={href} target="_blank" rel="noopener noreferrer">
            {children}
          </a>
        )
      },
      // Images from other websites load only when the reader allows it; a referrer is never sent.
      img: ({ node: _node, src, alt, ...rest }) => {
        const url = typeof src === 'string' ? src : undefined
        const host = remoteHost(url)
        if (host && !remoteImages) {
          const label = t('remote.placeholder', { host })
          return (
            <span title={url} className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-dashed border-line px-2 py-1 align-middle text-xs text-ink-muted dark:border-dark-line dark:text-dark-ink-muted">
              <ImageOff aria-hidden className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{alt ? `${alt} — ${label}` : label}</span>
            </span>
          )
        }
        return <img src={url} alt={alt ?? ''} referrerPolicy="no-referrer" loading="lazy" {...rest} />
      },
      // Task-list boxes are read-only: the name says which state, the item's text follows it.
      input: ({ node: _node, ...rest }) =>
        rest.type === 'checkbox' ? <input {...rest} aria-label={rest.checked ? t('preview.taskDone') : t('preview.taskOpen')} /> : <input {...rest} />,
      table: ({ node: _node, children, ...rest }) => <BigTable {...rest}>{children}</BigTable>,
      // Fenced blocks: highlighted when tagged, always with a copy button; ```mermaid ones drawn as diagrams. Props (data-line) stay on the
      // outer element, so scroll sync and the Outline still find the block.
      pre: ({ node, children, ref: _ref, ...rest }) => {
        const { lang, code } = codeOf(node)
        const custom = renderBlock?.(lang, code)
        if (custom) return <div {...(rest as HTMLAttributes<HTMLDivElement>)}>{custom}</div>
        // Diagrams: drawn by Mermaid (lazily), with a switch back to the code.
        if (lang.toLowerCase() === 'mermaid') return <MermaidBlock code={code} fallback={children} {...(rest as HTMLAttributes<HTMLDivElement>)} />
        return <CodeBlock lang={lang} code={code} fallback={children} {...(rest as HTMLAttributes<HTMLDivElement>)} />
      },
    }
    if (!readability?.length) return base
    const byHeading = new Map(readability.map((m) => [normalize(m.heading), m]))
    return {
      ...base,
      h2: ({ node: _node, children, ...rest }) => {
        const mark = byHeading.get(normalize(textOf(children)))
        const data = rest as Record<string, unknown>
        return (
          <h2 {...rest} className="relative">
            {mark && (
              // A visual cue, hidden from screen readers: a label here would join every heading's name, and the
              // Document tab says the same in words (aria-label on a plain span wasn't allowed anyway — axe, WebKit).
              <span
                aria-hidden
                title={t('readability.title', { label: t(`readability.${mark.value}`) })}
                className={`anim-pop absolute -left-4 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full ${DOT_COLORS[mark.value]}`}
              />
            )}
            {children}
            <HeadingNote dataLine={data['data-line']} chunk={data['data-chunk']} relLine={data['data-rel-line']} />
          </h2>
        )
      },
    }
  }, [readability, t, renderBlock, internalLinks, remoteImages])

  // Long documents render in pieces (lib/chunks.ts); afterwards each block gets the document's line back.
  const chunks = useMemo(() => splitMarkdown(content), [content])
  const pieceStarts = useMemo(() => chunks?.map((c) => c.line) ?? null, [chunks])
  const whole = useMemo(() => (chunks ? null : renderMarkdown(content, components, null)), [chunks, content, components])
  const rootRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!chunks || !rootRef.current) return
    rootRef.current.querySelectorAll<HTMLElement>('[data-rel-line]').forEach((el) => {
      const start = chunks[Number(el.dataset.chunk)]?.line ?? 0
      el.dataset.line = String(start + Number(el.dataset.relLine))
    })
  })

  return (
    <div ref={rootRef} className="markdown-body mx-auto w-full max-w-[900px] px-4 py-8 sm:px-6 sm:py-10">
      {emptyHint && !content.trim() ? (
        <p className="anim-fade text-sm text-ink-muted dark:text-dark-ink-muted">{emptyHint}</p>
      ) : chunks ? (
        <PieceStartsContext.Provider value={pieceStarts}>
          {chunks.map((c, i) => (
            <Piece key={i} index={i} text={c.text} components={components} />
          ))}
        </PieceStartsContext.Provider>
      ) : (
        whole
      )}
    </div>
  )
})


function textOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : isValidElement<{ children?: ReactNode }>(c) ? textOf(c.props.children) : ''))
    .join('')
}

/** Match raw Markdown heading text against rendered text (strip inline syntax). */
function normalize(s: string): string {
  return s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/** GitHub-style heading anchor: lowercase, punctuation dropped, spaces → "-". */
function slugOf(text: string): string {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')
}

/**
 * Scroll the preview to `#id`: an element with that id (footnotes), else the heading whose GitHub-style slug
 * matches — repeated headings get `-1`, `-2`… as on GitHub.
 */
function scrollToAnchor(from: HTMLElement, raw: string) {
  const root = from.closest('.markdown-body')
  if (!root || !raw) return
  let id = raw
  try {
    id = decodeURIComponent(raw)
  } catch {
    // Keep it as written.
  }
  let target: Element | null = root.querySelector(`[id="${CSS.escape(id)}"]`)
  if (!target) {
    const seen = new Map<string, number>()
    const want = id.toLowerCase()
    for (const h of root.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
      const base = slugOf(h.textContent ?? '')
      const n = seen.get(base) ?? 0
      seen.set(base, n + 1)
      if ((n ? `${base}-${n}` : base) === want) {
        target = h
        break
      }
    }
  }
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
}

/** Big tables show this many body rows until "Show all" (development check #16: 20 × 2,000 froze the page ~25 s). */
const TABLE_ROWS_SHOWN = 200

/** A table; past TABLE_ROWS_SHOWN body rows, the first ones plus "Show all N rows" and a note that it may be slow. */
function BigTable({ children, ...rest }: HTMLAttributes<HTMLTableElement>) {
  const { t, lang } = useI18n()
  const [all, setAll] = useState(false)
  let total = 0
  const shown = Children.map(children, (c) => {
    if (!isValidElement<{ children?: ReactNode }>(c) || c.type !== 'tbody') return c
    const rows = Children.toArray(c.props.children).filter(isValidElement)
    total = rows.length
    return all || total <= TABLE_ROWS_SHOWN ? c : cloneElement(c, undefined, rows.slice(0, TABLE_ROWS_SHOWN))
  })
  if (total <= TABLE_ROWS_SHOWN) return <table {...rest}>{children}</table>
  const n = total.toLocaleString(lang)
  return (
    <>
      <table {...rest}>{shown}</table>
      {!all && (
        <div className="not-prose -mt-2 mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted dark:text-dark-ink-muted">
          <span>{t('table.showing', { shown: TABLE_ROWS_SHOWN.toLocaleString(lang), total: n })}</span>
          <button type="button" onClick={() => setAll(true)} className="font-medium text-accent hover:underline dark:text-dark-accent">
            {t('table.showAll', { total: n })}
          </button>
          <span>{t('table.slowNote')}</span>
        </div>
      )}
    </>
  )
}
