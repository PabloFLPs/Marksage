import { describe, expect, it } from 'vitest'
import { findStructureCandidates } from '../../src/assist/prefilter'
import { listStructureSuggestions } from '../../src/assist/features/structure'
import { HeuristicEngine } from '../../src/assist/heuristicEngine'

const replacement = (line: string) => findStructureCandidates(`${line}\n\ntext`).map((c) => c.replacement)
/** What the Suggestions tab would offer for this document, in Rules mode. */
const offered = async (doc: string) => (await listStructureSuggestions(doc, new HeuristicEngine(), () => false)).map((s) => s.label)

describe('structure hints', () => {
  it('pre-filter: wiki headings map like MediaWiki', () => {
    expect(replacement('== Usage ==')).toEqual(['## Usage'])
    expect(replacement('=== Options ===')).toEqual(['### Options'])
  })

  it('pre-filter: catches the near-misses the docs list', () => {
    expect(replacement('#Heading')).toEqual(['# Heading'])
    expect(replacement('-item')).toEqual(['- item'])
  })

  it('suggests the near-miss, and not code that only looks like one', async () => {
    expect(await offered('#Getting started\n\ntext')).toHaveLength(1)
    expect(await offered('#include <stdio.h>\n\nint main() {}')).toEqual([])
    expect(await offered('-5 degrees outside\n\ntext')).toEqual([])
  })
})

describe('Document tab tone, in Portuguese', () => {
  it('counts "você" and slang ending in an accent (\\b only knows ASCII letters)', async () => {
    const { computeDocStats } = await import('../../src/assist/docStats.ts')
    const pt = 'Você abre o arquivo e o editor mostra o texto. '.repeat(6) + 'Se você quiser, tá tudo pronto, né? Cê pode mudar depois. '.repeat(3)
    const tone = computeDocStats(pt, [], null).tone!
    expect(tone.voice).toBe('you')
    expect(tone.signals.slang).toBe(9)
    const en = 'You open the file and the editor shows your text. '.repeat(8)
    expect(computeDocStats(en, [], null).tone!.voice).toBe('you')
    expect(computeDocStats('O arquivo é aberto e o texto aparece no editor. '.repeat(8), [], null).tone!.voice).toBe('impersonal')
  })
})

describe('structure hints: a bold line becomes the level under the heading above it', () => {
  const bold = (doc: string) => findStructureCandidates(doc).filter((c) => c.kind === 'heading-bold').map((c) => c.replacement)
  it('## when no heading (or only the title) is above, one level down otherwise, at most ######', () => {
    expect(bold('intro\n\n**Options**\n\ntext')).toEqual(['## Options'])
    expect(bold('# Tool\n\n**Options**\n\ntext')).toEqual(['## Options'])
    expect(bold('# Tool\n\n## Configuration\n\n**Options**\n\ntext')).toEqual(['### Options'])
    expect(bold('###### Deep\n\n**Options**\n\ntext')).toEqual(['###### Options'])
    // A `#` line inside code isn't a heading.
    expect(bold('## Setup\n\n```sh\n# comment\n```\n\n**Options**\n\ntext')).toEqual(['### Options'])
  })
})

describe('Document type of notes kept in tables', () => {
  // A study guide's shape: a few first-person sentences, then sections of tables (2026-11-30, §52).
  const guide = (intro: string) => {
    const table = ['| Item | Detail |', '|---|---|', ...Array.from({ length: 8 }, (_, i) => `| Fact ${i} | What it means for the exam ${i} |`)].join('\n')
    const sections = Array.from({ length: 9 }, (_, i) => `## Part ${i + 1}\n\n${intro}\n\n${table}\n`).join('\n')
    return `# Study guide\n\n${sections}`
  }
  it('mostly tables and lists, in the first person: Notes — "Mostly lists and tables"', async () => {
    const { computeDocStats } = await import('../../src/assist/docStats.ts')
    const { buildOutline } = await import('../../src/assist/outline.ts')
    const text = guide('I study these facts first, and I review my mistakes after each mock exam.')
    expect(computeDocStats(text, buildOutline(text, null), null).kind).toEqual({ id: 'notes', because: ['lists-tables'] })
  })
  it('the same shape written impersonally is not called Notes', async () => {
    const { computeDocStats } = await import('../../src/assist/docStats.ts')
    const { buildOutline } = await import('../../src/assist/outline.ts')
    const text = guide('The facts below are listed by the exam guide, and each one is reviewed after a mock exam.')
    expect(computeDocStats(text, buildOutline(text, null), null).kind?.id).not.toBe('notes')
  })
})

describe('Document tab: the hardest section says which, and why', () => {
  it('names a repeated heading with its parent, and points at its longest sentence', async () => {
    const { computeDocStats } = await import('../../src/assist/docStats.ts')
    const { buildOutline } = await import('../../src/assist/outline.ts')
    const easy = 'The cat sat on the mat. It was warm. The dog ran in the park. '.repeat(10)
    const long =
      'Out of scope: designing distributed architectures, administering organizational identity configurations, implementing comprehensive governance frameworks, orchestrating sophisticated infrastructure pipelines, and evaluating specialized foundation models for enterprise deployments.'
    const text = ['# Guide', '', '## AIF', '', '### Exam facts', '', easy, '', '## DVA', '', '### Exam facts', '', easy, '', long, ''].join('\n')
    const hardest = computeDocStats(text, buildOutline(text, null), null).hardestSection!
    expect(hardest).toMatchObject({ heading: 'Exam facts', parent: 'DVA', line: 10, longest: { line: 14 } })
    expect(hardest.longest!.words).toBeGreaterThanOrEqual(25)
  })
})

describe('Document tab: links', () => {
  it('counts bare URLs and <autolinks> as links, once each, next to [text](url) ones', async () => {
    const { computeDocStats } = await import('../../src/assist/docStats.ts')
    const text = ['# Links', '', '- Exam guide: https://docs.aws.amazon.com/x/guide.html', '- [Bedrock](https://aws.amazon.com/bedrock/) and <https://example.com/a>', '- `https://in.code/not`', ''].join('\n')
    expect(computeDocStats(text, [], null).links).toBe(3)
  })
})
