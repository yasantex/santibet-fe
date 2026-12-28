import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { BrowserRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PersistGate } from 'redux-persist/integration/react'
import { Provider } from 'react-redux'
import { persistor, store } from './redux/store.ts'
import { CookiesProvider } from 'react-cookie'
import { NotificationStreamProvider } from './data_layer/notificationStream.tsx'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: 5000 * 100,
      // Moving between pages reuses data this fresh instead of asking again.
      // Signed-in calls (useSantiBetQuery) default to 0: always re-read.
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      refetchIntervalInBackground: false,
    },
    mutations: {
      retry: 0,
    },
  },
})

// index.html (and the per-route copies written at build) carry static SEO
// tags for crawlers that don't run JavaScript. React renders its own from
// here on, so drop these or the browser would keep using the first <title>.
document.querySelectorAll('[data-static-seo]').forEach((el) => el.remove())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={store}>
      <PersistGate loading={null} persistor={persistor}>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <CookiesProvider>
              <NotificationStreamProvider>
                <App />
              </NotificationStreamProvider>
            </CookiesProvider>
          </BrowserRouter>
        </QueryClientProvider>
      </PersistGate>
    </Provider>{' '}
  </StrictMode>,
)
