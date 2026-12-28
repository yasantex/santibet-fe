import {
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
} from '@tanstack/react-query'
import {
  type UseQueryOptions,
  useMutation,
  type UseMutationOptions,
  type QueryKey,
  type MutationFunction,
  type MutationKey,
} from '@tanstack/react-query'
import axios from 'axios'
import type { AxiosRequestConfig } from 'axios'
import { Cookies, useCookies } from 'react-cookie'
import { store } from '../redux/store'
import { clearUser } from '../redux/userSlice'
import { setSuspended } from '../redux/accountStatusSlice'
import {
  ACCOUNT_SUSPENDED_CODE,
  ACCOUNT_SUSPENDED_MESSAGE,
} from '../utils/constants'
import { showSuspendedToast } from '../utils/toastUtils'
import { deviceFingerprintHeaders } from '../utils/deviceFingerprint'

export type QueryParams = Record<
  string,
  string | number | boolean | null | undefined
>

type Truthy<T> = T extends false | '' | 0 | null | undefined ? never : T

interface InfiniteQueryProps<TData> {
  path: string
  headers?: Record<string, string>
  enabled?: boolean
  queryKey?: QueryKey
  params?: QueryParams
  responseType?: 'json' | 'blob' | 'document' | 'formdata' | 'stream' | 'text'
  getNextPageParam: (lastPage: TData) => string | undefined
  /** Turns a page param into query params; default `{ cursor: pageParam }`. */
  pageParamToParams?: (pageParam: string | undefined) => QueryParams
  /** Refetch the loaded pages on this timer (ms). Off by default. */
  refetchInterval?: number | false
}

interface QueryProps<TData> {
  path: string
  headers?: Record<string, string>
  enabled?: boolean
  queryOptions?: Omit<
    UseQueryOptions<TData, Error, TData>,
    'queryKey' | 'queryFn'
  >
  queryKey?: QueryKey
  params?: QueryParams
  onSuccess?: (data: TData) => void
  responseType?: 'json' | 'blob' | 'document' | 'formdata' | 'stream' | 'text'
}

interface MutationProps<TData, TVariables> {
  path: string
  method?: HttpMethod
  headers?: Record<string, string>
  mutationOptions?: Omit<
    UseMutationOptions<TData, Error, TVariables, unknown>,
    'mutationFn'
  >
  mutationFn?: MutationFunction<TData, TVariables> | undefined
  params?: QueryParams
  mutationKey?: MutationKey
  responseType?: 'json' | 'blob' | 'document' | 'formdata' | 'stream' | 'text'
}

type HttpMethod = 'POST' | 'PUT' | 'DELETE' | 'PATCH'

/**
 * Returns the queryKey for a react-query request. The key is obtained by splitting the url into fragments
 * @param url - API endpoint
 * @param params - optional query parameters
 * @returns array - queryKey
 */
export const getReactQueryKey = (url: string, params?: QueryParams) => {
  return [...url.split('/').filter((fragment) => fragment), params || {}]
}
export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_APP_API_BASE_URL || '',
  timeout: 180000,
})
apiClient.defaults.withCredentials = true

// "Once per person" checks for bonuses (and partner self-referral) rest on the
// device ID, so every sign-in/sign-up and deposit call carries it.
const FINGERPRINTED_PATHS = ['/auth/', '/wallet/deposits']

apiClient.interceptors.request.use((config) => {
  const path = config.url ?? ''
  if (FINGERPRINTED_PATHS.some((prefix) => path.startsWith(prefix))) {
    const headers = deviceFingerprintHeaders()
    Object.entries(headers).forEach(([key, value]) => {
      config.headers.set(key, value)
    })
  }
  return config
})

const COOKIE_OPTIONS = {
  path: '/',
  sameSite: 'lax' as const,
  secure: import.meta.env.PROD,
  maxAge: 60 * 60 * 24 * 7,
}

type RefreshTokenResponse = {
  accessToken: string
  refreshToken?: string
  expiresIn: number
}

let refreshRequest: Promise<RefreshTokenResponse> | undefined

const refreshAuthToken = async () => {
  if (refreshRequest) {
    return refreshRequest
  }

  const refreshToken = new Cookies().get('sb_rt')

  refreshRequest = apiClient
    .post('/auth/refresh', refreshToken ? { refreshToken } : {}, {
      withCredentials: true,
    })
    .then((response) => response.data as RefreshTokenResponse)
    .finally(() => {
      refreshRequest = undefined
    })

  return refreshRequest
}

const persistRefreshedTokens = (tokens: RefreshTokenResponse) => {
  const cookies = new Cookies()
  cookies.set('token', tokens.accessToken, COOKIE_OPTIONS)

  if (tokens.refreshToken) {
    cookies.set('sb_rt', tokens.refreshToken, COOKIE_OPTIONS)
  }
}

const clearAuthenticatedSession = () => {
  const cookies = new Cookies()
  const removeOptions = {
    path: '/',
    sameSite: 'lax' as const,
    secure: import.meta.env.PROD,
  }

  // clearUser() resets the in-memory user slice; redux-persist re-persists
  // that on the next state change. `persistor.purge()` would instead wipe
  // the *entire* persisted store (favorites, saved categories, etc.) since
  // there's no per-slice persist config here — this only needs to clear
  // the session, not every other locally-saved preference. User before
  // cookies: "saved user, no token" is what triggers a session restore.
  store.dispatch(clearUser())
  cookies.remove('token', removeOptions)
  cookies.remove('sb_rt', removeOptions)
}

const isSessionRevokedError = (error: unknown) =>
  axios.isAxiosError(error) && error.response?.data?.code === 'SESSION_REVOKED'

/** The server turned the refresh token down (expired, revoked, missing) —
 *  as opposed to a network blip or 5xx, where the session may still be good. */
const isRefreshRejected = (error: unknown) =>
  isSessionRevokedError(error) ||
  (axios.isAxiosError(error) &&
    // Suspension is read-only, not signed out (see the interceptor below).
    !isAccountSuspendedError(error) &&
    [400, 401, 403].includes(error.response?.status ?? 0))

export type RestoreResult = 'restored' | 'signed-out' | 'unreachable'

/**
 * Gets a fresh access token from the refresh token. Used when the access
 * token cookie is gone or about to expire while the user is still saved —
 * e.g. a phone tab left open for a while, or Safari clearing script-set
 * cookies early. A rejected refresh signs the user out cleanly, so the app is
 * never left half signed in.
 */
export const restoreSession = async (): Promise<RestoreResult> => {
  try {
    const tokens = await refreshAuthToken()
    if (!tokens?.accessToken) {
      clearAuthenticatedSession()
      return 'signed-out'
    }
    persistRefreshedTokens(tokens)
    return 'restored'
  } catch (error) {
    if (isRefreshRejected(error)) {
      clearAuthenticatedSession()
      return 'signed-out'
    }
    return 'unreachable'
  }
}

const isAccountSuspendedError = (error: unknown) =>
  axios.isAxiosError(error) &&
  error.response?.status === 403 &&
  error.response?.data?.code === ACCOUNT_SUSPENDED_CODE

// Session endpoints stay allowed for suspended accounts, so their success
// says nothing about whether the account can write again.
const SESSION_PATHS = [
  '/auth/login',
  '/auth/logout',
  '/auth/refresh',
  '/auth/passkeys/login',
]

// Sign-in calls answer 401 for bad credentials, not an expired session, so
// they must not trigger a token refresh (which would also hide their `code`).
const NO_REFRESH_PATHS = [
  '/auth/refresh',
  '/auth/login',
  '/auth/passkeys/login',
]

const isAllowedWhileSuspended = (config: AxiosRequestConfig) =>
  !config.method ||
  ['get', 'head', 'options'].includes(config.method.toLowerCase()) ||
  SESSION_PATHS.some((path) => config.url?.startsWith(path))

apiClient.interceptors.response.use(
  (response) => {
    // A write went through, so the account is no longer suspended.
    if (
      !isAllowedWhileSuspended(response.config) &&
      store.getState().accountStatus.suspended
    ) {
      store.dispatch(setSuspended(false))
    }
    return response
  },
  async (error) => {
    // Suspension is intentional and read-only, not an auth failure: keep the
    // session, flag the app as read-only and show a clear message. The
    // server's message is replaced with ours so any screen that surfaces
    // `error.response.data.message` shows the same text (and toast dedupes).
    if (isAccountSuspendedError(error)) {
      store.dispatch(setSuspended(true))
      error.response.data.message = ACCOUNT_SUSPENDED_MESSAGE
      showSuspendedToast()
      return Promise.reject(error)
    }

    const originalRequest = error.config as AxiosRequestConfig & {
      _retry?: boolean
    }

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !NO_REFRESH_PATHS.some((path) => originalRequest.url?.startsWith(path))
    ) {
      originalRequest._retry = true
      try {
        const refreshData = await refreshAuthToken()
        if (refreshData?.accessToken) {
          persistRefreshedTokens(refreshData)

          originalRequest.headers = {
            ...originalRequest.headers,
            Authorization: `Bearer ${refreshData.accessToken}`,
          }

          return apiClient(originalRequest)
        }
      } catch (refreshError) {
        // Any rejected refresh ends the session; only network/5xx failures
        // keep it, since the refresh token may still be good.
        if (isRefreshRejected(refreshError)) {
          clearAuthenticatedSession()
        }
        return Promise.reject(refreshError)
      }
    }

    return Promise.reject(error)
  },
)

/**
 * Helper function to append query params to URL.
 */
const buildQueryParams = <T extends Record<string, unknown>>(
  params: T = {} as T,
): string => {
  const filteredParams = Object.fromEntries(
    Object.entries(params).filter(([, value]) => Boolean(value)),
  ) as Record<keyof T, Truthy<T[keyof T]>>

  const queryString = new URLSearchParams(
    filteredParams as Record<string, string>,
  ).toString()
  return queryString ? `?${queryString}` : ''
}

export const useSantiBetQuery = <TData = unknown>({
  path,
  headers = {},
  queryOptions,
  enabled,
  queryKey,
  params = {},
  onSuccess,
  responseType = 'json',
}: QueryProps<TData>) => {
  const [cookies] = useCookies(['token'])

  const _headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(cookies?.token ? { Authorization: `Bearer ${cookies.token}` } : {}),
    ...headers,
    // api_token: cookies?.aToken || '',
  }
  const url = `${path}${buildQueryParams(params)}`
  const fetchData = async () => {
    const config: AxiosRequestConfig = {
      url,
      method: 'GET',
      headers: _headers,
      responseType: responseType || 'json',
    }
    const response = await apiClient.request<TData>(config)
    return response.data
  }

  const queryResult = useQuery<TData, Error>({
    queryKey: queryKey || [path, params],
    queryFn: fetchData,
    // Balances, bets and the like are re-read whenever a screen opens.
    staleTime: 0,
    ...(queryOptions || {}),
    enabled: !!cookies?.token && enabled,
  })

  // onSuccess callback have been deprecated in the react-query v5 that we are using, let's manually create it, If onSuccess handler is provided, invoke it when the query succeeds
  if (queryResult.isSuccess && onSuccess) {
    onSuccess(queryResult.data!)
  }

  return queryResult
}

export const useSantiBetMutation = <TData = unknown, TVariables = unknown>({
  path,
  method = 'POST',
  headers = {},
  mutationOptions,
  mutationFn,
  params = {},
  responseType = 'json',
  mutationKey,
}: MutationProps<TData, TVariables>) => {
  const [cookies] = useCookies(['token'])
  const _headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(cookies?.token ? { Authorization: `Bearer ${cookies.token}` } : {}),
    ...headers,
  }
  const url = `${path}${buildQueryParams(params)}`
  const sendData = async (variables: TVariables) => {
    const config: AxiosRequestConfig = {
      url,
      method,
      headers: _headers,
      data: variables,
      responseType: responseType || 'json',
      withCredentials: true,
    }
    const response = await apiClient.request<TData>(config)
    return response.data
  }

  return useMutation<TData, Error, TVariables>({
    mutationKey: mutationKey || getReactQueryKey(path, params),
    mutationFn: mutationFn || sendData,
    ...mutationOptions,
  })
}

export const useSantiBetInfiniteQuery = <TData = unknown>({
  path,
  headers = {},
  enabled,
  queryKey,
  params = {},
  responseType = 'json',
  getNextPageParam,
  pageParamToParams = (pageParam) => ({ cursor: pageParam }),
  refetchInterval = false,
}: InfiniteQueryProps<TData>) => {
  const [cookies] = useCookies(['token'])

  const _headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(cookies?.token ? { Authorization: `Bearer ${cookies.token}` } : {}),
    ...headers,
  }

  const fetchData = async (context: { pageParam: string | undefined }) => {
    const url = `${path}${buildQueryParams({ ...params, ...pageParamToParams(context.pageParam) })}`
    const config: AxiosRequestConfig = {
      url,
      method: 'GET',
      headers: _headers,
      responseType: responseType || 'json',
    }
    const response = await apiClient.request<TData>(config)
    return response.data
  }

  return useInfiniteQuery<
    TData,
    Error,
    InfiniteData<TData, string | undefined>,
    QueryKey,
    string | undefined
  >({
    queryKey: queryKey || [path, params],
    queryFn: fetchData,
    initialPageParam: undefined,
    getNextPageParam,
    refetchInterval,
    staleTime: 0,
    enabled: !!cookies?.token && enabled,
  })
}
