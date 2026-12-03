import '@fontsource/roboto-mono/latin-400.css'
import '@fontsource/roboto-mono/latin-500.css'
import '@fontsource/roboto-mono/latin-700.css'
import '@fontsource/roboto-mono/latin-ext-400.css'
import '@fontsource/roboto-mono/latin-ext-500.css'
import '@fontsource/roboto-mono/latin-ext-700.css'
import { StrictMode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { createRoot } from 'react-dom/client'
import {
  bootstrapAuthSession,
  registerSessionExpiredNavigator,
} from './features/auth/auth-service'
import { routeTree } from './routeTree.gen'
import { createAppQueryClient } from './shared/api/query-client'
import { env } from './shared/config/env'
import './styles/globals.css'

const queryClient = createAppQueryClient()

const router = createRouter({
  routeTree,
  context: {
    queryClient,
  },
  defaultPreload: 'intent',
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

registerSessionExpiredNavigator((targetRedirect) => {
  void router.navigate({
    to: '/login',
    search: {
      redirect: targetRedirect,
      reason: 'session_expired',
    },
  })
})

async function enableMocking(): Promise<void> {
  if (!env.enableMsw || typeof window === 'undefined') {
    return
  }

  const { worker } = await import('./mocks/browser')
  await worker.start({
    serviceWorker: {
      url: '/mockServiceWorker.js',
    },
    onUnhandledRequest: 'bypass',
  })
}

async function bootstrap(): Promise<void> {
  await enableMocking()
  await bootstrapAuthSession(queryClient)

  const rootElement = document.getElementById('root')
  if (!rootElement) {
    throw new Error('Root element #root not found in document')
  }

  createRoot(rootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  )
}

void bootstrap()
