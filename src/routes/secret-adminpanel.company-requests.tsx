import { createFileRoute } from '@tanstack/react-router'
import { generateMeta } from '../lib/seo'
import { AdminCompanyRequestsSection } from '../components/admin/AdminCompanyRequestsSection'

export const Route = createFileRoute('/secret-adminpanel/company-requests')({
  head: () =>
    generateMeta({
      title: 'Article Studios — Admin Panel',
      noindex: true,
    }),
  component: AdminCompanyRequestsSection,
})
