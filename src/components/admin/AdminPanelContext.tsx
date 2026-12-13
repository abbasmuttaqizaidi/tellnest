import { createContext, useContext } from 'react'

export interface AdminPanelContextValue {
  [key: string]: any
}

const AdminPanelContext = createContext<AdminPanelContextValue | null>(null)

export function AdminPanelProvider({
  value,
  children,
}: {
  value: AdminPanelContextValue
  children: React.ReactNode
}) {
  return <AdminPanelContext.Provider value={value}>{children}</AdminPanelContext.Provider>
}

export function useAdminPanel(): AdminPanelContextValue {
  const ctx = useContext(AdminPanelContext)
  if (!ctx) {
    throw new Error('useAdminPanel must be used within AdminPanelProvider')
  }
  return ctx
}
