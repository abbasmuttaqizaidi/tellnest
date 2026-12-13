import { createFileRoute } from '@tanstack/react-router'
import { generateMeta } from '../lib/seo'
import { AdminIndexingSection } from '../components/admin/AdminIndexingSection'

export const Route = createFileRoute('/secret-adminpanel/indexing')({
  head: () =>
    generateMeta({
      title: 'SEO & IndexNow — Admin Panel',
      noindex: true,
    }),
  component: AdminIndexingSection,
})
