import { expect, type Page } from '@playwright/test'

/** The start screen's sample document, opened in the editor (Rules mode, a first visit). */
export async function openSample(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Try it on a sample document' }).click()
  await expect(page.locator('textarea')).toHaveValue(/# Pitwall/)
}

/** A new document with this text, through the header's New. */
export async function newDocument(page: Page, text: string) {
  const startWriting = page.getByRole('button', { name: 'Start writing' })
  if (await startWriting.isVisible()) await startWriting.click()
  else await page.locator('header button', { hasText: /^New$/ }).click()
  const editor = page.locator('textarea')
  await editor.fill(text)
  // fill() sends several input events for one insert (a real paste sends one); about one run in ten React put the
  // value back once more in between and the caret landed inside the text. The caret goes to the end, as after typing.
  await expect
    .poll(() => editor.evaluate((ta: HTMLTextAreaElement) => (ta.setSelectionRange(ta.value.length, ta.value.length), ta.selectionStart === ta.value.length)))
    .toBe(true)
}

/**
 * Opens `content` the way a returning visit does: stored in this browser, loaded straight into the Preview (desktop),
 * at the top, with no editor and nothing drawn yet. Diagram tests start here (2026-11-30, Implementation Context §50).
 * Through the editor they raced: `newDocument`'s caret check runs while Mermaid's first load keeps the page busy, and
 * under load it ran out of time; and `fill()` leaves the editor at its end, which it scrolls to a moment later, so
 * Edit → Preview sometimes opened the Preview scrolled to the end — or measured a paragraph in the editor's preview
 * just as that pane went away (no box).
 */
export async function openStoredInPreview(page: Page, content: string) {
  await page.goto('/')
  await page.evaluate((c) => localStorage.setItem('marksage:doc', JSON.stringify({ id: 'stored', filename: 'stored.md', content: c })), content)
  await page.reload()
  await expect(page.locator('.markdown-body')).toBeVisible()
  await expect(page.locator('textarea')).toHaveCount(0)
}

/** Runs a command palette entry, found by typing `query`. */
export async function palette(page: Page, query: string) {
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill(query)
  await page.keyboard.press('Enter')
}

/** What has focus: "editor" for the textarea, else the element's accessible name. */
export const focused = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null
    return a?.tagName === 'TEXTAREA' ? 'editor' : (a?.getAttribute('aria-label') ?? a?.tagName ?? '')
  })

/** Recent, as stored: each entry's first line. */
export const storedRecent = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem('marksage:history') ?? '[]') as { content: string }[]).map((e) => e.content.split('\n')[0]))

/** Horizontal overflow of the page, in px (0 = none). */
export const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

/**
 * Replaces print() — the page's, and the hidden print frame's (init scripts run in every frame) — with a stand-in that
 * runs the print hooks and records, on the page, what would have been printed and from where.
 */
export async function stubPrint(page: Page) {
  await page.addInitScript(() => {
    window.print = () => {
      const top = window.top ?? window
      if (window === top) window.dispatchEvent(new Event('beforeprint'))
      const root = document.getElementById('print-root')
      ;(top as unknown as { __printed: unknown }).__printed = {
        title: top.document.title,
        rendered: !!root?.querySelector('.markdown-body h1'),
        source: !!root?.querySelector('.print-source'),
        frame: window !== top,
      }
      window.dispatchEvent(new Event('afterprint'))
    }
  })
  return () => page.evaluate(() => (window as unknown as { __printed?: { title: string; rendered: boolean; source: boolean; frame: boolean } }).__printed)
}
