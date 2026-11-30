import { describe, expect, it } from 'vitest'
import { releaseTag, type ReleaseCommit } from '../../scripts/release-tag'

const c = (subject: string, releases: string[] = []): ReleaseCommit => ({ hash: subject.slice(0, 7), subject, releases })
const base = { version: '3.61.0', previous: 'v3.59.0', date: '2026-11-30', existing: [] as string[] }

describe('release tags, after CI', () => {
  it('a Release: trailer since the last tag tags the tested commit, in the hand-made tags’ words', () => {
    expect(releaseTag({ ...base, commits: [c('feat(notes): a'), c('ci: tags after CI', ['Review notes v1.1, and the fixes before CodeMirror.'])] })).toEqual({
      tag: 'v3.61.0',
      message: 'Marksage 3.61.0 — Review notes v1.1, and the fixes before CodeMirror (2026-11-30).',
    })
  })
  it('a release whose CI failed is tagged on the fix that passed: the trailer is still in the range', () => {
    const commits = [c('feat(x): big thing', ['Big thing']), c('fix(ci): the pipeline')]
    expect(releaseTag({ ...base, version: '3.62.1', commits })).toMatchObject({ tag: 'v3.62.1', message: 'Marksage 3.62.1 — Big thing (2026-11-30).' })
  })
  it('nothing asked for: no tag', () => {
    expect(releaseTag({ ...base, commits: [c('fix(a): b'), c('docs: c')] })).toEqual({ skip: expect.stringContaining('no "Release:" trailer') })
  })
  it('a new major tags itself; a title by hand tags without a trailer', () => {
    expect(releaseTag({ ...base, version: '4.0.0', commits: [c('feat: next generation')] })).toMatchObject({ tag: 'v4.0.0', message: 'Marksage 4.0.0 — Marksage 4 (2026-11-30).' })
    expect(releaseTag({ ...base, commits: [c('fix: x')], title: 'Fonts' })).toMatchObject({ message: 'Marksage 3.61.0 — Fonts (2026-11-30).' })
  })
  it('never twice: the tag exists, or a later version is already tagged', () => {
    const commits = [c('feat: x', ['X'])]
    expect(releaseTag({ ...base, commits, existing: ['v3.61.0'] })).toEqual({ skip: 'v3.61.0 already exists' })
    expect(releaseTag({ ...base, commits, existing: ['v3.62.0'] })).toEqual({ skip: expect.stringContaining('later version') })
  })
  it('several releases in one push: one tag naming them all, once each', () => {
    const commits = [c('feat: a', ['Fonts']), c('feat: b', ['CodeMirror', 'Fonts'])]
    expect(releaseTag({ ...base, commits })).toMatchObject({ message: 'Marksage 3.61.0 — Fonts; CodeMirror (2026-11-30).' })
  })
})
