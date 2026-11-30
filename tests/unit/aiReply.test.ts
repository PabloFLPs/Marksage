import { describe, expect, it } from 'vitest'
import { applyHunks, buildHunks, detectMode, matchHunks, sameEnding, spliceSections, unwrapReply } from '../../src/lib/aiReply'

// Bringing the AI's reply back (lib/aiReply, Implementation Context §55).

const DOC = [
  '# Guide', // 0
  '', // 1
  'Intro.', // 2
  '', // 3
  '## AIF-C01', // 4
  '', // 5
  '### Exam facts', // 6
  '', // 7
  'The fee is USD 100.', // 8
  '', // 9
  '### Domains', // 10
  '', // 11
  'Four domains.', // 12
  '', // 13
  '## DVA-C03', // 14
  '', // 15
  '### Exam facts', // 16
  '', // 17
  'The fee is USD 150.', // 18
  '', // 19
].join('\n')

describe('the reply’s document', () => {
  it('a single ```markdown fence: its content, whatever is said around it', () => {
    const reply = ['Here is the revised document:', '', '````markdown', '# Guide', '', '```js', 'x()', '```', '````', '', 'Let me know if you want more.'].join('\n')
    expect(unwrapReply(reply)).toBe('# Guide\n\n```js\nx()\n```')
  })

  it('no fence: an opening line and a closing offer read as chatter are dropped; CRLF becomes LF', () => {
    const reply = 'Sure! Here’s the updated version:\r\n\r\n# Guide\r\n\r\nIntro, shorter.\r\n\r\n---\r\n\r\nLet me know if you want any other changes.\r\n'
    expect(unwrapReply(reply)).toBe('# Guide\n\nIntro, shorter.')
  })

  it('the document’s own ending is kept (a reply rarely ends with the file’s last line break)', () => {
    expect(sameEnding('# A\n', '# B')).toBe('# B\n')
    expect(sameEnding('# A', '# B\n\n')).toBe('# B')
  })

  it('a document that starts or ends with ordinary text keeps it; two markdown fences aren’t unwrapped', () => {
    expect(unwrapReply('Intro text.\n\n# Guide\n\nThe end.')).toBe('Intro text.\n\n# Guide\n\nThe end.')
    const two = '```markdown\n# A\n```\n\n```md\n# B\n```'
    expect(unwrapReply(two)).toBe(two)
  })
})

describe('full document or only the changed sections', () => {
  it('most headings there → the full document; a few → changed sections', () => {
    expect(detectMode(DOC, DOC.replace('USD 100', 'USD 120'))).toBe('full')
    expect(detectMode(DOC, '### Domains\n\nFour domains, weighted.')).toBe('changed')
  })

  it('each section replaces the one with its heading, subsections included', () => {
    const out = spliceSections(DOC, '## AIF-C01\n\n### Exam facts\n\nThe fee is USD 120.\n\n### Domains\n\nFour weighted domains.\n')
    expect(out).toBe(DOC.replace('USD 100', 'USD 120').replace('Four domains.', 'Four weighted domains.'))
  })

  it('two sections with the same heading: the one with a note first, else the first one not yet replaced', () => {
    const reply = '### Exam facts\n\nThe fee is USD 160.'
    expect(spliceSections(DOC, reply, new Set([16]))).toBe(DOC.replace('USD 150', 'USD 160'))
    expect(spliceSections(DOC, reply)).toBe(DOC.replace('USD 100', 'USD 160'))
  })

  it('a section the document doesn’t have goes in after the one before it in the reply', () => {
    const out = spliceSections(DOC, '### Domains\n\nFour domains.\n\n### Discounts\n\nHalf off a retake.')
    expect(out.split('\n').slice(10, 17)).toEqual(['### Domains', '', 'Four domains.', '', '### Discounts', '', 'Half off a retake.'])
  })
})

describe('changes', () => {
  const proposed = DOC.replace('Intro.', 'Intro, shorter.').replace('The fee is USD 100.', 'The fee is USD 120.').replace('Four domains.', 'Four domains.\n\n### Discounts\n\nHalf off.')

  it('one hunk per run of changed lines; a new section is marked as one', () => {
    const hunks = buildHunks(DOC, proposed)
    expect(hunks.map((h) => [h.oldStart, h.oldEnd, h.newSection])).toEqual([
      [2, 3, false],
      [8, 9, false],
      [14, 14, true],
    ])
    expect(hunks[1]).toMatchObject({ removed: ['The fee is USD 100.'], added: ['The fee is USD 120.'] })
  })

  it('applies only the accepted ones', () => {
    const hunks = buildHunks(DOC, proposed)
    expect(applyHunks(DOC, hunks, new Set([1]))).toBe(DOC.replace('USD 100', 'USD 120'))
    expect(applyHunks(DOC, hunks, new Set(hunks.map((h) => h.id)))).toBe(proposed)
    expect(applyHunks(DOC, hunks, new Set())).toBe(DOC)
  })

  it('a note on text gets the changes on its lines; a note on a section, the ones in it; the rest nobody asked for', () => {
    const hunks = buildHunks(DOC, proposed)
    const { byNote, unasked } = matchHunks(hunks, [
      { id: 'fee', text: { from: 8, to: 8 }, section: { from: 6, to: 8 } },
      { id: 'domains', section: { from: 10, to: 12 } },
      { id: 'dva', section: { from: 14, to: 18 } },
    ], DOC.split('\n'))
    expect(byNote.get('fee')).toEqual([1])
    expect(byNote.get('domains')).toEqual([2]) // inserted after the blank line that ends it
    expect(byNote.get('dva')).toEqual([])
    expect(unasked).toEqual([0])
  })
})
