import { createFileRoute } from '@tanstack/react-router'
import { generateMeta } from '../lib/seo'
import { AdminInspectletSection } from '../components/admin/AdminInspectletSection'

export const Route = createFileRoute('/secret-adminpanel/inspectlet')({
  head: () =>
    generateMeta({
      title: 'Inspectlet Controls — Admin Panel',
      noindex: true,
    }),
  component: AdminInspectletSection,
})
