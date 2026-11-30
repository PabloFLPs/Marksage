import { expect, test, type Page } from '@playwright/test'
import { newDocument, openStoredInPreview, palette } from './helpers'

// Review notes (lib/reviewNotes, components/ReviewNotes): notes on the Outline's sections, kept with the document,
// handed to an AI with "Copy for AI".

const DOC = ['# Guide', '', 'Intro.', '', '## Exam facts', '', '| Cost | USD 100 |', '|---|---|', '', '## Domains', '', 'Text.', ''].join('\n')

async function openOutline(page: Page) {
  await page.getByRole('group', { name: 'Outline and document insights' }).getByRole('button', { name: 'Outline', exact: true }).click()
  return page.getByRole('navigation', { name: 'Outline' })
}

async function addNote(page: Page, section: string, text: string) {
  const nav = page.getByRole('navigation', { name: 'Outline' })
  await nav.getByRole('button', { name: `Add a note to “${section}”` }).click()
  const field = nav.getByRole('textbox', { name: `Add a note to “${section}”` })
  await expect(field).toBeFocused()
  await field.fill(text)
  await page.keyboard.press('ControlOrMeta+Enter')
}

// The clipboard permissions exist in Chromium only (WebKit and Firefox reject their names, CI 2026-11-29). So the copied
// text is read from what the app hands to navigator.clipboard.writeText, in every browser; Chromium also writes it to
// the real clipboard, and the Copy for AI test checks that the two match there.
test.use({ permissions: async ({ browserName }, provide) => provide(browserName === 'chromium' ? ['clipboard-read', 'clipboard-write'] : []) })
test.beforeEach(async ({ page, browserName }) => {
  await page.addInitScript((real) => {
    const write = navigator.clipboard.writeText.bind(navigator.clipboard)
    navigator.clipboard.writeText = (text: string) => {
      ;(window as unknown as { copied: string }).copied = text
      return real ? write(text) : Promise.resolve()
    }
  }, browserName === 'chromium')
})

const copied = (page: Page) => page.evaluate(() => (window as unknown as { copied?: string }).copied ?? '')

test('add, edit and delete notes on sections; they stay with the document after a reload', async ({ page }) => {
  await page.goto('/')
  await newDocument(page, DOC)
  const nav = await openOutline(page)
  // A tip says what notes are for, until there's one.
  await expect(page.getByText('Reviewing an AI’s document?')).toBeVisible()

  await addNote(page, 'Exam facts', 'Confirm the cost on the official page.')
  await addNote(page, 'Domains', 'Split into two tables.')
  await expect(page.getByText('2 review notes')).toBeVisible()
  await expect(page.getByText('Reviewing an AI’s document?')).toBeHidden()

  // Edit: click the note, change it, save. Esc cancels without closing anything.
  await nav.getByRole('button', { name: 'Split into two tables.' }).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Split it in two.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(nav.getByText('Split it in two.')).toBeVisible()

  await page.reload()
  const after = page.getByRole('navigation', { name: 'Outline' })
  await expect(after.getByText('Confirm the cost on the official page.')).toBeVisible()
  await expect(after.getByText('Split it in two.')).toBeVisible()
  // Never in the document itself.
  expect(await page.evaluate(() => localStorage.getItem('marksage:doc'))).not.toContain('Confirm the cost')

  await after.getByRole('button', { name: 'Delete note' }).first().click()
  await expect(page.getByText('1 review note', { exact: true })).toBeVisible()
})

test('Copy for AI: the instruction, the document, each section with its path, lines and notes', async ({ page, browserName }) => {
  await page.goto('/')
  await newDocument(page, DOC)
  await openOutline(page)
  await addNote(page, 'Exam facts', 'Confirm the cost.')
  await page.getByRole('button', { name: 'Copy for AI' }).click()
  await expect(page.getByText('Copied — paste it into your AI chat.')).toBeVisible()
  const prompt = await copied(page)
  expect(prompt).toContain('Revise this Markdown document using my review notes below.')
  expect(prompt).toContain('1. § Guide › Exam facts (lines 5–8)\n   - Confirm the cost.')
  expect(prompt).not.toContain('```markdown')
  if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(prompt)

  // Options: the section's text, and only the changed sections.
  await page.getByRole('button', { name: 'Copy options' }).click()
  await page.getByLabel('Include each section’s text').check()
  await page.getByLabel('Ask for only the changed sections').check()
  await page.getByRole('button', { name: 'Copy for AI' }).click()
  await expect.poll(() => copied(page)).not.toBe(prompt)
  const withText = await copied(page)
  expect(withText).toContain('   ```markdown\n   ## Exam facts')
  expect(withText).toContain('Reply with only the sections you changed')
})

test('a renamed heading: the note is listed apart, and can be attached to another section', async ({ page }) => {
  await page.goto('/')
  await newDocument(page, DOC)
  const nav = await openOutline(page)
  await addNote(page, 'Domains', 'Split it.')
  const editor = page.locator('textarea')
  await editor.fill(DOC.replace('## Domains', '## Weights'))
  await expect(nav.getByRole('heading', { name: 'Notes on removed sections' })).toBeVisible()
  await nav.getByLabel('Attach to…').selectOption({ label: 'Weights' })
  await expect(nav.getByRole('heading', { name: 'Notes on removed sections' })).toBeHidden()
  await expect(nav.getByText('Split it.')).toBeVisible()
})

test('the palette: add a note at the caret’s section, then copy them', async ({ page }) => {
  await page.goto('/')
  await newDocument(page, DOC)
  const editor = page.locator('textarea')
  await editor.evaluate((ta: HTMLTextAreaElement) => {
    const at = ta.value.indexOf('Text.')
    ta.focus()
    ta.setSelectionRange(at, at)
  })
  await palette(page, 'add a review note')
  const field = page.getByRole('textbox', { name: 'Add a note to “Domains”' })
  await expect(field).toBeFocused()
  await field.fill('Shorter.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await palette(page, 'copy review notes')
  await expect.poll(() => copied(page)).toContain('§ Guide › Domains')
})

test('notes go with their document: removed from Recent, its notes are gone', async ({ page }) => {
  await page.goto('/')
  await newDocument(page, DOC)
  await openOutline(page)
  await addNote(page, 'Domains', 'Split it.')
  const keys = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('marksage:notes:')))
  await expect.poll(keys).toHaveLength(1)
  await page.locator('header button', { hasText: /^New$/ }).click()
  await page.keyboard.press('ControlOrMeta+Shift+h')
  await page.getByRole('button', { name: /Remove/ }).first().click()
  await expect.poll(keys).toHaveLength(0)
})

test('+ Note on a preview heading: hover or keyboard, the field opens in the Outline, then the heading shows the count', async ({ page }) => {
  await openStoredInPreview(page, DOC)
  const heading = page.locator('.markdown-body h2', { hasText: 'Exam facts' })
  const add = heading.getByRole('button', { name: 'Add a review note to this section' })
  await expect(add).toHaveCSS('opacity', '0')
  await heading.hover()
  await expect(add).toHaveCSS('opacity', '1')
  await add.click()
  const nav = page.getByRole('navigation', { name: 'Outline' })
  const field = nav.getByRole('textbox', { name: 'Add a note to “Exam facts”' })
  await expect(field).toBeFocused()
  await field.fill('Confirm the cost.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(heading.getByRole('button', { name: '1 review note on this section' })).toBeVisible()
  // The heading's own text stays its own (anchors, tests): the button's label and count are CSS content.
  await expect(heading).toHaveText('Exam facts')

  // Keyboard: focus shows it; Enter opens the field for that section.
  const other = page.locator('.markdown-body h2', { hasText: 'Domains' }).getByRole('button', { name: 'Add a review note to this section' })
  await other.focus()
  await expect(other).toHaveCSS('opacity', '1')
  await page.keyboard.press('Enter')
  await expect(nav.getByRole('textbox', { name: 'Add a note to “Domains”' })).toBeFocused()
})

test('+ Note works on a long document rendered in pieces: the note lands on that heading’s section', async ({ page }) => {
  // Over 20,000 characters: the preview renders it in pieces, whose headings know only their line in the piece.
  const filler = Array.from({ length: 120 }, (_, i) => `Paragraph ${i + 1} — some words to make the document long enough to split.`).join('\n\n')
  const doc = ['# Long', '', filler, '', '## Early', '', filler, '', '## Late', '', filler, '', '## Last', '', 'End.', ''].join('\n')
  expect(doc.length).toBeGreaterThan(20_000)
  await openStoredInPreview(page, doc)
  const heading = page.locator('.markdown-body h2', { hasText: 'Late' })
  await heading.scrollIntoViewIfNeeded()
  await heading.hover()
  await heading.getByRole('button', { name: 'Add a review note to this section' }).click()
  await expect(page.getByRole('navigation', { name: 'Outline' }).getByRole('textbox', { name: 'Add a note to “Late”' })).toBeFocused()
})
