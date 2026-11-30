import { useCallback } from 'react'
import { useI18n } from './useI18n'
import { notesText, type NotesT } from '../lib/notesText'

/** Review notes' `t` in the app's language (lib/notesText: their strings load with the document view). */
export function useNotesText(): NotesT {
  const { lang } = useI18n()
  return useCallback<NotesT>((key, vars) => notesText(lang, key, vars), [lang])
}
