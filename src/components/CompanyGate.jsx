// One login, several companies: everything that can move the open app to another company by itself.
//  - a link or alert with ?co=<company> opens in that company, with a short "Switched to X" line
//  - an alert tapped while the app is open (message from the service worker)
//  - another tab of this browser switched company
// Unsaved typing is always asked about first.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { clearTyped, hasUnsaved } from '../lib/unsaved'
import { getToken, getStoredCompany } from '../lib/auth'
import { openApp, switchCompany, takeBack, takeSwitchNotice, tokenIsForThisTab } from '../lib/session'
import { useSnackbar } from './ui/Snackbar'
import { Button, LoadingSpinner, Modal } from './ui'
import CompanyLogo from './CompanyLogo'
import { UnsavedAsk } from './CompanySwitcher'

const split = (url) => {
  const u = new URL(url, window.location.origin)
  const co = u.searchParams.get('co')
  u.searchParams.delete('co')
  return { co, path: u.pathname + u.search + u.hash }
}

export default function CompanyGate() {
  const { company } = useAuth()
  const { showSnack } = useSnackbar()
  const location = useLocation()
  const navigate = useNavigate()
  const [ask, setAsk] = useState(null)            // { co, path }
  const [other, setOther] = useState(null)        // company another tab opened
  const [otherError, setOtherError] = useState('')
  const busy = useRef(false)

  const here = split(location.pathname + location.search + location.hash)
  const mustSwitch = !!here.co && here.co !== company?.id

  useEffect(() => { clearTyped() }, [location.pathname])

  useEffect(() => {
    const c = takeSwitchNotice()
    if (c?.name) showSnack(<span className="flex items-center gap-2" data-testid="switched-to"><CompanyLogo company={c} size={24} /><span>Switched to {c.name}</span></span>, 'info')
  }, [showSnack])

  const go = useCallback(async ({ co, path }) => {
    setAsk(null)
    if (!co || co === company?.id) { navigate(path); return }
    if (busy.current) return
    busy.current = true
    try { await switchCompany(co, path) }
    catch (e) {
      busy.current = false
      showSnack(e?.response?.status === 404 ? 'You are not signed in to the company of that link' : 'Could not open that company. Please try again.', 'error')
      if (split(window.location.href).co) navigate('/dashboard', { replace: true })
    }
  }, [company?.id, navigate, showSnack])

  // A link that says which company it is from.
  useEffect(() => {
    if (!here.co) return
    if (mustSwitch) go(here)
    else navigate(here.path, { replace: true })
  }, [here.co, mustSwitch]) // eslint-disable-line react-hooks/exhaustive-deps

  // An alert tapped while the app is open.
  useEffect(() => {
    const sw = navigator.serviceWorker
    if (!sw) return undefined
    const onMessage = (e) => {
      if (e.data?.type !== 'up-open' || !e.data.link) return
      e.ports?.[0]?.postMessage('ok')             // the page takes it from here
      const to = split(e.data.link)
      if (hasUnsaved()) setAsk(to); else go(to)
    }
    sw.addEventListener('message', onMessage)
    sw.startMessages?.()
    return () => sw.removeEventListener('message', onMessage)
  }, [go])

  // Another tab signed out or opened another company. Tabs share one sign-in.
  useEffect(() => {
    const check = () => {
      if (!getToken()) { window.location.href = '/login'; return }
      if (tokenIsForThisTab()) { setOther(null); return }
      const c = getStoredCompany()
      if (hasUnsaved()) { setOtherError(''); setOther(c) } else openApp(c)
    }
    const onStorage = (e) => { if (e.key === 'up_token' || e.key === null) check() }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  if (mustSwitch) return <LoadingSpinner fullPage />
  return (
    <>
      <Outlet />
      {ask && <UnsavedAsk text="What you typed here is not saved. Open the alert and lose it?" action="Open it" onStay={() => setAsk(null)} onGo={() => go(ask)} />}
      {other && (
        <Modal isOpen onClose={() => {}} title="Another tab switched company">
          <p className="text-sm text-ink mb-4">{other.name} is open in another tab. This page belongs to {company?.name}, and what you typed is not saved.</p>
          {otherError && <p role="alert" className="mb-3 text-sm text-red-600">{otherError}</p>}
          <div className="flex gap-2 justify-end flex-wrap">
            <Button variant="outlined" onClick={() => openApp(other)}>Open {other.name}</Button>
            <Button onClick={() => takeBack(company.id).then(() => setOther(null)).catch(() => setOtherError('Could not go back. Please try again.'))}>Keep {company?.name}</Button>
          </div>
        </Modal>
      )}
    </>
  )
}
