import { expect, test } from '@playwright/test'

// The start screen's Smart Assist demo (components/HomeDemo.tsx): the app's own suggestion bar, Assist button, menu
// and download notice, played as a recording.

test('the demo plays its three scenes — the download notice included — and Pause stops it', async ({ page }) => {
  await page.goto('/')
  const caption = page.getByText('Paste a CSV. Get a table.')
  await expect(caption).toBeVisible()
  // The real suggestion bar, then the real notice: Rules + AI asks before downloading, in the demo too.
  // The bar rises ~4.6 s into the film (SCRIPT), after the lazy chunk loads — past the 5 s default on a slow runner.
  await expect(page.locator('[inert]').getByText('Convert CSV to Markdown table')).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('[inert]').getByText('Download Marksage’s models?')).toBeVisible({ timeout: 22_000 })
  await expect(page.getByText('Turn on Rules + AI. It asks first.')).toBeVisible()
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  const stopped = await page.locator('[inert]').innerText()
  await page.waitForTimeout(3_000)
  expect(await page.locator('[inert]').innerText()).toBe(stopped)
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
})

test('the demo is a recording: nothing in it takes focus, and it touches no settings', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('[inert]').getByText('Download Marksage’s models?')).toBeVisible({ timeout: 22_000 })
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /assist|notice/i.test(k)))).toEqual([])
  // Tab from the top never lands inside the stage.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('[inert]'))).toBe(false)
  }
})

test('with reduced motion it waits on its last frame, and Play is there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.getByText('Code without a language? It knows.')).toBeVisible()
  await expect(page.locator('[inert]').getByText('```ts')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
})

test('first visit: one column — the demo, then the ways to open a file below it, starting in view at 1440 × 900', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const stage = page.locator('[inert]')
  const drop = page.getByText('Drop a Markdown file here')
  await expect(stage).toBeInViewport()
  await expect(drop).toBeInViewport()
  // Stacked, always in this order (no side-by-side columns); the buttons one above the other.
  const [s, d] = await Promise.all([stage.boundingBox(), drop.boundingBox()])
  expect(d!.y).toBeGreaterThan(s!.y + s!.height)
  const [open, paste] = await Promise.all([page.getByRole('button', { name: 'Open a .md file' }).boundingBox(), page.getByRole('button', { name: 'Paste Markdown' }).boundingBox()])
  expect(paste!.y).toBeGreaterThan(open!.y + open!.height - 1)
})

test('returning (something in Recent): Open and Recent first, the demo one click away', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('marksage:history', JSON.stringify([{ id: 'a', filename: 'guide.md', content: '# Guide', savedContent: '# Guide', updatedAt: Date.now() }])),
  )
  // 1440 × 900, as the first visit: with the sample, the story and the toggle one above the other, Recent's first
  // entry sits ~100 px under the fold at 1280 × 800.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Open a .md file' })).toBeInViewport()
  await expect(page.getByRole('button', { name: /guide\.md/ }).first()).toBeInViewport()
  await expect(page.locator('[inert]')).toHaveCount(0)
  const watch = page.getByRole('button', { name: 'See Smart Assist in action' })
  await expect(watch).toHaveAttribute('aria-expanded', 'false')
  // The sample, the story and the demo's toggle: one above the other.
  const [sample, story, toggle] = await Promise.all(
    [page.getByRole('button', { name: 'Try it on a sample document' }), page.getByRole('button', { name: /The story/ }), watch].map((b) => b.boundingBox()),
  )
  expect(story!.y).toBeGreaterThan(sample!.y + sample!.height - 1)
  expect(toggle!.y).toBeGreaterThan(story!.y + story!.height - 1)
  await watch.click()
  await expect(page.locator('[inert]').getByText('pricing.md')).toBeVisible()
  await page.getByRole('button', { name: 'Hide the demo' }).click()
  await expect(page.locator('[inert]')).toHaveCount(0)
})

test('a scene can be picked (and replayed): its button starts it, Replay restarts the current one', async ({ page }) => {
  await page.goto('/')
  const scenes = page.getByRole('group', { name: 'Demo scenes' })
  await expect(scenes.getByRole('button', { name: 'CSV → table' })).toHaveAttribute('aria-pressed', 'true')
  await scenes.getByRole('button', { name: 'Code language' }).click()
  await expect(scenes.getByRole('button', { name: 'Code language' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Code without a language? It knows.')).toBeVisible()
  // The scene starts where it starts: Rules + AI is on (scene 2 turned it on), the table is there.
  await expect(page.locator('[inert]').getByText('Assist: Rules + AI')).toBeVisible()
  await expect(page.locator('[inert]').getByText('| Team | 29 | 5 |')).toBeVisible()
  await scenes.getByRole('button', { name: 'Rules + AI' }).click()
  await expect(page.getByText('Turn on Rules + AI. It asks first.')).toBeVisible()
  await expect(page.locator('[inert]').getByText('Assist: Rules', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Replay this scene' }).click()
  await expect(scenes.getByRole('button', { name: 'Rules + AI' })).toHaveAttribute('aria-pressed', 'true')
})
