import type { Lang, Vars } from './i18n'
import { notesEn } from './locales/notes.en.ts'
import { notesPt } from './locales/notes.pt-BR.ts'

/**
 * Review notes' strings: the same `{var}` interpolation as lib/i18n, from dictionaries that load with the document
 * view instead of the first page (2026-11-30: the first load was at 109.0 of its 110 KB; Implementation Context §54).
 */
export type NotesKey = keyof typeof notesEn
export type NotesT = (key: NotesKey, vars?: Vars) => string

const DICTS: Record<Lang, Record<NotesKey, string>> = { en: notesEn, 'pt-BR': notesPt }

export function notesText(lang: Lang, key: NotesKey, vars?: Vars): string {
  const raw = DICTS[lang][key] ?? notesEn[key]
  return vars ? raw.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : raw
}

/** `key.one` for exactly one, when it exists (as lib/i18n's countKey). */
export function notesCountKey(key: NotesKey, n: number): NotesKey {
  const one = `${key}.one`
  return n === 1 && one in notesEn ? (one as NotesKey) : key
}
