import { createFileRoute } from '@tanstack/react-router'
import { generateMeta } from '../lib/seo'
import { AdminUsersSection } from '../components/admin/AdminUsersSection'

export const Route = createFileRoute('/secret-adminpanel/users')({
  head: () =>
    generateMeta({
      title: 'Users & Accounts — Admin Panel',
      noindex: true,
    }),
  component: AdminUsersSection,
})
