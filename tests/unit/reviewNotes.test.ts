import { beforeEach, describe, expect, it } from 'vitest'
import { buildOutline } from '../../src/assist/outline'
import { notesText } from '../../src/lib/notesText'
import { loadNotes, notesPrompt, resolveNotes, saveNotes, sectionAnchors, sectionRange, type ReviewNote } from '../../src/lib/reviewNotes'
import { pruneNotes } from '../../src/lib/storage'

const DOC = ['# Guide', '', 'Intro.', '', '## AIF-C01', '', '### Exam facts', '', '| a | b |', '', '### Domains', '', 'text', '', '## DVA-C03', '', '### Exam facts', '', 'more', ''].join('\n')
const items = (text = DOC) => buildOutline(text)
const note = (path: string[], level: number, text: string, occurrence = 0, id = text): ReviewNote => ({ id, anchor: { path, level, occurrence }, text, createdAt: 1, updatedAt: 1 })
const t = (key: Parameters<typeof notesText>[1], vars?: Parameters<typeof notesText>[2]) => notesText('en', key, vars)

describe('review notes', () => {
  beforeEach(() => localStorage.clear())

  it('anchors each section by its heading path (Markdown stripped) and occurrence', () => {
    const a = sectionAnchors(buildOutline('# **Guide**\n\n## A\n\n## A\n'))
    expect(a.map((x) => [x.path, x.occurrence])).toEqual([
      [['Guide'], 0],
      [['Guide', 'A'], 0],
      [['Guide', 'A'], 1],
    ])
  })

  it('finds a note by path; two "Exam facts" stay apart by their parents', () => {
    const r = resolveNotes([note(['Guide', 'DVA-C03', 'Exam facts'], 3, 'second')], items())
    expect([...r.byItem.keys()]).toEqual([5])
    expect(r.orphans).toEqual([])
  })

  it('follows a section whose parent was renamed, when its own heading is unique at its level', () => {
    const renamed = DOC.replace('## AIF-C01', '## AI Practitioner')
    const r = resolveNotes([note(['Guide', 'AIF-C01', 'Domains'], 3, 'split it')], items(renamed))
    expect([...r.byItem.keys()]).toEqual([3])
    expect(r.moved[0].anchor.path).toEqual(['Guide', 'AI Practitioner', 'Domains'])
  })

  it('orphans a note when its heading is gone — or ambiguous (two "Exam facts" after both parents changed)', () => {
    const gone = resolveNotes([note(['Guide', 'AIF-C01', 'Domains'], 3, 'x')], items(DOC.replace('### Domains', '### Weights')))
    expect(gone.orphans.map((n) => n.text)).toEqual(['x'])
    const ambiguous = resolveNotes([note(['Guide', 'Old', 'Exam facts'], 3, 'y')], items())
    expect(ambiguous.orphans.map((n) => n.text)).toEqual(['y'])
  })

  it('a section runs to the next heading at its level or above, subsections included, without trailing blanks', () => {
    const lines = DOC.split('\n')
    const it = items()
    expect(sectionRange(it, 1, lines)).toEqual({ from: 4, to: 12 }) // ## AIF-C01 with both subsections
    expect(sectionRange(it, 2, lines)).toEqual({ from: 6, to: 8 }) // ### Exam facts
    expect(sectionRange(it, 5, lines)).toEqual({ from: 16, to: 18 }) // last section: to the end
  })

  it('Copy for AI: instruction, document, numbered sections with path and lines, notes, orphans last', () => {
    const notes = resolveNotes([note(['Guide', 'AIF-C01', 'Exam facts'], 3, 'Confirm the cost.'), note(['Guide', 'Gone'], 2, 'Old one.')], items())
    const out = notesPrompt({ notes, items: items(), text: DOC, filename: 'guide.md', untitled: 'Untitled', options: { includeText: false, onlyChanged: false }, t })
    expect(out).toBe(
      [
        'Revise this Markdown document using my review notes below.',
        t('notes.prompt.keep'),
        'Reply with the full revised document.',
        '',
        'Document: guide.md (20 lines)',
        '',
        '## Review notes',
        '',
        '1. § Guide › AIF-C01 › Exam facts (lines 7–9)',
        '   - Confirm the cost.',
        '',
        '## Notes on removed sections',
        '',
        '- § Guide › Gone',
        '  - Old one.',
        '',
      ].join('\n'),
    )
  })

  it('with section text: a fence longer than any inside the section; "only the changed sections" asks for those', () => {
    const doc = '# A\n\n```js\nx\n```\n'
    const notes = resolveNotes([note(['A'], 1, 'n')], buildOutline(doc))
    const out = notesPrompt({ notes, items: buildOutline(doc), text: doc, filename: null, untitled: 'Untitled', options: { includeText: true, onlyChanged: true }, t })
    expect(out).toContain('   ````markdown\n   # A\n\n   ```js\n   x\n   ```\n   ````')
    expect(out).toContain('Reply with only the sections you changed, each with its heading.')
    expect(out).toContain('Document: Untitled')
  })

  it('PT-BR: the instruction in the app language', () => {
    const notes = resolveNotes([note(['Guide'], 1, 'n')], items())
    const out = notesPrompt({ notes, items: items(), text: DOC, filename: 'g.md', untitled: 'Sem título', options: { includeText: false, onlyChanged: false }, t: (k, v) => notesText('pt-BR', k, v) })
    expect(out.split('\n')[0]).toBe('Revise este documento Markdown usando as minhas notas de revisão abaixo.')
    expect(out).toContain('(linhas 1–19)')
  })

  it('kept per document; no notes, no key; pruned with their document', () => {
    saveNotes('a', [note(['Guide'], 1, 'n')])
    saveNotes('b', [note(['Guide'], 1, 'm')])
    expect(loadNotes('a').map((n) => n.text)).toEqual(['n'])
    saveNotes('a', [])
    expect(localStorage.getItem('marksage:notes:a')).toBeNull()
    pruneNotes(['c'])
    expect(localStorage.getItem('marksage:notes:b')).toBeNull()
    localStorage.setItem('marksage:notes:x', '{broken')
    expect(loadNotes('x')).toEqual([])
  })
})
