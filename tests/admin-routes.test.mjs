import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  ADMIN_SECTION_ROUTES,
  resolveAdminSectionFromPathname,
} from '../src/lib/adminRoutes.ts'

test('Admin Panel Sub-Routes: maps every admin pathname accurately and registers all routes in routeTree & Side Menu', () => {
  assert.equal(resolveAdminSectionFromPathname('/secret-adminpanel'), 'works')
  assert.equal(resolveAdminSectionFromPathname('/secret-adminpanel/'), 'works')
  assert.equal(resolveAdminSectionFromPathname('/secret-adminpanel/works'), 'works')
  assert.equal(resolveAdminSectionFromPathname('/secret-adminpanel/users'), 'users')
  assert.equal(resolveAdminSectionFromPathname('/secret-adminpanel/promotions'), 'promotions')
  assert.equal(resolveAdminSectionFromPathname('/secret-adminpanel/mailer'), 'mailer')
  assert.equal(resolveAdminSectionFromPathname('/secret-adminpanel/inspectlet'), 'inspectlet')
  assert.equal(resolveAdminSectionFromPathname('/secret-adminpanel/indexing'), 'indexing')
  assert.equal(resolveAdminSectionFromPathname('/secret-adminpanel/contests'), 'contests')
  assert.equal(resolveAdminSectionFromPathname('/secret-adminpanel/company-requests'), 'company-requests')

  const routeMappings = [
    { file: 'src/routes/secret-adminpanel.index.tsx', component: 'AdminWorksSection' },
    { file: 'src/routes/secret-adminpanel.works.tsx', component: 'AdminWorksSection' },
    { file: 'src/routes/secret-adminpanel.users.tsx', component: 'AdminUsersSection' },
    { file: 'src/routes/secret-adminpanel.promotions.tsx', component: 'AdminPromotionsSection' },
    { file: 'src/routes/secret-adminpanel.mailer.tsx', component: 'AdminMailerSection' },
    { file: 'src/routes/secret-adminpanel.inspectlet.tsx', component: 'AdminInspectletSection' },
    { file: 'src/routes/secret-adminpanel.indexing.tsx', component: 'AdminIndexingSection' },
    { file: 'src/routes/secret-adminpanel.contests.tsx', component: 'AdminContestsSection' },
    { file: 'src/routes/secret-adminpanel.company-requests.tsx', component: 'AdminCompanyRequestsSection' },
  ]
  for (const { file, component } of routeMappings) {
    assert.equal(fs.existsSync(path.resolve(file)), true, `Missing admin sub-route file: ${file}`)
    const routeSrc = fs.readFileSync(path.resolve(file), 'utf8')
    assert.ok(!routeSrc.includes('() => null'), `${file} must render a real component instead of a null placeholder`)
    assert.ok(routeSrc.includes(component), `${file} must wire ${component}`)
  }

  const sectionFiles = [
    'src/components/admin/AdminPanelContext.tsx',
    'src/components/admin/AdminWorksSection.tsx',
    'src/components/admin/AdminUsersSection.tsx',
    'src/components/admin/AdminPromotionsSection.tsx',
    'src/components/admin/AdminMailerSection.tsx',
    'src/components/admin/AdminInspectletSection.tsx',
    'src/components/admin/AdminIndexingSection.tsx',
    'src/components/admin/AdminContestsSection.tsx',
    'src/components/admin/AdminCompanyRequestsSection.tsx',
  ]
  for (const rel of sectionFiles) {
    assert.equal(fs.existsSync(path.resolve(rel)), true, `Missing admin section module: ${rel}`)
  }

  const routeTreeSrc = fs.readFileSync(path.resolve('src/routeTree.gen.ts'), 'utf8')
  for (const targetPath of Object.values(ADMIN_SECTION_ROUTES)) {
    assert.ok(routeTreeSrc.includes(targetPath), `routeTree.gen.ts must register ${targetPath}`)
  }

  const adminLayoutSrc = fs.readFileSync(path.resolve('src/routes/secret-adminpanel.tsx'), 'utf8')
  assert.ok(adminLayoutSrc.includes('<aside') && adminLayoutSrc.includes('aria-label="Admin panel navigation"'))
  assert.ok(adminLayoutSrc.includes('<AdminPanelProvider'), 'Admin layout must wrap <Outlet /> in <AdminPanelProvider>')
  assert.ok(adminLayoutSrc.includes('<Outlet />'), 'Admin layout must mount <Outlet /> for sub-routes')
  assert.ok(!adminLayoutSrc.includes("activeAdminSection === 'users' ?"), 'Admin layout must delegate section rendering via <Outlet /> instead of inline tab switching')
  assert.ok(!adminLayoutSrc.includes('SECTION NAVIGATION TABS'), 'Old horizontal tabs block should be replaced by Side Menu routes')
  const mailerSrc = fs.readFileSync(path.resolve('src/components/admin/AdminMailerSection.tsx'), 'utf8')
  assert.ok(
    adminLayoutSrc.includes("useState('shreya.roy@hatchpen.com')") &&
      !adminLayoutSrc.includes('zaidi.yam5@gmail.com') &&
      !mailerSrc.includes('zaidi.yam5@gmail.com'),
    'Admin Mailer must default Reply-To to shreya.roy@hatchpen.com instead of personal Gmail'
  )
})
