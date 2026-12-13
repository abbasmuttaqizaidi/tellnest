import { createFileRoute } from '@tanstack/react-router'
import { generateMeta } from '../lib/seo'
import { AdminWorksSection } from '../components/admin/AdminWorksSection'

export const Route = createFileRoute('/secret-adminpanel/works')({
  head: () =>
    generateMeta({
      title: 'Works Directory — Admin Panel',
      noindex: true,
    }),
  component: AdminWorksSection,
})
