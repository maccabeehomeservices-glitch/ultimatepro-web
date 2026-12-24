// David's 81c (2026-12-13): once something is typed on a form, closing the tab or leaving the page
// asks first; a successful Save clears it. Same behaviour on Android (Back asks / saves).
import { useEffect, useRef } from 'react'
import { trackPage, isLeaving } from '../lib/unsaved'

export default function useUnsavedWarning() {
  const dirty = useRef(false)
  useEffect(() => {
    const mark = (e) => { if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) dirty.current = true }
    const warn = (e) => { if (dirty.current && !isLeaving()) { e.preventDefault(); e.returnValue = '' } }
    document.addEventListener('input', mark, true)
    window.addEventListener('beforeunload', warn)
    const untrack = trackPage(() => dirty.current)
    return () => { document.removeEventListener('input', mark, true); window.removeEventListener('beforeunload', warn); untrack() }
  }, [])
  return { markSaved: () => { dirty.current = false }, isDirty: () => dirty.current }
}
