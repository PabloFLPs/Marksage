import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import type { AssistMode, Suggestion } from '../assist/types'
import { useI18n } from '../hooks/useI18n'
import type { MessageKey } from '../lib/i18n'
import { AssistButtonFace, AssistNotice, AssistOption } from './AssistToggle'
import { ASSIST_OPTIONS, assistButtonClass } from './assistParts'
import { Presence } from './motion'
import { SuggestionBar } from './SuggestionBar'

/**
 * The start screen's demo: Smart Assist in three scenes, played with the app's own pieces — the suggestion bar, and
 * the Assist button, menu and download notice (AssistToggle) — so it can't drift from the real UI, speaks the user's
 * language, and stays sharp at any size. Nothing here touches settings or storage: it's a film made of components.
 * Lazy-loaded (EmptyState), so the start screen's first load doesn't pay for it.
 *
 * Directed like a product film (Pablo, 2026-11-28: "something an Apple UI designer would approve"):
 * - **A headline per scene** above the stage says what's happening, in a few words; it cross-fades between scenes.
 * - **A camera.** The stage frames where the action is — it eases in on the line being pasted into, follows the
 *   suggestion bar as it rises, closes in on the Assist button, pulls back to read the notice — then returns to the
 *   whole view. One easing for every move (iOS's sheet curve), nothing linear.
 * - **Touches, not a cursor.** As with iOS's "show touches": a touch appears where the finger lands, presses (and the
 *   control under it presses too), lifts with a ripple and is gone. Nothing travels across the screen between taps.
 * - **The edit menu for paste**: a tap on the line, the system's "Paste" callout, a tap on it — the text then arrives
 *   line by line. Changed lines cross-fade in; nothing jumps.
 * - **Pacing**: every result holds long enough to be read; the loop fades out and starts again (~30 s).
 *
 * Scenes: 1. a CSV pasted → Rules offers a table → Accept. 2. Assist → Rules + AI → the download notice (shown on
 * purpose: the real app asks first) → the models load. 3. code pasted without a language → the model offers "ts"
 * (✦) → Accept.
 *
 * It plays only while on screen and the tab is visible; Pause stops it (WCAG 2.2.2: anything that moves for more
 * than 5 s can be paused). With reduced motion it doesn't play on its own: it shows the last frame, and Play is there.
 */

/** What a touch or the camera can aim at. */
type Target = 'caret' | 'callout' | 'accept' | 'bar' | 'assist' | 'model' | 'confirm' | 'menu' | 'hit'
type Menu = 'closed' | 'options' | 'notice'

interface Frame {
  /** The scene (1-based): its headline, and its button under the stage. */
  step: number
  lines: string[]
  /** Lines just pasted or changed: they fade in, tinted for a moment. */
  hit: number[]
  suggestion: Suggestion | null
  mode: AssistMode
  menu: Menu
  /** Menu row under the finger. */
  focus: number
  /** Rules + AI's download, 0–100; null when not loading. */
  pct: number | null
  /** Lines scrolled up, as the real editor does to keep the caret's line above the suggestion bar. */
  scroll: number
  /** The edit menu's "Paste" callout over the caret. */
  callout: boolean
  /** A touch on this target — this frame only. */
  tap: Target | null
  /** What the camera frames, and how close; null = the whole view. */
  shot: { on: Target; zoom: number } | null
  /** The end of the loop: the stage fades out before starting again. */
  fade: boolean
}

const TITLE = ['# Q3 pricing', '']
const CSV = ['plan,price,seats', 'Starter,9,1', 'Team,29,5']
const TABLE = ['| plan | price | seats |', '|---|---|---|', '| Starter | 9 | 1 |', '| Team | 29 | 5 |']
const CODE = ['```', 'type Plan = { seats: number }', '```']
const CODE_TS = ['```ts', 'type Plan = { seats: number }', '```']

const noEdit = { edit: { from: 0, to: 0, insert: '' }, expected: '' }
const CSV_SUGGESTION: Suggestion = {
  key: 'demo-csv',
  feature: 'smartPaste',
  label: 'Convert CSV to Markdown table',
  message: { key: 'suggest.paste.csv' },
  confidence: 0.96,
  ...noEdit,
}
const FENCE_SUGGESTION: Suggestion = {
  key: 'demo-fence',
  feature: 'codeFence',
  label: 'Add language “ts” to code block',
  message: { key: 'suggest.fence', vars: { lang: 'ts' } },
  confidence: 0.97,
  by: 'model',
  ...noEdit,
}

const START: Frame = {
  step: 1,
  lines: [...TITLE, ''],
  hit: [],
  suggestion: null,
  mode: 'heuristics',
  menu: 'closed',
  focus: 1,
  pct: null,
  scroll: 0,
  callout: false,
  tap: null,
  shot: null,
  fade: false,
}

/** How long a touch takes, landing to gone (matches `.demo-tap`). */
const TAP = 560
const WITH_TABLE = [...TITLE, ...TABLE]

/** Each change and how long it stays on screen (ms); the last frame loops back to START. `tap` lasts one frame. */
const SCRIPT: [Partial<Frame>, number][] = [
  [{}, 800],
  // 1 — paste a CSV, take the table.
  [{ shot: { on: 'caret', zoom: 1.45 } }, 900],
  [{ tap: 'caret' }, TAP],
  [{ callout: true }, 650],
  [{ tap: 'callout' }, TAP],
  [{ callout: false, lines: [...TITLE, ...CSV], hit: [2, 3, 4], shot: { on: 'hit', zoom: 1.4 } }, 1100],
  [{ suggestion: CSV_SUGGESTION, shot: { on: 'bar', zoom: 1.3 } }, 1500],
  [{ tap: 'accept' }, TAP],
  [{ suggestion: null, lines: WITH_TABLE, hit: [2, 3, 4, 5], shot: { on: 'hit', zoom: 1.35 } }, 1800],
  [{ hit: [], shot: null }, 900],
  // 2 — turn on Rules + AI; it asks first.
  [{ step: 2, shot: { on: 'assist', zoom: 1.6 } }, 1000],
  [{ tap: 'assist' }, TAP],
  [{ menu: 'options', focus: 1, shot: null }, 1100],
  [{ tap: 'model', focus: 2 }, TAP],
  // The notice holds long enough to be read in part: the demo shows that Rules + AI asks before downloading.
  [{ menu: 'notice', shot: { on: 'menu', zoom: 1 } }, 2600],
  [{ tap: 'confirm' }, TAP],
  [{ menu: 'closed', mode: 'model', pct: 0, shot: { on: 'assist', zoom: 1.6 } }, 450],
  [{ pct: 40 }, 260],
  [{ pct: 75 }, 260],
  [{ pct: 100 }, 320],
  [{ pct: null }, 900],
  [{ shot: null }, 900],
  // 3 — code without a language: the model knows.
  [{ step: 3, lines: [...WITH_TABLE, '', ''], scroll: 3, shot: { on: 'caret', zoom: 1.45 } }, 1000],
  [{ tap: 'caret' }, TAP],
  [{ callout: true }, 650],
  [{ tap: 'callout' }, TAP],
  [{ callout: false, lines: [...WITH_TABLE, '', ...CODE], hit: [7, 8, 9], shot: { on: 'hit', zoom: 1.4 } }, 1000],
  [{ suggestion: FENCE_SUGGESTION, shot: { on: 'bar', zoom: 1.3 } }, 1600],
  [{ tap: 'accept' }, TAP],
  [{ suggestion: null, lines: [...WITH_TABLE, '', ...CODE_TS], hit: [7], shot: { on: 'hit', zoom: 1.4 } }, 1900],
  [{ hit: [], shot: null }, 1600],
  [{ fade: true }, 600],
]

/** The next frame: the patch on the last one, the one-frame touch cleared first. */
function step(f: Frame, patch: Partial<Frame>): Frame {
  return { ...f, tap: null, ...patch }
}

/** The last frame, whole, at rest: what reduced motion shows, and where a pause after the end sits. */
const LAST: Frame = { ...SCRIPT.reduce<Frame>((f, [patch]) => step(f, patch), START), fade: false, shot: null }

/** Editor line height (px), as `leading-6`. */
const LINE = 24

/** The frame the script is at after `index`'s change, at rest (no touch, no fade). */
const frameAt = (index: number): Frame => ({ ...SCRIPT.slice(0, index + 1).reduce<Frame>((f, [patch]) => step(f, patch), START), tap: null, fade: false })

/**
 * The scenes, found in the script (where `step` changes): where each starts and how long it runs — the scene
 * buttons under the stage start one, and fill as it plays. A new scene in the script gets its button by itself (it
 * needs a `demo.stepN` headline and a `demo.sceneN` label).
 */
const SCENES = SCRIPT.reduce<{ step: number; start: number; end: number }[]>((list, [patch], i) => {
  if (i > 0 && patch.step !== undefined && patch.step !== list[list.length - 1].step) list[list.length - 1].end = i
  if (i === 0 || (patch.step !== undefined && patch.step !== list[list.length - 1].step)) list.push({ step: patch.step ?? START.step, start: i, end: SCRIPT.length })
  return list
}, [])
const durationOf = (from: number, to: number) => SCRIPT.slice(from, to).reduce((ms, [, d]) => ms + d, 0)

const headline = (n: number) => `demo.step${n}` as MessageKey
const sceneLabel = (n: number) => `demo.scene${n}` as MessageKey

const ICON_BUTTON =
  'tap inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:text-accent dark:text-dark-ink-muted dark:hover:text-dark-accent'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** An element's box in the camera's own (unzoomed) layout — offsets, so the camera's transform doesn't count. */
function boxIn(el: HTMLElement, root: HTMLElement): Box {
  let x = 0
  let y = 0
  let n: HTMLElement | null = el
  while (n && n !== root) {
    x += n.offsetLeft
    y += n.offsetTop
    n = n.offsetParent as HTMLElement | null
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight }
}

const union = (boxes: Box[]): Box | null => {
  if (!boxes.length) return null
  const x = Math.min(...boxes.map((b) => b.x))
  const y = Math.min(...boxes.map((b) => b.y))
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y }
}

export default function HomeDemo() {
  const { t } = useI18n()
  const reduced = useRef(reducedMotion()).current
  const [frame, setFrame] = useState<Frame>(reduced ? LAST : START)
  const [index, setIndex] = useState(reduced ? SCRIPT.length - 1 : 0)
  const [playing, setPlaying] = useState(!reduced)
  // On screen and in a visible tab — the timeline waits otherwise (a pause the user didn't ask for: no button change).
  const [visible, setVisible] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    let inView = false
    const update = () => setVisible(inView && window.document.visibilityState === 'visible')
    const io = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      update()
    })
    io.observe(el)
    window.document.addEventListener('visibilitychange', update)
    return () => {
      io.disconnect()
      window.document.removeEventListener('visibilitychange', update)
    }
  }, [])

  // The timeline: show frame `index`, wait its time, go on (after the last, back to the start).
  useEffect(() => {
    if (!playing || !visible) return
    const timer = window.setTimeout(() => {
      const next = (index + 1) % SCRIPT.length
      setFrame((f) => step(next === 0 ? START : f, SCRIPT[next][0]))
      setIndex(next)
    }, SCRIPT[index][1])
    return () => window.clearTimeout(timer)
  }, [playing, visible, index])

  /** Play a scene from its start (its button; Replay restarts the current one). */
  const playScene = (n: number) => {
    const scene = SCENES.find((sc) => sc.step === n) ?? SCENES[0]
    setFrame(scene.start === 0 ? step(START, SCRIPT[0][0]) : frameAt(scene.start))
    setIndex(scene.start)
    setPlaying(true)
  }
  const scene = SCENES.find((sc) => index >= sc.start && index < sc.end) ?? SCENES[0]
  // How far the current scene is, at the end of the frame on screen: its button fills toward that point over the
  // frame's own time (linear), so it moves smoothly; paused, it holds where the frame began.
  const sceneTotal = durationOf(scene.start, scene.end)
  const doneAtStart = durationOf(scene.start, index) / sceneTotal
  const doneAtEnd = durationOf(scene.start, index + 1) / sceneTotal
  const moving = playing && visible

  // The camera and the touches: aimed from the layout (unzoomed), placed on screen with the camera's final transform.
  const stageRef = useRef<HTMLDivElement>(null)
  const cameraRef = useRef<HTMLDivElement>(null)
  const linesRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const refs = useRef<Partial<Record<Target, HTMLElement | null>>>({})
  const bind = (name: Target) => (el: HTMLElement | null) => {
    refs.current[name] = el
  }
  const [camera, setCamera] = useState({ x: 0, y: 0, s: 1 })
  const [touch, setTouch] = useState<{ x: number; y: number } | null>(null)

  useLayoutEffect(() => {
    const stage = stageRef.current
    const cam = cameraRef.current
    const lines = linesRef.current
    if (!stage || !cam || !lines) return
    const find = (on: Target): Box | null => {
      if (on === 'hit') {
        const rows = frame.hit.map((i) => lines.children[i] as HTMLElement | undefined).filter((r): r is HTMLElement => !!r)
        const b = union(rows.map((r) => boxIn(r, cam)))
        return b && { ...b, y: b.y - frame.scroll * LINE, x: b.x + 36, w: Math.min(b.w - 36, 280) }
      }
      if (on === 'caret') {
        const row = lines.lastElementChild as HTMLElement | null
        if (!row) return null
        const b = boxIn(row, cam)
        return { x: b.x + 48, y: b.y - frame.scroll * LINE, w: 8, h: b.h }
      }
      if (on === 'accept') {
        const el = cam.querySelector<HTMLElement>('[data-demo-bar] button')
        return el ? boxIn(el, cam) : null
      }
      if (on === 'bar') {
        const el = cam.querySelector<HTMLElement>('[data-demo-bar]')
        return el ? boxIn(el, cam) : null
      }
      const el = refs.current[on]
      if (!el) return null
      const b = boxIn(el, cam)
      // The callout lives in the lines, which may be scrolled (a transform: offsets don't see it).
      return on === 'callout' ? { ...b, y: b.y - frame.scroll * LINE } : b
    }

    const W = stage.clientWidth
    const H = stage.clientHeight
    let next = { x: 0, y: 0, s: 1 }
    const aim = frame.shot && find(frame.shot.on)
    if (frame.shot && aim) {
      // As close as asked, but never so close that the subject is cropped (a wide bar stays at 1, at the bottom, where
      // it lives). Below 1 only when the subject can't fit even at 1 (on a phone, the notice is taller than the stage).
      const fit = Math.min(frame.shot.zoom, W / (aim.w + 24), H / (aim.h + 24))
      // Asked to show the subject whole (zoom ≤ 1), and it runs past the stage's bottom or sides at 1 — the notice,
      // longer in PT-BR (Pablo, 2026-11-29: its buttons were cut at the bottom).
      const pullBack = frame.shot.zoom <= 1 ? aim.y + aim.h + 12 > H || aim.w + 24 > W : fit < 1 && (aim.w > W || aim.y + aim.h > H)
      // On the text, the file's header leaves the frame entirely — a sliver of it at the edge read as a glitch
      // (Pablo, 2026-11-29); elsewhere, no empty space past the stage's edges.
      const onText = frame.shot.on === 'caret' || frame.shot.on === 'hit'
      const clamp = (v: number, min: number, max = 0) => Math.min(max, Math.max(min, v))
      if (pullBack) {
        // Too big for the stage even at 1 (the notice — in PT-BR even on a laptop): pull back until the whole view down
        // to its bottom fits — the header and the button stay whole above it, nothing cut at the top — centered across.
        const s = Math.max(0.6, Math.min(W / (aim.w + 24), H / (aim.y + aim.h + 12)))
        next = { s, x: (W - s * W) / 2, y: 0 }
      } else {
        const s = Math.max(1, fit)
        const header = headerRef.current?.offsetHeight ?? 0
        // On the text, the header is kept out of the frame when the zoom leaves room for it to be.
        const top = onText && s * (H - header) >= H ? -s * header : 0
        next = {
          s,
          x: clamp(W / 2 - s * (aim.x + aim.w / 2), W - s * W),
          y: clamp(H / 2 - s * (aim.y + aim.h / 2), H - s * H, top),
        }
      }
    }
    setCamera((c) => (c.x === next.x && c.y === next.y && c.s === next.s ? c : next))

    if (!frame.tap) return setTouch(null)
    const target = find(frame.tap)
    if (!target) return setTouch(null)
    // Controls are tapped in their middle (a wide one, a little in from its start); a line, at the caret.
    const px = target.x + Math.min(target.w / 2, 56)
    const py = target.y + target.h / 2
    setTouch({ x: next.x + next.s * px, y: next.y + next.s * py })
    // The control under the finger presses while the finger is down.
    const el =
      frame.tap === 'accept' ? cam.querySelector<HTMLElement>('[data-demo-bar] button') : frame.tap === 'caret' || frame.tap === 'hit' ? null : refs.current[frame.tap]
    if (!el) return
    const down = window.setTimeout(() => el.classList.add('demo-pressed'), 110)
    const up = window.setTimeout(() => el.classList.remove('demo-pressed'), 330)
    return () => {
      window.clearTimeout(down)
      window.clearTimeout(up)
      el.classList.remove('demo-pressed')
    }
  }, [frame])

  const loading = frame.pct != null
  const shortLabel = loading ? `${frame.pct}%` : t(`assist.short.${frame.mode}`)
  const lastLine = frame.lines.length - 1
  // The spotlight: with the camera on the Assist button, the document steps out of the picture (cut at the frame's
  // edge, a lone "|" read as a glitch); with the menu open, it dims behind it, as a sheet's backdrop does.
  const quiet = frame.shot?.on === 'assist' ? 'opacity-0' : frame.menu !== 'closed' ? 'opacity-30' : 'opacity-100'

  return (
    <div ref={rootRef} className="w-full">
      <p className="sr-only">{t('demo.label')}</p>
      {/* The scene's headline: a few words on what's happening, cross-fading from scene to scene. */}
      <div aria-hidden className="relative mb-2.5 h-6 text-center">
        <p key={frame.step} className="demo-headline absolute inset-x-0 text-[15px] font-semibold tracking-tight text-ink dark:text-dark-ink">
          {t(headline(frame.step))}
        </p>
      </div>
      {/* A film, not a control: nothing in it can be focused or clicked, and screen readers get the line above. */}
      <div
        ref={stageRef}
        inert
        aria-hidden
        className={`relative h-[19rem] w-full select-none overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-[0_10px_40px_-16px_rgb(0_0_0/0.25)] transition-opacity duration-500 dark:border-dark-line dark:bg-dark-surface dark:shadow-[0_10px_40px_-16px_rgb(0_0_0/0.7)] ${frame.fade ? 'opacity-0' : 'opacity-100'}`}
      >
        <div
          ref={cameraRef}
          className="demo-camera absolute inset-0 origin-top-left"
          style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.s})` }}
        >
          <div ref={headerRef} className="relative z-[1] flex items-center gap-2 border-b border-line bg-surface px-3 py-2 dark:border-dark-line dark:bg-dark-surface">
            <span className="truncate font-mono text-xs text-ink-muted dark:text-dark-ink-muted">pricing.md</span>
            <span className="flex-1" />
            <span ref={bind('assist')} className={assistButtonClass({ warn: false, active: true, open: frame.menu !== 'closed', compact: false })}>
              <AssistButtonFace warn={false} loading={loading} pct={frame.pct} shortLabel={shortLabel} compact={false} open={frame.menu !== 'closed'} />
            </span>
          </div>

          <Presence show={frame.menu !== 'closed'} enter="anim-menu-in" exit="anim-menu-out" duration={140} className="absolute right-3 top-11 z-10 w-[26rem] max-w-[calc(100%-1.5rem)] origin-top-right">
            <div ref={bind('menu')} className="whitespace-normal rounded-lg border border-line bg-surface p-1.5 shadow-lg dark:border-dark-line dark:bg-dark-surface-soft">
              <p className="px-2.5 pb-1.5 pt-1 text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-dark-ink-muted">Smart Assist</p>
              {frame.menu === 'notice' ? (
                <AssistNotice confirmRef={(el) => void (refs.current.confirm = el)} />
              ) : (
                <div className="flex flex-col">
                  {ASSIST_OPTIONS.map((o, i) => (
                    <AssistOption key={o.id} option={o} selected={o.id === frame.mode} focused={frame.focus === i} buttonRef={o.id === 'model' ? bind('model') : undefined} />
                  ))}
                </div>
              )}
            </div>
          </Presence>

          <div
            ref={linesRef}
            className={`relative py-3 font-mono text-[13px] leading-6 transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${quiet}`}
            style={{ transform: `translateY(${-frame.scroll * LINE}px)` }}
          >
            {frame.lines.map((line, i) => {
              const hit = frame.hit.indexOf(i)
              return (
                <div
                  key={`${i}|${line}`}
                  className={`flex transition-colors duration-700 ${hit >= 0 ? 'demo-line-in bg-accent/10 dark:bg-dark-accent/15' : ''}`}
                  style={hit >= 0 ? { animationDelay: `${hit * 70}ms` } : undefined}
                >
                  <span className="w-9 shrink-0 pr-3 text-right text-[11px] tabular-nums text-ink-muted/70 dark:text-dark-ink-muted/70">{i + 1}</span>
                  <span className="min-w-0 truncate whitespace-pre text-ink dark:text-dark-ink">
                    {line || ' '}
                    {i === lastLine && frame.callout && (
                      // The edit menu, over the caret: a dark pill with its arrow, as the system draws it.
                      <span ref={bind('callout')} className="demo-callout absolute -mt-[18px] ml-[-1.75rem] inline-flex flex-col items-center font-sans">
                        <span className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-white shadow-lg dark:bg-dark-surface-soft dark:text-dark-ink dark:ring-1 dark:ring-white/15">{t('demo.paste')}</span>
                        <span className="-mt-1 h-2 w-2 rotate-45 bg-ink dark:bg-dark-surface-soft" />
                      </span>
                    )}
                  </span>
                </div>
              )
            })}
          </div>

          <div className="absolute inset-x-2 bottom-2">
            <Presence show={!!frame.suggestion} enter="anim-slide-up" exit="anim-fade-out">
              {frame.suggestion && (
                <div data-demo-bar>
                  <SuggestionBar suggestion={frame.suggestion} onAccept={() => {}} onDismiss={() => {}} />
                </div>
              )}
            </Presence>
          </div>
        </div>

        {/* A touch, on screen (not zoomed): it appears where the finger lands, presses, ripples and is gone. */}
        {touch && (
          <span key={index} aria-hidden className="pointer-events-none absolute left-0 top-0 z-30" style={{ transform: `translate(${touch.x}px, ${touch.y}px)` }}>
            <span className="demo-tap block" />
            <span className="demo-tap-ripple block" />
          </span>
        )}
      </div>

      {/* The scenes: pick one to watch it (again); the current one fills as it plays. Then Pause, and Replay (the
          current scene, from its start). */}
      <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
        <div role="group" aria-label={t('demo.scenes')} className="flex flex-wrap justify-center gap-1.5">
          {SCENES.map((sc) => {
            const current = sc.step === scene.step
            return (
              <button
                key={sc.step}
                type="button"
                aria-pressed={current}
                onClick={() => playScene(sc.step)}
                className={`tap relative overflow-hidden rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  current
                    ? // accent-strong: on the 10 % fill the accent is 4.50 : 1 (blue) and 3.96 : 1 (sunset) — WebKit's axe
                      // scan caught it, CI 2026-11-29.
                      'border-accent/40 text-accent-strong dark:border-dark-accent/40 dark:text-dark-accent'
                    : 'border-line text-ink-muted hover:border-accent/40 hover:text-accent dark:border-dark-line dark:text-dark-ink-muted dark:hover:text-dark-accent'
                }`}
              >
                {current && (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 bg-accent/10 dark:bg-dark-accent/15"
                    style={{
                      width: `${(moving ? doneAtEnd : doneAtStart) * 100}%`,
                      transition: moving ? `width ${SCRIPT[index][1]}ms linear` : 'none',
                    }}
                  />
                )}
                <span className="relative">{t(sceneLabel(sc.step))}</span>
              </button>
            )
          })}
        </div>
        <span className="flex">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? t('demo.pause') : t('demo.play')}
            title={playing ? t('demo.pause') : t('demo.play')}
            className={ICON_BUTTON}
          >
            {playing ? <Pause aria-hidden className="h-4 w-4" /> : <Play aria-hidden className="h-4 w-4" />}
          </button>
          <button type="button" onClick={() => playScene(scene.step)} aria-label={t('demo.replay')} title={t('demo.replay')} className={ICON_BUTTON}>
            <RotateCcw aria-hidden className="h-4 w-4" />
          </button>
        </span>
      </div>
    </div>
  )
}
