export type AdminSectionKey =
  | 'works'
  | 'users'
  | 'promotions'
  | 'mailer'
  | 'inspectlet'
  | 'indexing'
  | 'contests'
  | 'company-requests'

export const ADMIN_SECTION_ROUTES: Record<
  AdminSectionKey,
  | '/secret-adminpanel/works'
  | '/secret-adminpanel/users'
  | '/secret-adminpanel/promotions'
  | '/secret-adminpanel/mailer'
  | '/secret-adminpanel/inspectlet'
  | '/secret-adminpanel/indexing'
  | '/secret-adminpanel/contests'
  | '/secret-adminpanel/company-requests'
> = {
  works: '/secret-adminpanel/works',
  users: '/secret-adminpanel/users',
  promotions: '/secret-adminpanel/promotions',
  mailer: '/secret-adminpanel/mailer',
  inspectlet: '/secret-adminpanel/inspectlet',
  indexing: '/secret-adminpanel/indexing',
  contests: '/secret-adminpanel/contests',
  'company-requests': '/secret-adminpanel/company-requests',
}

export function resolveAdminSectionFromPathname(pathname: string): AdminSectionKey {
  const clean = (pathname || '').replace(/\/+$/, '')
  if (clean.endsWith('/users')) return 'users'
  if (clean.endsWith('/promotions')) return 'promotions'
  if (clean.endsWith('/mailer')) return 'mailer'
  if (clean.endsWith('/inspectlet')) return 'inspectlet'
  if (clean.endsWith('/indexing')) return 'indexing'
  if (clean.endsWith('/contests')) return 'contests'
  if (clean.endsWith('/company-requests')) return 'company-requests'
  return 'works'
}
