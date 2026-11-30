import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { openSample } from './helpers'

/** WCAG 2.1 A + AA rules; the report lists what fails, with the elements. */
async function scan(page: Page, what: string) {
  // Entrance animations fade text in: measured mid-fade its contrast is lower than it ends up.
  // (Only time-based ones that end: not the blinking/looping ones, nor the scroll-driven line-number gutter.)
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running' || !(a.timeline instanceof DocumentTimeline) || a.effect?.getTiming().iterations === Infinity),
  )
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const report = violations.map((v) => `${v.impact} ${v.id}: ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
  expect(report, `${what}: accessibility violations`).toEqual([])
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`${theme} theme`, () => {
    test.beforeEach(async ({ context }) => {
      if (theme === 'dark') await context.addInitScript(() => localStorage.setItem('marksage:theme', 'dark'))
    })

    test('start screen', async ({ page }) => {
      await page.goto('/')
      // The demo plays on: a new headline could start fading in while axe measures (Firefox CI, 2026-11-30 —
      // .demo-headline mid-fade). Paused, the scan sees a still frame.
      await page.getByRole('button', { name: 'Pause', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
      await scan(page, 'start screen')
    })

    test('the sample in the editor, with the Outline open', async ({ page }) => {
      await openSample(page)
      await page.getByRole('group', { name: 'Outline and document insights' }).getByRole('button', { name: 'Outline', exact: true }).click()
      await scan(page, 'editor + Outline')
    })

    test('review notes on text: a note with its quote, the field for another, and the preview’s “+ Note”', async ({ page }) => {
      await openSample(page)
      await page.getByRole('group', { name: 'Outline and document insights' }).getByRole('button', { name: 'Outline', exact: true }).click()
      await page.locator('textarea').evaluate((ta: HTMLTextAreaElement) => {
        const at = ta.value.indexOf('\n\n') + 2
        ta.focus()
        ta.setSelectionRange(at, at + 12)
      })
      await page.keyboard.press('ControlOrMeta+Alt+m')
      await page.keyboard.type('Shorter.')
      await page.keyboard.press('ControlOrMeta+Enter')
      await page.keyboard.press('ControlOrMeta+Alt+m')
      await page.locator('.markdown-body p').first().evaluate((p) => {
        const range = document.createRange()
        range.selectNodeContents(p)
        getSelection()!.removeAllRanges()
        getSelection()!.addRange(range)
      })
      await expect(page.getByRole('button', { name: 'Add a review note on the selected text' })).toBeVisible()
      await scan(page, 'review notes on text')
    })

    test('the AI’s reply, change by change', async ({ page }) => {
      await openSample(page)
      await page.getByRole('group', { name: 'Outline and document insights' }).getByRole('button', { name: 'Outline', exact: true }).click()
      const doc = await page.locator('textarea').inputValue()
      await page.locator('textarea').evaluate((ta: HTMLTextAreaElement) => {
        const at = ta.value.indexOf('\n\n') + 2
        ta.focus()
        ta.setSelectionRange(at, at + 12)
      })
      await page.keyboard.press('ControlOrMeta+Alt+m')
      await page.keyboard.type('Shorter.')
      await page.keyboard.press('ControlOrMeta+Enter')
      // A reply that changes the noted line and one other: a change on a note, and one nobody asked for.
      const lines = doc.split('\n')
      const first = lines.findIndex((l, i) => i > 0 && l.trim() && !l.startsWith('#'))
      lines[first] = 'Shorter.'
      lines[lines.length - 2] += ' And more.'
      await page.evaluate((r) => (navigator.clipboard.readText = () => Promise.resolve(r)), lines.join('\n'))
      await page.getByRole('button', { name: 'Review reply' }).click()
      const dialog = page.getByRole('dialog', { name: 'The AI’s reply' })
      await dialog.getByRole('button', { name: 'Accept' }).first().click()
      await expect(dialog.getByRole('heading', { name: 'Changes nobody asked for' })).toBeVisible()
      await scan(page, 'the AI’s reply')
    })

    // #privacy: About scrolled to Privacy & storage. The #about scan missed its in-text links (launch QA D20).
    for (const hash of ['#about', '#privacy', '#smart-assist', '#models', '#story']) {
      test(`page ${hash}`, async ({ page }) => {
        await page.goto('/' + hash)
        await page.waitForLoadState('networkidle')
        await scan(page, hash)
      })
    }

    test('command palette', async ({ page }) => {
      await page.goto('/')
      // The app's keyboard listener is attached once it has rendered (WebKit pressed too early, CI 2026-11-04).
      await expect(page.getByRole('button', { name: 'Start writing' })).toBeVisible()
      await page.keyboard.press('ControlOrMeta+k')
      await expect(page.getByRole('combobox')).toBeFocused()
      await scan(page, 'palette')
    })
  })
}

// The other accent palettes (each app icon re-themes the accent, index.css): the screens with the most accent text.
for (const icon of ['mono', 'outline', 'sunset'] as const)
  for (const theme of ['light', 'dark'] as const)
    test.describe(`${icon} palette, ${theme}`, () => {
      test.beforeEach(async ({ context }) => {
        await context.addInitScript(
          ([i, t]) => {
            localStorage.setItem('marksage:app-icon', i)
            if (t === 'dark') localStorage.setItem('marksage:theme', 'dark')
          },
          [icon, theme],
        )
      })

      test('the sample with the Outline open', async ({ page }) => {
        await openSample(page)
        await page.getByRole('group', { name: 'Outline and document insights' }).getByRole('button', { name: 'Outline', exact: true }).click()
        await scan(page, `${icon} ${theme}: editor + Outline`)
      })

      test('About', async ({ page }) => {
        await page.goto('/#about')
        await page.waitForLoadState('networkidle')
        await scan(page, `${icon} ${theme}: About`)
      })
    })
