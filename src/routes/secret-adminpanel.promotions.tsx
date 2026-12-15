import { createFileRoute } from '@tanstack/react-router'
import { AdminPromotionsSection } from '../components/admin/AdminPromotionsSection'

export const Route = createFileRoute('/secret-adminpanel/promotions')({
  component: AdminPromotionsSection,
})
