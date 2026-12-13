import { createFileRoute } from '@tanstack/react-router'
import { generateMeta } from '../lib/seo'
import { AdminMailerSection } from '../components/admin/AdminMailerSection'

export const Route = createFileRoute('/secret-adminpanel/mailer')({
  head: () =>
    generateMeta({
      title: 'Direct Mailer — Admin Panel',
      noindex: true,
    }),
  component: AdminMailerSection,
})
