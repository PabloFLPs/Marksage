import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { buildOutline } from '../../src/assist/outline'
import { MarkdownPreview } from '../../src/components/MarkdownPreview'
import { notesText } from '../../src/lib/notesText'
import { findTarget, lineTarget, plainText, targetAt, targetFromQuote, type NoteTarget } from '../../src/lib/noteTargets'
import { rangeOf, selectionTarget } from '../../src/lib/noteHighlights'
import { notesPrompt, resolveNotes, type ReviewNote } from '../../src/lib/reviewNotes'

// Notes on a selection or a line (lib/noteTargets, Implementation Context §54).

const SOURCE = [
  '# Guide', // 0
  '', // 1
  'Intro with **bold** text and `code`.', // 2
  '', // 3
  '## Costs', // 4
  '', // 5
  '- [ ] Check the [exam fee](https://aws.example/fee) &amp; the voucher', // 6
  '- TODO: confirm', // 7
  '', // 8
  '| Exam | Price |', // 9
  '|---|---|', // 10
  '| AIF-C01 | USD 100 |', // 11
  '', // 12
  '## Plan', // 13
  '', // 14
  'Study snake_case notes, then TODO: confirm again.', // 15
  '', // 16
  '```js', // 17
  'const fee = 100 * 2', // 18
  '```', // 19
].join('\n')

const t = (key: Parameters<typeof notesText>[1], vars?: Parameters<typeof notesText>[2]) => notesText('en', key, vars)
const offset = (text: string, line: number, col = 0) => text.split('\n').slice(0, line).reduce((n, l) => n + l.length + 1, 0) + col
const on = (target: NoteTarget, path: string[], level: number, text = 'n', id = text): ReviewNote => ({ id, anchor: { path, level, occurrence: 0 }, text, target, createdAt: 1, updatedAt: 1 })

describe('plain text of a Markdown source', () => {
  it('reads like the page: no block markers, emphasis, code ticks, link URLs, table rules or fences', () => {
    expect(plainText(SOURCE).text).toBe(
      'Guide Intro with bold text and code. Costs Check the exam fee & the voucher TODO: confirm Exam Price AIF-C01 USD 100 Plan Study snake_case notes, then TODO: confirm again. const fee = 100 * 2',
    )
  })

  it('every character remembers where it is in the source', () => {
    const p = plainText(SOURCE)
    for (let i = 0; i < p.text.length; i++) {
      if (p.text[i] === ' ' || p.text[i] === '&') continue
      expect(SOURCE[p.map[i]]).toBe(p.text[i])
    }
  })

  it('matches the rendered preview’s text, whitespace aside', async () => {
    const view = render(<MarkdownPreview content={SOURCE} />)
    const body = view.container.querySelector('.markdown-body') as HTMLElement
    await expect.poll(() => body.querySelector('table')).not.toBeNull()
    // A whole-document selection, read the way the preview's notes read it.
    const range = document.createRange()
    range.setStart(body.querySelector('h1')!.firstChild!, 0)
    range.setEnd(body, body.childNodes.length)
    const found = selectionTarget(body, range, SOURCE, plainText(SOURCE))
    expect(found?.target.quote).toBe(plainText(SOURCE).text)
  })
})

describe('targets', () => {
  const p = plainText(SOURCE)

  it('a selection in the editor: its plain text, with a little text either side', () => {
    const target = targetAt(p, offset(SOURCE, 2, 11), offset(SOURCE, 2, 24), 'selection')
    expect(target).toEqual({ kind: 'selection', quote: 'bold text', before: 'Guide Intro with ', after: ' and code. Costs Check the exam ' })
  })

  it('a line: the line as read; a blank line has none', () => {
    expect(lineTarget(SOURCE, p, 6)?.quote).toBe('Check the exam fee & the voucher')
    expect(lineTarget(SOURCE, p, 5)).toBeNull()
  })

  it('a selection in the preview: the k-th time the text appears from its block’s line', () => {
    expect(targetFromQuote(SOURCE, p, 'TODO: confirm', 7, 0)?.place.line).toBe(7)
    expect(targetFromQuote(SOURCE, p, 'TODO:  confirm', 7, 1)?.place.line).toBe(15)
    expect(targetFromQuote(SOURCE, p, 'not there', 0, 0)).toBeNull()
  })

  it('a repeated quote is told apart by its surroundings', () => {
    const second = targetAt(p, offset(SOURCE, 15, 29), offset(SOURCE, 15, 42), 'selection')!
    expect(second.quote).toBe('TODO: confirm')
    expect(findTarget(SOURCE, p, second, { from: 0, to: SOURCE.length })?.place.line).toBe(15)
  })
})

describe('resolving notes on text', () => {
  const items = (text: string) => buildOutline(text)
  const p = plainText(SOURCE)
  const fee = targetAt(p, offset(SOURCE, 6, 16), offset(SOURCE, 6, 25), 'selection')! // "exam fee"
  const line = lineTarget(SOURCE, p, 15)!

  it('found in its section: the place, and section notes listed before notes on text', () => {
    const section: ReviewNote = { id: 's', anchor: { path: ['Guide', 'Costs'], level: 2, occurrence: 0 }, text: 'whole section', createdAt: 2, updatedAt: 2 }
    const r = resolveNotes([on(fee, ['Guide', 'Costs'], 2, 'fee'), section], items(SOURCE), SOURCE)
    expect(r.byItem.get(1)?.map((n) => n.id)).toEqual(['s', 'fee'])
    expect(r.places.get('fee')).toMatchObject({ line: 6, from: offset(SOURCE, 6, 17), to: offset(SOURCE, 6, 25) })
    expect(r.moved).toEqual([])
  })

  it('moved to another section: found there, and re-anchored', () => {
    const text = SOURCE.replace('the [exam fee](https://aws.example/fee)', 'the fee').replace('Study snake_case', 'Study the exam fee and snake_case')
    const r = resolveNotes([on(fee, ['Guide', 'Costs'], 2, 'fee')], items(text), text)
    expect(r.byItem.get(2)?.map((n) => n.id)).toEqual(['fee'])
    expect(r.moved[0].anchor.path).toEqual(['Guide', 'Plan'])
    expect(r.places.get('fee')?.line).toBe(15)
  })

  it('text changed: kept on its section, with no place', () => {
    const text = SOURCE.replace('Study snake_case notes', 'Read the notes')
    const r = resolveNotes([on(line, ['Guide', 'Plan'], 2, 'study')], items(text), text)
    expect(r.byItem.get(2)?.map((n) => n.id)).toEqual(['study'])
    expect(r.places.get('study')).toBeNull()
  })

  it('section gone: found elsewhere → moved; gone too → orphaned with its section', () => {
    const moved = SOURCE.replace('## Costs', '## Fees')
    expect(resolveNotes([on(fee, ['Guide', 'Costs'], 2)], items(moved), moved).moved[0].anchor.path).toEqual(['Guide', 'Fees'])
    const gone = moved.replace('exam fee', 'cost')
    const r = resolveNotes([on(fee, ['Guide', 'Costs'], 2, 'x')], items(gone), gone)
    expect(r.orphans.map((n) => n.id)).toEqual(['x'])
    expect(r.places.has('x')).toBe(false)
  })

  it('Copy for AI: “Line 7, “quote”: note”, a span of lines, and text that changed', () => {
    const span = targetAt(p, offset(SOURCE, 6, 2), offset(SOURCE, 7, 15), 'selection')!
    const changed: NoteTarget = { kind: 'line', quote: 'Something removed', before: '', after: '' }
    const r = resolveNotes([on(fee, ['Guide', 'Costs'], 2, 'Link the official page.'), on(span, ['Guide', 'Costs'], 2, 'Merge these.'), on(changed, ['Guide', 'Costs'], 2, 'Was it?')], items(SOURCE), SOURCE)
    const out = notesPrompt({ notes: r, items: items(SOURCE), text: SOURCE, filename: 'g.md', untitled: 'Untitled', options: { includeText: false, onlyChanged: false }, t })
    expect(out).toContain(
      [
        '1. § Guide › Costs (lines 5–12)',
        '   - Lines 7–8, “Check the exam fee & the voucher TODO: confirm”: Merge these.',
        '   - Line 7, “exam fee”: Link the official page.',
        '   - “Something removed” (text changed since): Was it?',
      ].join('\n'),
    )
  })
})

describe('notes on text in the preview', () => {
  it('underlines the right occurrence: the second “TODO: confirm” is in another block', async () => {
    const view = render(<MarkdownPreview content={SOURCE} />)
    const body = view.container.querySelector('.markdown-body') as HTMLElement
    await expect.poll(() => body.querySelector('table')).not.toBeNull()
    const p = plainText(SOURCE)
    const target = targetAt(p, offset(SOURCE, 15, 29), offset(SOURCE, 15, 42), 'selection')!
    const place = findTarget(SOURCE, p, target, null) ?? findTarget(SOURCE, p, target, { from: offset(SOURCE, 13), to: SOURCE.length })
    const range = rangeOf(body, place!.place, target.quote, SOURCE, p)
    expect(range?.toString()).toBe('TODO: confirm')
    expect(range?.startContainer.parentElement?.closest('p')?.textContent).toContain('Study snake_case')
  })
})
