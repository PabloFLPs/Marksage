import { expect, test } from '@playwright/test'
import { newDocument } from './helpers'

// Classic scrollbars (Windows, or macOS with a mouse) at a page zoom: the scrollbar is a fraction of a CSS pixel wide,
// so the textarea's text box is too. The line-number mirror was laid out at `clientWidth`, which rounds — up to half
// a pixel off, enough for lines that just fit to wrap in one and not the other, and every number from there on sat
// rows away from its line (reported 2026-11-26 on a 617-line study guide). Playwright hides scrollbars by default.
test.use({ deviceScaleFactor: 1.25, launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })

/** Paragraphs of every length from a few words to several rows, a markdown table and a list. */
function wrappingDocument(): string {
  const words = ['scope', 'designing', 'AWS', 'pipelines', 'a', 'governance', 'to', 'CI/CD', 'models,', 'of']
  const lines: string[] = []
  for (let n = 1; n <= 160; n++) {
    lines.push(Array.from({ length: n }, (_, i) => words[(i * 7 + n) % words.length]).join(' '))
    if (n % 5 === 0) lines.push('', `| ${'cell '.repeat(n % 23)}| ${n}% | **${'bold '.repeat(n % 7)}** |`, '')
  }
  return lines.join('\n')
}

test('line numbers stay on their lines at any width, with a classic scrollbar at 125 % zoom', async ({ page, browserName }) => {
  // `--hide-scrollbars` is a Chromium switch; Playwright's WebKit and Firefox draw no classic scrollbar to test with.
  test.skip(browserName !== 'chromium', 'classic scrollbars: Chromium only')
  await page.setViewportSize({ width: 1152, height: 900 })
  await page.goto('/')
  await newDocument(page, wrappingDocument())
  const editor = page.locator('textarea')
  await expect.poll(() => editor.evaluate((ta: HTMLTextAreaElement) => ta.offsetWidth - ta.clientWidth)).toBeGreaterThan(0) // a classic scrollbar
  const misplaced: number[] = []
  for (let width = 1100; width <= 1400; width += 3) {
    await page.setViewportSize({ width, height: 900 })
    // The mirror wraps like the textarea when both are as tall (rows are 28 px; the textarea's extra bottom padding
    // under the suggestion bar left out).
    const same = await expect
      .poll(() =>
        page.evaluate(() => {
          const ta = document.querySelector('textarea')!
          const mirror = document.querySelector<HTMLElement>('.line-mirror')!
          const extra = parseFloat(getComputedStyle(ta).paddingBottom) - parseFloat(getComputedStyle(mirror).paddingBottom)
          return ta.scrollHeight - extra === mirror.scrollHeight
        }),
        { timeout: 2_000 },
      )
      .toBe(true)
      .then(() => true, () => false)
    if (!same) misplaced.push(width)
  }
  expect(misplaced).toEqual([])
})

test('a file with Windows line endings (CRLF) gets one number per line, each on its line', async ({ page }) => {
  await page.goto('/')
  const doc = ['# Guide', '', '| Item | Detail |', '|---|---|', '| Questions | 65 |', '', '### Domains', '', 'text'].join('\r\n')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open a .md file' }).click()])
  await chooser.setFiles({ name: 'guide.md', mimeType: 'text/markdown', buffer: Buffer.from(doc) })
  await page.locator('header').getByRole('button', { name: 'Edit', exact: true }).click()
  // Each `\r`-only line used to be drawn with no height: its number printed over the next one.
  await expect
    .poll(() => page.locator('.line-mirror > div').evaluateAll((rows) => rows.map((r) => (r as HTMLElement).offsetHeight)))
    .toEqual(Array(9).fill(28))
})
