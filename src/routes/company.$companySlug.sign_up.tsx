import { useEffect } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useUser } from '@clerk/react'
import { RouteHeader } from '../components/RouteHeader'
import { TellnestLoader } from '../components/TellnestLoader'
import { CompanyStudioAuthCard } from '../components/CompanyStudioAuthCard'
import { generateMeta } from '../lib/seo'
import { normalizeCompanySlug } from '../server/companyAccess'

export const Route = createFileRoute('/company/$companySlug/sign_up')({
  head: ({ params }) =>
    generateMeta({
      title: `Sign Up — ${params.companySlug} Article Studio`,
      description: 'Sign up with Google on HatchPen to join this Article Studio.',
      noindex: true,
    }),
  component: CompanyStudioSignUpRoute,
})

function CompanyStudioSignUpRoute() {
  const { companySlug } = Route.useParams()
  const normalizedSlug = normalizeCompanySlug(companySlug)
  const navigate = useNavigate()
  const { isLoaded, isSignedIn } = useUser()

  useEffect(() => {
    if (isLoaded && isSignedIn) {
      navigate({
        to: '/company/$companySlug',
        params: { companySlug: normalizedSlug },
        replace: true,
      })
    }
  }, [isLoaded, isSignedIn, navigate, normalizedSlug])

  if (!isLoaded || isSignedIn) {
    return <TellnestLoader variant="page" message="Redirecting to Article Studio..." />
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <RouteHeader title={`${normalizedSlug || 'Article Studio'} — Sign Up`} />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <CompanyStudioAuthCard
          rawSlug={normalizedSlug}
          originPath={`/company/${normalizedSlug}/sign_up`}
        />
      </div>
    </div>
  )
}
