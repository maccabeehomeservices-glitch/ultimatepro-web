// One login, several companies (David 2026-12-24). A pass (token) is for one company only; switching
// gets a new pass and reloads the app, so nothing of the old company stays on screen or in memory.
import axios from 'axios'
import { getToken, getStoredUser, setStoredCompany, setStoredUser, setToken } from './auth'
import { allowLeaving } from './unsaved'

const API = (import.meta.env.VITE_API_URL || 'http://localhost:3000') + '/api'
const COMPANIES = 'up_companies'
const NOTICE = 'up_switched'
const LOCKED = 'up_more_locked'      // '1' = other companies wait for the phone code (never which)

// The person-in-a-company this browser tab is showing. Tabs share the saved pass, so when another tab
// switches company this tab must not send its page's requests with the other company's pass.
let tabUserId = getStoredUser()?.id || null
export const tokenIsForThisTab = () => !tabUserId || getStoredUser()?.id === tabUserId

export function getCompanies() {
  try { return JSON.parse(localStorage.getItem(COMPANIES) || '[]') || [] } catch { return [] }
}
export const setCompanies = (list) => localStorage.setItem(COMPANIES, JSON.stringify(list || []))

/** Keep a sign-in / switch answer. Returns the user with the resolved permissions on it. */
export const getMoreLocked = () => localStorage.getItem(LOCKED) === '1'
export const setMoreLocked = (v) => (v ? localStorage.setItem(LOCKED, '1') : localStorage.removeItem(LOCKED))

export function saveSession({ token, refresh_token, user, company, companies, more_locked, permissions_resolved, toggles_resolved }) {
  const u = { ...user, permissions_resolved, toggles_resolved }
  setStoredUser(u)
  setStoredCompany(company)
  setCompanies(companies || [])
  setMoreLocked(more_locked)
  if (refresh_token) localStorage.setItem('up_refresh_token', refresh_token)
  tabUserId = user.id
  setToken(token)               // last: other tabs listen for this one
  return u
}

export function clearSession() {
  ['up_token', 'up_refresh_token', 'up_user', 'up_company', COMPANIES, LOCKED].forEach(k => localStorage.removeItem(k))
  tabUserId = null
}

export function takeSwitchNotice() {
  try {
    const c = JSON.parse(sessionStorage.getItem(NOTICE) || 'null')
    sessionStorage.removeItem(NOTICE)
    return c
  } catch { return null }
}

const post = (path, body, token) =>
  axios.post(API + path, body, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined).then(r => r.data)

/** Load the app again in the saved company, on `to`, with the "Switched to X" line. */
export function openApp(company, to = '/dashboard') {
  sessionStorage.setItem(NOTICE, JSON.stringify({ name: company?.name, logo_url: company?.logo_url || null }))
  allowLeaving()
  window.location.assign(to)
}

export async function switchCompany(companyId, to) {
  const { default: api } = await import('./api')         // through api: an expired pass is renewed first
  const data = (await api.post('/auth/switch', { company_id: companyId })).data
  saveSession(data)
  openApp(data.company, to)
}

/** Another tab switched away while this page has typed work: take the sign-in back, page untouched. */
export async function takeBack(companyId) {
  saveSession(await post('/auth/switch', { company_id: companyId }, getToken()))
}

/** The "confirm it is you" step. pending = the paper from a sign-in where no company is open yet. */
export async function confirmCall(path, body = {}, pending = null) {
  if (pending) return post('/auth/confirm' + path, { ...body, pending })
  const { default: api } = await import('./api')
  return (await api.post('/auth/confirm' + path, body)).data
}

/** A pass for another company without opening it (kept photos go up to the company they are from). */
export async function passFor(companyId) {
  const { default: api } = await import('./api')
  return (await api.post('/auth/switch', { company_id: companyId, background: true })).data.token
}

/** Removed from the company this tab was in: go on in another company of the same person, if any. */
export async function recover() {
  const refresh_token = localStorage.getItem('up_refresh_token')
  if (!refresh_token) return false
  try {
    const data = await post('/auth/recover', { refresh_token })
    saveSession(data)
    openApp(data.company)
    return true
  } catch { return false }
}
