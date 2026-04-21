/**
 * 后端 API 封装。所有请求走同源 `/api/*`(Vite proxy 到 backend:5175)。
 * 401 自动跳登录页;其他错误抛出带 code/message 的 Error。
 */

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
    this.name = 'ApiError'
  }
}

export interface ApiClient {
  get<T>(path: string, opts?: RequestOptions): Promise<T>
  post<T>(path: string, body?: unknown, opts?: RequestOptions): Promise<T>
  patch<T>(path: string, body?: unknown, opts?: RequestOptions): Promise<T>
  del<T>(path: string, opts?: RequestOptions): Promise<T>
}

interface RequestOptions {
  signal?: AbortSignal
  skipAuthRedirect?: boolean
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  opts: RequestOptions = {},
): Promise<T> {
  const res = await fetch(`/api${path.startsWith('/') ? path : `/${path}`}`, {
    method,
    credentials: 'include',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: opts.signal,
  })

  const text = await res.text()
  const data = text ? JSON.parse(text) : undefined

  if (!res.ok) {
    const err = data?.error ?? {}
    if (res.status === 401 && !opts.skipAuthRedirect) {
      // 自动跳登录 —— 除非明确 skip(例如 /api/auth/me 本身)
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.assign('/login')
      }
    }
    throw new ApiError(res.status, err.code ?? 'unknown', err.message ?? res.statusText)
  }

  return data as T
}

export const api: ApiClient = {
  get: (path, opts) => request('GET', path, undefined, opts),
  post: (path, body, opts) => request('POST', path, body, opts),
  patch: (path, body, opts) => request('PATCH', path, body, opts),
  del: (path, opts) => request('DELETE', path, undefined, opts),
}
