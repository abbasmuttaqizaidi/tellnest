import { createFileRoute } from '@tanstack/react-router'
import { generateMeta } from '../lib/seo'
import { AdminContestsSection } from '../components/admin/AdminContestsSection'

export const Route = createFileRoute('/secret-adminpanel/contests')({
  head: () =>
    generateMeta({
      title: 'Monthly Contests — Admin Panel',
      noindex: true,
    }),
  component: AdminContestsSection,
})
