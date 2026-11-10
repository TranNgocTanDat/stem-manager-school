import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'
const baseURL = import.meta.env.VITE_API_BASE_URL || 'https://api.ltgedu.id.vn/api'
// const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080/api'

const ACCESS = 'stem-manager.access-token'
const REFRESH = 'stem-manager.refresh-token'
export const api = axios.create({ baseURL, timeout: 20000 })
export const resultOf = <T,>(value: { result?: T } | T): T => value && typeof value === 'object' && 'result' in value ? (value as { result: T }).result : value as T
export const apiErrorMessage = (e: unknown) => { if (axios.isAxiosError(e)) { const d = e.response?.data as { message?: string; error?: string; detail?: string; title?: string } | string | undefined; return typeof d === 'string' ? d : d?.message ?? d?.detail ?? d?.error ?? d?.title ?? e.message } return e instanceof Error ? e.message : 'Có lỗi xảy ra.' }
export const saveTokens = (token: string, refresh: string) => { localStorage.setItem(ACCESS, token); localStorage.setItem(REFRESH, refresh) }
export const clearTokens = () => { localStorage.removeItem(ACCESS); localStorage.removeItem(REFRESH) }
api.interceptors.request.use((c: InternalAxiosRequestConfig) => { const t = localStorage.getItem(ACCESS); if (t) c.headers.Authorization = 'Bearer ' + t; return c })
let refreshing: Promise<string | null> | null = null
api.interceptors.response.use(r => r, async (e: AxiosError) => {
 const o = e.config as (InternalAxiosRequestConfig & { retried?: boolean }) | undefined
 if (e.response?.status !== 401 || !o || o.retried || o.url?.includes('/auth/')) return Promise.reject(e)
 const refresh = localStorage.getItem(REFRESH); if (!refresh) { clearTokens(); window.dispatchEvent(new Event('stem-api-logout')); return Promise.reject(e) } o.retried = true
 refreshing ??= axios.post(baseURL + '/auth/refresh', { refreshToken: refresh }).then(r => { const a = resultOf<{token:string;refreshToken:string}>(r.data); saveTokens(a.token,a.refreshToken); return a.token }).catch(() => { clearTokens(); window.dispatchEvent(new Event('stem-api-logout')); return null }).finally(() => { refreshing = null })
 const token = await refreshing; if (!token) return Promise.reject(e); o.headers.Authorization = 'Bearer ' + token; return api(o)
})
