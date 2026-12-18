import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { Shell } from './layout/shell'
import { DashboardPage } from './pages/dashboard'
import { IntegrationsPage } from './pages/integrations'
import { InventoryPage } from './pages/inventory'
import { PurchasesPage } from './pages/purchases'
import { SalesPage } from './pages/sales'
import './index.css'

const router = createBrowserRouter([
  {
    path: '/',
    element: <Shell />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'sales', element: <SalesPage /> },
      { path: 'purchases', element: <PurchasesPage /> },
      { path: 'inventory', element: <InventoryPage /> },
      { path: 'integrations', element: <IntegrationsPage /> },
    ],
  },
])

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
})

const root = document.querySelector('#root')
if (!root) throw new Error('Нет корневого элемента')

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
