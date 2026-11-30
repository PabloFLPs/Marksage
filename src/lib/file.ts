// Markdown only (plain .txt is refused on purpose). .mdx is Markdown + JSX: it opens as Markdown, the JSX shows as text.
/**
 * Big documents (development check #15): from 1 M characters editing gets slow, so Marksage says so; over 5 M it opens
 * read-only — the browser can't keep it (#13) and the editor froze or crashed the tab on such files.
 */
export const LARGE_DOC_CHARS = 1_000_000
export const READ_ONLY_DOC_CHARS = 5_000_000

export const ACCEPTED_EXTENSIONS = ['.md', '.markdown', '.mdx', '.mdown', '.mkd', '.mkdn', '.mdwn']

/** A NUL character never appears in a text file — it's a binary file renamed (an image, a PDF…). Checked over the
 * whole file: a NUL after the first 8 KB slipped through before (development check #29). */
export function looksBinary(text: string): boolean {
  return text.includes('\u0000')
}

/**
 * Windows line endings (CRLF, or a lone CR) as plain LF. A textarea reports its value with LF only, so a document
 * opened with CRLF held `\r`s in its text until the first keystroke — and the line-number mirror drew each `\r`-only
 * line with no height: two numbers printed over each other, every one after it rows off its line (reported
 * 2026-11-27 on a CRLF study guide). Applied where text comes in (files, paste, storage), never per keystroke.
 */
export function unixLineEndings(text: string): string {
  return text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text
}

export function isMarkdownFile(filename: string): boolean {
  const lower = filename.toLowerCase()
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

/**
 * The file's text: UTF-16 when it starts with that byte-order mark, else UTF-8 — and when the bytes aren't valid
 * UTF-8, Windows-1252 (Latin-1's superset), the usual encoding of older Western files. Reading those as UTF-8
 * turned "Título" into "T�tulo", and Export then saved the damage (development check #29).
 */
export async function readFileAsText(file: File): Promise<string> {
  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(await file.arrayBuffer())
  } catch {
    throw new Error(`Failed to read "${file.name}"`)
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return unixLineEndings(new TextDecoder('utf-16le').decode(bytes))
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return unixLineEndings(new TextDecoder('utf-16be').decode(bytes))
  try {
    return unixLineEndings(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    return unixLineEndings(new TextDecoder('windows-1252').decode(bytes))
  }
}

export function downloadMarkdown(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function openFilePicker(onFile: (file: File) => void): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = ACCEPTED_EXTENSIONS.join(',')
  input.onchange = () => {
    const file = input.files?.[0]
    if (file) onFile(file)
  }
  input.click()
}

/**
 * A name the user typed → a safe Markdown file name: characters file systems refuse become "-", no leading dots,
 * at most 120 characters, and `.md` added unless it already ends in a Markdown extension. null when empty.
 */
export function normalizeFilename(input: string): string | null {
  // eslint-disable-next-line no-control-regex
  let name = input.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').replace(/^\.+/, '').trim()
  if (!name) return null
  if (!isMarkdownFile(name)) name = name.replace(/\.+$/, '') + '.md'
  if (name.length > 120) {
    const ext = name.slice(name.lastIndexOf('.'))
    name = name.slice(0, 120 - ext.length).trimEnd() + ext
  }
  return name
}

/** A starting name for an untitled document: its first heading as kebab-case, else document.md. */
export function suggestFilename(content: string): string {
  const heading = content.match(/^ {0,3}#{1,6}[ \t]+(.+?)[ \t#]*$/m)?.[1] ?? ''
  const slug = heading
    .replace(/[*_`~[\]()]/g, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
  return slug ? `${slug}.md` : 'document.md'
}

/** The part of a file name before its extension (what a rename field selects). */
export function baseNameLength(name: string): number {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? dot : name.length
}

export function fallbackFilename(filename: string | null): string {
  return filename && filename.trim() !== '' ? filename : 'document.md'
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to the legacy path.
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(textarea)
    return ok
  } catch {
    return false
  }
}