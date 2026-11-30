import { expect, test } from '@playwright/test'
import { openSample } from './helpers'

test('the start screen says what Marksage is and leads to the sample and the story', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'The Markdown editor that notices.' })).toBeVisible()
  await expect(page.locator('main img').first()).toBeVisible() // the logo
  await page.getByRole('button', { name: /The story/ }).click()
  await expect(page).toHaveURL(/#story$/)
  await expect(page).toHaveTitle('The story — Marksage')
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'The Markdown editor that notices.' })).toBeVisible()
})

test('the sample shows Smart Assist in Rules mode: suggestions, Tab accepts, nothing auto-applies', async ({ page }) => {
  await openSample(page)
  const bar = page.getByText(/Add language “bash” to code block/)
  await expect(bar).toBeVisible()
  const before = await page.locator('textarea').inputValue()
  expect(before).not.toContain('```bash')
  await page.locator('textarea').focus()
  await page.keyboard.press('Tab')
  await expect(page.locator('textarea')).toHaveValue(/```bash/)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(page.locator('textarea')).toHaveValue(before)
})

test('the Suggestions tab lists every fix in the sample', async ({ page }) => {
  await openSample(page)
  await page.getByRole('group', { name: 'Outline and document insights' }).getByRole('button', { name: /^Suggestions/ }).click()
  await expect(page.getByRole('tab', { name: /Suggestions/ })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tabpanel')).toContainText('Add language “json” to code block')
  await expect(page.getByRole('tabpanel')).toContainText('Fix this link?')
})

test('first load: only a stored document makes index.html ask for the document view', async ({ page }) => {
  // The main script blocked: whatever asks for the document view then is index.html's own script.
  const asked = async () => {
    const urls: string[] = []
    const onRequest = (r: { url: () => string }) => urls.push(r.url())
    page.on('request', onRequest)
    await page.reload({ waitUntil: 'load' })
    page.off('request', onRequest)
    return urls.some((u) => u.includes('DocumentView'))
  }
  // Blocked before the first load: a page where the app ran would prefetch the view, and WebKit reported that
  // page's request during the next load (CI 2026-11-04).
  await page.route(/\/assets\/index-[^/]+\.js$/, (route) => route.abort())
  await page.goto('/')
  expect(await asked()).toBe(false)
  await page.evaluate(() => localStorage.setItem('marksage:doc', JSON.stringify({ id: 'd1', filename: 'kept.md', content: '# Kept' })))
  expect(await asked()).toBe(true)

  // And with the app running, it opens on the stored document; with nothing stored, the start screen prefetches the
  // view after its first paint (for the next click).
  await page.unroute(/\/assets\/index-[^/]+\.js$/)
  await page.reload()
  await expect(page.locator('.markdown-body h1')).toHaveText('Kept')
  await page.evaluate(() => localStorage.clear())
  const later: string[] = []
  page.on('request', (r) => later.push(r.url()))
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'The Markdown editor that notices.' })).toBeVisible()
  await expect.poll(() => later.some((u) => u.includes('DocumentView'))).toBe(true)
})

test('the start screen lines up on two widths: boxes share their edges, filled buttons share theirs', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('marksage:history', JSON.stringify([{ id: 'a', filename: 'guide.md', content: '# Guide', savedContent: '# Guide', updatedAt: Date.now() }])),
  )
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await page.getByRole('button', { name: 'See Smart Assist in action' }).click()
    const main = page.getByRole('main')
    await expect(main.getByText('pricing.md')).toBeVisible()
    // Boxes: the pitch, the demo's stage, the drop box, Recent.
    const boxes = await Promise.all(
      [main.locator('section p').first(), main.locator('.demo-camera').locator('..'), main.locator('.border-dashed'), main.locator('section').last()].map((l) => l.boundingBox()),
    )
    // Filled buttons: the sample, Open / Paste / Start writing.
    const buttons = await Promise.all(
      ['Try it on a sample document', 'Open a .md file', 'Paste Markdown', 'Start writing'].map((name) => main.getByRole('button', { name }).boundingBox()),
    )
    for (const group of [boxes, buttons]) {
      for (const b of group) {
        expect(Math.abs(b!.x - group[0]!.x), `left edge at ${width} px`).toBeLessThan(1)
        expect(Math.abs(b!.width - group[0]!.width), `width at ${width} px`).toBeLessThan(1)
      }
    }
  }
})
