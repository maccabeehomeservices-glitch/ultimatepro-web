// Is there typed work on this page that was not saved? Used before switching company and before an
// alert opens another job. Typing in a field marks the page; opening another page or a successful
// save clears it. Pages with useUnsavedWarning keep their own mark, which only their Save clears.
let typed = false
let leaving = false
const pages = new Set()

const FIELD = ['INPUT', 'TEXTAREA', 'SELECT']
const isSearch = (el) => el.type === 'search' || /search|find/i.test(el.placeholder || el.getAttribute('aria-label') || '')

if (typeof document !== 'undefined') {
  document.addEventListener('input', (e) => {
    const el = e.target
    if (el && FIELD.includes(el.tagName) && !isSearch(el) && !el.closest?.('[data-no-unsaved]')) typed = true
  }, true)
}

export const clearTyped = () => { typed = false }
export const hasUnsaved = () => typed || [...pages].some(isDirty => isDirty())
export const trackPage = (isDirty) => { pages.add(isDirty); return () => pages.delete(isDirty) }
/** The person already said yes: the browser must not ask a second time. */
export const allowLeaving = () => { leaving = true }
export const isLeaving = () => leaving
