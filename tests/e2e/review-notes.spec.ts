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

// Notes on a selection or a line (Implementation Context §54).
const TEXT_DOC = ['# Guide', '', 'Intro with **bold** words.', '', '## Exam facts', '', 'The fee is USD 100 per attempt.', '', '## Domains', '', 'Four domains, weighted by exam share.', ''].join('\n')

async function select(page: Page, text: string) {
  await page.locator('textarea').evaluate((ta: HTMLTextAreaElement, t) => {
    const at = ta.value.indexOf(t)
    ta.focus()
    ta.setSelectionRange(at, at + t.length)
  }, text)
}

test('a note on a selection in the editor: ⌘/Ctrl + Alt + M, the quote and its line, the gutter’s dot, Copy for AI', async ({ page }) => {
  await page.goto('/')
  await newDocument(page, TEXT_DOC)
  const nav = await openOutline(page)
  await select(page, 'USD 100')
  await page.keyboard.press('ControlOrMeta+Alt+m')
  const field = nav.getByRole('textbox', { name: 'Add a note on “USD 100”' })
  await expect(field).toBeFocused()
  await expect(nav.getByText('Line 7 “USD 100”')).toBeVisible()
  await field.fill('Confirm it on the official page.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(nav.getByText('Confirm it on the official page.')).toBeVisible()
  await expect(page.locator('.line-mirror > div[data-n="7"][data-note]')).toHaveCount(1)

  await page.getByRole('button', { name: 'Copy for AI' }).click()
  await expect.poll(() => copied(page)).toContain('1. § Guide › Exam facts (lines 5–7)\n   - Line 7, “USD 100”: Confirm it on the official page.')

  // Its quote selects it in the editor.
  await page.locator('textarea').evaluate((ta: HTMLTextAreaElement) => ta.setSelectionRange(0, 0))
  await nav.getByRole('button', { name: 'Line 7 “USD 100” — Show it in the document' }).click()
  await expect.poll(() => page.locator('textarea').evaluate((ta: HTMLTextAreaElement) => ta.value.slice(ta.selectionStart, ta.selectionEnd))).toBe('USD 100')

  // The text moves to another section: the note goes with it. Then it changes: "Text changed", still on its section.
  await page.locator('textarea').fill(TEXT_DOC.replace('The fee is USD 100 per attempt.', 'The fee is listed below.').replace('exam share.', 'exam share; USD 100 each.'))
  await page.getByRole('button', { name: 'Copy for AI' }).click()
  await expect.poll(() => copied(page)).toContain('§ Guide › Domains (lines 9–11)\n   - Line 11, “USD 100”')
  await page.locator('textarea').fill(TEXT_DOC.replace('The fee is USD 100 per attempt.', 'The fee is listed below.'))
  await expect(nav.getByText('Text changed')).toBeVisible()
  await expect(page.locator('.line-mirror > div[data-note]')).toHaveCount(0)
})

test('a note on a line: the gutter’s “+”, and the palette at the caret', async ({ page }) => {
  await page.goto('/')
  await newDocument(page, TEXT_DOC)
  const nav = await openOutline(page)
  // The gutter's "+" follows the pointer, by the line it's next to (the panel's slide-in waited out by hover()).
  const row = await page.locator('.line-mirror > div[data-n="11"]').boundingBox()
  const gutter = page.locator('.editor-lines > div').first()
  await gutter.hover({ position: { x: 20, y: row!.y - (await gutter.boundingBox())!.y + 10 } })
  await page.getByRole('button', { name: 'Add a note on line 11' }).click()
  const field = nav.getByRole('textbox', { name: 'Add a note on line 11' })
  await expect(field).toBeFocused()
  await expect(nav.getByText('Line 11 “Four domains, weighted by exam share.”')).toBeVisible()
  await field.fill('Give the weights.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.locator('.line-mirror > div[data-n="11"][data-note]')).toHaveCount(1)

  await page.locator('textarea').evaluate((ta: HTMLTextAreaElement) => {
    const at = ta.value.indexOf('Intro')
    ta.focus()
    ta.setSelectionRange(at + 2, at + 2)
  })
  await palette(page, 'add a note on this line')
  await expect(nav.getByRole('textbox', { name: 'Add a note on line 3' })).toBeFocused()
  await expect(nav.getByText('Line 3 “Intro with bold words.”')).toBeVisible()
})

test('a note on text selected in the preview: “+ Note” by the selection, then the text underlined', async ({ page }) => {
  await openStoredInPreview(page, TEXT_DOC)
  await page.locator('.markdown-body p', { hasText: 'The fee' }).evaluate((p) => {
    const node = p.firstChild as Text
    const at = node.data.indexOf('USD 100')
    const range = document.createRange()
    range.setStart(node, at)
    range.setEnd(node, at + 'USD 100'.length)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(range)
  })
  await page.getByRole('button', { name: 'Add a review note on the selected text' }).click()
  const nav = page.getByRole('navigation', { name: 'Outline' })
  const field = nav.getByRole('textbox', { name: 'Add a note on “USD 100”' })
  await expect(field).toBeFocused()
  await field.fill('Per attempt? Say so once.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.locator('.markdown-body h2', { hasText: 'Exam facts' }).getByRole('button', { name: '1 review note on this section' })).toBeVisible()
  const highlighted = (name: string) => page.evaluate((n) => (CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get(n)?.values().next().value?.toString() ?? '', name)
  await expect.poll(() => highlighted('note-text')).toBe('USD 100')
  await nav.getByRole('button', { name: 'Line 7 “USD 100” — Show it in the document' }).click()
  await expect.poll(() => highlighted('note-active')).toBe('USD 100')
})

// Bringing the AI's reply back (Implementation Context §55).
const REPLY_DOC = ['# Guide', '', 'Intro.', '', '## Exam facts', '', 'The fee is USD 100 per attempt.', '', '## Domains', '', 'Four domains.', '', '## Exam day', '', 'Bring an ID.', ''].join('\n')

async function reviewReply(page: Page, reply: string) {
  await page.evaluate((r) => {
    navigator.clipboard.readText = () => Promise.resolve(r)
  }, reply)
  await page.getByRole('button', { name: 'Review reply' }).click()
  return page.getByRole('dialog', { name: 'The AI’s reply' })
}

test('the AI’s reply: changes grouped by note, not addressed, nobody asked for; apply as one edit, notes done', async ({ page }) => {
  await page.goto('/')
  await newDocument(page, REPLY_DOC)
  const nav = await openOutline(page)
  await select(page, 'USD 100')
  await page.keyboard.press('ControlOrMeta+Alt+m')
  await page.keyboard.type('Per attempt? Say the retake price too.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await addNote(page, 'Domains', 'Give the weights.')
  await addNote(page, 'Exam day', 'Mention the time.')

  const reply = [
    'Here’s the revised document:',
    '',
    '```markdown',
    REPLY_DOC.replace('Intro.', 'An introduction.')
      .replace('USD 100 per attempt.', 'USD 100 per attempt; a retake costs the same.')
      .replace('Four domains.', 'Four domains, weighted 20 / 30 / 30 / 20 %.')
      .trimEnd(),
    '```',
    '',
    'Let me know if you want anything else changed.',
  ].join('\n')
  const dialog = await reviewReply(page, reply)
  await expect(dialog.getByRole('radio', { name: 'The full document' })).toBeChecked()
  await expect(dialog.getByText('3 changes · 0 accepted')).toBeVisible()
  await expect(dialog.getByRole('group', { name: 'Change at line 7' })).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'Not addressed' })).toBeVisible()
  await expect(dialog.getByText('Mention the time.')).toBeVisible()
  const unasked = dialog.getByRole('region', { name: 'Changes nobody asked for' })
  await expect(unasked.getByRole('group', { name: 'Change at line 3' })).toBeVisible()

  // Keyboard: the first change has focus; A accepts it and moves on, R rejects the next.
  await expect(dialog.getByRole('group', { name: 'Change at line 7' })).toBeFocused()
  await page.keyboard.press('a')
  await expect(dialog.getByRole('group', { name: 'Change at line 11' })).toBeFocused()
  await page.keyboard.press('r')
  await dialog.getByRole('button', { name: 'Accept all on notes' }).click()
  await expect(dialog.getByText('3 changes · 2 accepted')).toBeVisible()
  await dialog.getByRole('button', { name: 'Apply 2 changes' }).click()
  await expect(dialog).toBeHidden()

  const editor = page.locator('textarea')
  await expect(editor).toHaveValue(/a retake costs the same\./)
  await expect(editor).toHaveValue(/weighted 20 \/ 30 \/ 30 \/ 20 %/)
  await expect(editor).toHaveValue(/^# Guide\n\nIntro\./)
  await expect(page.getByText('Applied 2 changes from the AI')).toBeVisible()
  await expect(nav.getByRole('button', { name: 'Done', pressed: true })).toHaveCount(2)
  // Copy for AI now asks only for what's left.
  await page.getByRole('button', { name: 'Copy for AI' }).click()
  await expect.poll(() => copied(page)).toContain('Mention the time.')
  expect(await copied(page)).not.toContain('Give the weights.')
  // One edit, one undo.
  await editor.focus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(editor).toHaveValue(REPLY_DOC)
})

test('the AI’s reply pasted in a field: only the changed sections, spliced by heading', async ({ page }) => {
  await page.goto('/')
  await newDocument(page, REPLY_DOC)
  await openOutline(page)
  await addNote(page, 'Domains', 'Give the weights.')
  // The clipboard still holds our own prompt: the field opens instead.
  await page.getByRole('button', { name: 'Copy for AI' }).click()
  const dialog = await reviewReply(page, await copied(page))
  const field = dialog.getByRole('textbox', { name: 'The AI’s reply' })
  await expect(field).toBeFocused()
  await field.fill('Sure! Here is the changed section:\n\n## Domains\n\nFour domains, weighted.\n')
  await dialog.getByRole('button', { name: 'Compare' }).click()
  await expect(dialog.getByRole('radio', { name: 'Only changed sections' })).toBeChecked()
  await expect(dialog.getByText('1 change · 0 accepted')).toBeVisible()
  await dialog.getByRole('group', { name: 'Change at line 11' }).getByRole('button', { name: 'Accept' }).click()
  await dialog.getByRole('button', { name: 'Apply 1 change' }).click()
  await expect(page.locator('textarea')).toHaveValue(REPLY_DOC.replace('Four domains.', 'Four domains, weighted.'))
  // Esc closes the screen without changing anything.
  await expect(await reviewReply(page, '## Domains\n\nNo.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'The AI’s reply' })).toBeHidden()
  await expect(page.locator('textarea')).toHaveValue(REPLY_DOC.replace('Four domains.', 'Four domains, weighted.'))
})
