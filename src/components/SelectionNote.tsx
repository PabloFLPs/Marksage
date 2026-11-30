import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { MessageSquarePlus } from 'lucide-react'
import { Presence } from './motion'

/**
 * "+ Note" by text selected in the preview (Implementation Context §54): a small button under the selection's end,
 * once the pointer lets go (not while dragging). Pressing it keeps the selection (mousedown doesn't take focus) and
 * hands its range over; the note field then opens in the Outline. Text selected outside the rendered document — the
 * document bar, a code block's controls — gets none.
 */
export function SelectionNote({ rootRef, enabled, label, short, onNote }: { rootRef: RefObject<HTMLElement | null>; enabled: boolean; label: string; short: string; onNote: (range: Range) => void }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const last = useRef(at)
  if (at) last.current = at
  useEffect(() => {
    if (!enabled) {
      setAt(null)
      return
    }
    let frame = 0
    let pressed = false
    const update = () => {
      frame = 0
      const root = rootRef.current
      const sel = window.getSelection()
      const body = root?.querySelector('.markdown-body')
      if (pressed || !root || !body || !sel || sel.isCollapsed || !sel.rangeCount) return setAt(null)
      const range = sel.getRangeAt(0)
      if (!body.contains(range.startContainer) || !body.contains(range.endContainer) || !sel.toString().trim()) return setAt(null)
      const rects = range.getClientRects()
      const end = rects[rects.length - 1] ?? range.getBoundingClientRect()
      const box = root.getBoundingClientRect()
      // Off the pane (scrolled away): nothing to point at.
      if (end.bottom < box.top || end.top > box.bottom) return setAt(null)
      setAt({ x: Math.min(Math.max(end.right, box.left + 48), box.right - 48), y: Math.min(end.bottom + 6, window.innerHeight - 44) })
    }
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    const down = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.('[data-selection-note]')) return
      pressed = true
      setAt(null)
    }
    const up = () => {
      pressed = false
      schedule()
    }
    document.addEventListener('selectionchange', schedule)
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('pointerup', up, true)
    window.addEventListener('scroll', schedule, true)
    window.addEventListener('resize', schedule)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('selectionchange', schedule)
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('pointerup', up, true)
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
    }
  }, [enabled, rootRef])

  const pos = at ?? last.current
  if (!pos) return null
  return (
    <div className="pointer-events-none fixed z-30" style={{ left: pos.x, top: pos.y, transform: 'translateX(-50%)' }}>
      <Presence show={!!at} enter="anim-pop" exit="anim-pop-out" duration={160}>
        <button
          type="button"
          data-selection-note=""
          aria-label={label}
          title={label}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const sel = window.getSelection()
            if (sel?.rangeCount) onNote(sel.getRangeAt(0).cloneRange())
            setAt(null)
          }}
          className="press tap pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-medium text-ink shadow-md transition-colors hover:border-accent hover:text-accent dark:border-dark-line dark:bg-dark-surface-raised dark:text-dark-ink dark:hover:border-dark-accent dark:hover:text-dark-accent"
        >
          <MessageSquarePlus aria-hidden className="h-3.5 w-3.5" />
          {short}
        </button>
      </Presence>
    </div>
  )
}
