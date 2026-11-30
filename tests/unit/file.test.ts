import { describe, expect, it } from 'vitest'
import { baseNameLength, fileFormat, isMarkdownFile, looksBinary, normalizeFilename, readFileAsText, readFileFormat, suggestFilename, unixLineEndings, withFileFormat } from '../../src/lib/file'

describe('files', () => {
  it('reads Windows line endings as plain LF — the editor reports LF only (the line numbers broke on CRLF)', async () => {
    expect(unixLineEndings('# A\r\n\r\n| a |\r\nold Mac\rend')).toBe('# A\n\n| a |\nold Mac\nend')
    expect(await readFileAsText(new File(['# Guide\r\n\r\ntext\r\n'], 'g.md'))).toEqual({ text: '# Guide\n\ntext\n', format: { crlf: true } })
  })

  it('notes how a file was written — CRLF and a byte-order mark — so Export can write it back that way', async () => {
    const bytes = (...parts: (string | number[])[]) => new File(parts.map((p) => (typeof p === 'string' ? p : new Uint8Array(p))), 'g.md')
    expect(await readFileAsText(bytes('# A\nb\n'))).toEqual({ text: '# A\nb\n', format: undefined })
    expect(await readFileAsText(bytes([0xef, 0xbb, 0xbf], '# A\r\nb\r\n'))).toEqual({ text: '# A\nb\n', format: { crlf: true, bom: true } })
    expect(await readFileAsText(bytes([0xef, 0xbb, 0xbf], '# Título\n'))).toEqual({ text: '# Título\n', format: { bom: true } })
    // UTF-16 (a Windows tool's "Unicode"): exported as UTF-8, with the BOM that says it's Unicode.
    expect(await readFileAsText(bytes([0xff, 0xfe], [0x41, 0, 0x0d, 0, 0x0a, 0, 0x42, 0]))).toEqual({ text: 'A\nB', format: { crlf: true, bom: true } })
    // Windows-1252 (not valid UTF-8): its text is read, no BOM.
    expect(await readFileAsText(bytes([0x54, 0xed, 0x74, 0x0d, 0x0a]))).toEqual({ text: 'Tít\n', format: { crlf: true } })
  })

  it('takes a mixed file\'s line endings from the majority; a lone CR counts as LF', () => {
    expect(fileFormat('a\r\nb\r\nc\nd', false)).toEqual({ crlf: true })
    expect(fileFormat('a\r\nb\nc\nd', false)).toBeUndefined()
    expect(fileFormat('a\r\nb\n', false)).toBeUndefined() // a tie stays LF
    expect(fileFormat('old\rMac\r', false)).toBeUndefined()
    expect(fileFormat('one line', true)).toEqual({ bom: true })
  })

  it('writes the text back as the file had it — and reads only a real format from storage', () => {
    expect(withFileFormat('# A\n\nb\n', { crlf: true })).toBe('# A\r\n\r\nb\r\n')
    expect(withFileFormat('# A\nb', { crlf: true, bom: true })).toBe('\uFEFF# A\r\nb')
    expect(withFileFormat('# A\nb', undefined)).toBe('# A\nb')
    expect(readFileFormat({ crlf: true })).toEqual({ crlf: true })
    expect(readFileFormat({ bom: true, extra: 1 })).toEqual({ bom: true })
    for (const junk of [null, 'crlf', { crlf: 'yes' }, {}, [true]]) expect(readFileFormat(junk)).toBeUndefined()
  })

  it('opens Markdown only — .txt is refused on purpose', () => {
    for (const name of ['a.md', 'A.MARKDOWN', 'b.mdx', 'c.mdown', 'd.mkd', 'e.mkdn', 'f.mdwn']) expect(isMarkdownFile(name)).toBe(true)
    for (const name of ['notes.txt', 'image.png', 'md', 'readme']) expect(isMarkdownFile(name)).toBe(false)
  })

  it('spots a renamed binary by a NUL anywhere, even after the first 8 KB', () => {
    expect(looksBinary('# fine\n')).toBe(false)
    expect(looksBinary('x'.repeat(20_000) + '\u0000')).toBe(true)
  })

  it('makes a typed name safe', () => {
    expect(normalizeFilename('  My: notes?  ')).toBe('My- notes-.md')
    expect(normalizeFilename('...hidden')).toBe('hidden.md')
    expect(normalizeFilename('draft.markdown')).toBe('draft.markdown')
    expect(normalizeFilename('   ')).toBeNull()
    expect(normalizeFilename('x'.repeat(200))!.length).toBe(120)
  })

  it('suggests a name from the first heading, accents folded', () => {
    expect(suggestFilename('# Meeting Notes\n\ntext')).toBe('meeting-notes.md')
    expect(suggestFilename('## Relatório **anual**')).toBe('relatorio-anual.md')
    expect(suggestFilename('no heading')).toBe('document.md')
  })

  it('selects the name without its extension', () => {
    expect(baseNameLength('meeting-notes.md')).toBe('meeting-notes'.length)
    expect(baseNameLength('.env')).toBe(4)
  })
})
