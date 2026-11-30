import { beforeEach, describe, expect, it } from 'vitest'

beforeEach(() => localStorage.clear())

describe('Delete all Marksage data', () => {
  it("removes every marksage: key, leaves other sites' keys, and nothing is written back", async () => {
    // A fresh module per test: "wiped" is module state until the reload.
    const storage = await import('../../src/lib/storage')
    localStorage.setItem('marksage:theme', 'dark')
    localStorage.setItem('marksage:history', '[]')
    localStorage.setItem('other-app', 'keep')
    await storage.deleteAllLocalData()
    expect(Object.keys(localStorage).filter((k) => k.startsWith('marksage:'))).toEqual([])
    expect(localStorage.getItem('other-app')).toBe('keep')
    // The pagehide flush after "Delete all" must not save the open document again.
    expect(storage.saveDocument({ filename: 'a.md', content: 'x', savedContent: 'x' })).toBe(true)
    expect(localStorage.getItem('marksage:doc')).toBeNull()
  })
})

describe('the open document', () => {
  it('comes back with LF line endings when it was kept with CRLF', async () => {
    const storage = await import('../../src/lib/storage')
    localStorage.setItem('marksage:doc', JSON.stringify({ id: '1', filename: 'g.md', content: '# G\r\n\r\nx' }))
    expect(storage.loadDocument()).toMatchObject({ content: '# G\n\nx', savedContent: '# G\n\nx' })
  })

  it('keeps how its file was written (CRLF, byte-order mark) — Export writes it back that way after a reload', async () => {
    const { vi } = await import('vitest')
    vi.resetModules() // a fresh module: an earlier test ran "Delete all", which stops writes until a reload
    const storage = await import('../../src/lib/storage')
    storage.saveDocument({ id: '1', filename: 'g.md', content: '# G', savedContent: '# G', format: { crlf: true, bom: true } })
    expect(storage.loadDocument()).toMatchObject({ format: { crlf: true, bom: true } })
    localStorage.setItem('marksage:doc', JSON.stringify({ id: '1', filename: 'g.md', content: '# G', format: { crlf: 'yes' } }))
    expect(storage.loadDocument()).not.toHaveProperty('format')
  })

  it('stores savedContent only when it differs, and reads both back', async () => {
    const { vi } = await import('vitest')
    vi.resetModules()
    const storage = await import('../../src/lib/storage')
    storage.saveDocument({ id: '1', filename: 'a.md', content: 'same', savedContent: 'same' })
    expect(JSON.parse(localStorage.getItem('marksage:doc')!)).not.toHaveProperty('savedContent')
    expect(storage.loadDocument()).toMatchObject({ id: '1', content: 'same', savedContent: 'same' })
    storage.saveDocument({ id: '1', filename: 'a.md', content: 'edited', savedContent: 'same' })
    expect(storage.loadDocument()).toMatchObject({ content: 'edited', savedContent: 'same' })
  })

  it('starts in Rules on a first visit, keeps a stored Off', async () => {
    const { vi } = await import('vitest')
    vi.resetModules()
    const storage = await import('../../src/lib/storage')
    expect(storage.loadAssistMode()).toBe('heuristics')
    storage.saveAssistMode('off')
    expect(storage.loadAssistMode()).toBe('off')
  })
})
