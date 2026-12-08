# Google OAuth & Google One Tap Integration Guide — The Relay

This document explains **Google One Tap**, how it differs from The Relay's current **Google OAuth (`oauth_google`) redirect flow**, why the **`Error 400: invalid_request — Missing required parameter: client_id`** error occurs in production, and how to configure **Google Cloud Console** and **Clerk Production** (plus how to enable `<GoogleOneTap />` cleanly if needed in the future).

---

## 1. What Is Google One Tap?

**Google One Tap** is Google Identity Services' floating browser prompt (usually displayed in the top-right corner on desktop or as a bottom sheet on mobile) that lets signed-in Google Chrome/Android/browser users authenticate with **one tap** (*"Continue as [Name]"*) **without clicking a sign-in button or leaving the current page**.

### Standard Google OAuth Redirect vs. Google One Tap

| Aspect | Standard Google OAuth (`oauth_google`) *(Currently Active)* | Google One Tap (`google_one_tap`) *(Optional / Not Active)* |
| :--- | :--- | :--- |
| **User Trigger** | User clicks **"Continue with Google"** inside `<SignUp />`, `<SignIn />`, or an auth modal. | Browser automatically displays a compact prompt on page load (if the user has an active Google browser session and hasn't dismissed it recently). |
| **UX Flow** | Full-page redirect to `accounts.google.com` -> `https://clerk.usetherelay.com/v1/oauth_callback` -> app callback route (`/sso-callback` or `/signup/sso-callback`) -> `/auth/callback`. | In-page iframe / browser **FedCM** credential prompt; no full-page departure before selecting an account. |
| **Clerk Component / API** | `<SignUp />`, `<SignIn />`, or `authResource.authenticateWithRedirect({ strategy: "oauth_google" })`. | `<GoogleOneTap />` (re-exported from `@clerk/tanstack-react-start` via `@clerk/react`), or `clerk.openGoogleOneTap()` / `clerk.authenticateWithGoogleOneTap()`. |
| **Key Google Console Requirement** | **Authorised redirect URIs** is strictly required (`https://clerk.usetherelay.com/v1/oauth_callback`); **Authorised JavaScript origins** should contain your primary domain (`https://www.usetherelay.com`). | **Authorised JavaScript origins** is **strictly mandatory** because Google's `gsi/client` SDK validates the page origin hosting the One Tap prompt / FedCM request. |

---

## 2. Current Implementation in The Relay Codebase

At present, `<GoogleOneTap />` is **not** rendered anywhere in `src/`. Authentication uses Clerk's standard redirect OAuth and email/password flows:

1. **Root Clerk Provider** ([`src/routes/__root.tsx`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/routes/__root.tsx#L433-L448))
   - Configures `<ClerkProvider>` with `signInUrl="/login"`, `signUpUrl="/signup"`, `signInFallbackRedirectUrl="/auth/callback"`, and `signUpFallbackRedirectUrl="/auth/callback"`.
2. **Standard Auth Pages**
   - Sign Up: [`src/routes/signup.tsx`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/routes/signup.tsx#L281-L290) renders Clerk's `<SignUp routing="path" path="/signup" ... />` (with `/signup_/$` catch-all in [`src/routes/signup_.$.tsx`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/routes/signup_.$.tsx)).
   - Sign In: [`src/routes/login.tsx`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/routes/login.tsx#L225-L233) renders Clerk's `<SignIn routing="path" path="/login" ... />` (with `/login_/$` catch-all).
3. **Insights Modal Google Auth Triggers**
   - [`src/components/insights/InsightsPublicAuthPromptModal.tsx`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/components/insights/InsightsPublicAuthPromptModal.tsx#L136-L143)
   - [`src/components/insights/CommunityContributorAuthModal.tsx`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/components/insights/CommunityContributorAuthModal.tsx#L240-L247)
   - Both call `authResource.authenticateWithRedirect({ strategy: "oauth_google", redirectUrl: "/sso-callback", redirectUrlComplete: returnUrl, continueSignUp: true, continueSignIn: true })`.
4. **SSO & Post-Auth Callback Routes**
   - [`src/routes/sso-callback.tsx`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/routes/sso-callback.tsx)
   - [`src/routes/signup_.sso-callback.tsx`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/routes/signup_.sso-callback.tsx)
   - [`src/routes/login_.sso-callback.tsx`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/routes/login_.sso-callback.tsx)
   - All hand off via `<AuthenticateWithRedirectCallback />` to [`/auth/callback`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/routes/auth.callback.tsx), which routes new users to `/get-started` -> `/onboarding` or `/insights`.

---

## 3. Why Production Fails With `Missing required parameter: client_id`

When attempting to sign up with Google directly against production (`https://www.usetherelay.com`), Google shows:

```text
Access Blocked: Authorization Error
Missing required parameter: client_id
Error 400: invalid_request
```

### Root Cause
1. **Development vs. Production Clerk Instances**:
   - **Local Development** (`.env`) uses `pk_test_Y2FwaXRhbC10dW5hLTIyLmNsZXJrLmFjY291bnRzLmRldiQ` (`capital-tuna-22.clerk.accounts.dev`). Clerk automatically injects shared Clerk development Google OAuth credentials in dev.
   - **Production** (`https://www.usetherelay.com`) uses `pk_live_Y2xlcmsudXNldGhlcmVsYXkuY29tJA` (`clerk.usetherelay.com`, `instance_environment_type: "production"`). **Clerk never supplies shared OAuth credentials in production.**
2. **Missing Custom Google Credentials in Clerk Production**:
   - In `https://clerk.usetherelay.com/v1/environment`, `user_settings.social.oauth_google.enabled` is `true`, so Clerk renders the Google button.
   - If **"Use custom credentials"** is OFF (or the Google **Client ID** field is blank) inside **Clerk Dashboard -> Production -> SSO connections -> Google**, Clerk redirects the user to Google's authorization URL without a `client_id` parameter, causing Google to return `Error 400: invalid_request` / `Missing required parameter: client_id`.
   - *(Note: This affects any client hitting production — mobile or desktop — not just mobile browsers.)*

---

## 4. Production Setup Guide: Google Cloud Console + Clerk Dashboard

### Step 1: Open Clerk Production Google SSO Settings
1. Log into the [Clerk Dashboard](https://dashboard.clerk.com/) and switch the environment dropdown at the top to **Production** (`usetherelay.com` / `clerk.usetherelay.com`).
2. Navigate to **Configure -> SSO connections** -> **Google** (or click **Add connection -> Google** if not added).
3. Ensure **Enable for sign-up and sign-in** is **ON**.
4. Toggle **Use custom credentials** to **ON**.
5. Copy the **Authorized Redirect URI** shown in that modal (for custom domain `clerk.usetherelay.com`, this is typically `https://clerk.usetherelay.com/v1/oauth_callback` — always copy the exact string shown in your Clerk Dashboard).

### Step 2: Create / Configure OAuth 2.0 Client in Google Cloud Console
1. Open [Google Cloud Console](https://console.cloud.google.com/) and select your project.
2. Go to **APIs & Services -> Credentials -> Create Credentials -> OAuth client ID** (or edit an existing Web client).
3. Choose **Application type**: `Web application`.
4. Fill in **Authorised JavaScript origins** (scheme + host only, **no trailing `/` and no path**):
   - **Minimum required single origin** (apex `https://usetherelay.com` returns `308` redirect to `www`):
     ```text
     https://www.usetherelay.com
     ```
   - *(Optional additional origins via **+ ADD URI**, one per input box, if you later enable Google One Tap across Clerk Account Portal or apex domain)*:
     ```text
     https://usetherelay.com
     https://clerk.usetherelay.com
     https://accounts.usetherelay.com
     ```
5. Fill in **Authorised redirect URIs**:
   - Paste the exact URI copied from Clerk Dashboard in Step 1:
     ```text
     https://clerk.usetherelay.com/v1/oauth_callback
     ```
6. Click **Create** / **Save** and copy the generated **Client ID** and **Client Secret**.

### Step 3: Save Credentials in Clerk Production Dashboard
1. Paste the Google **Client ID** and **Client Secret** (verify there are no leading/trailing spaces) into **Clerk Dashboard -> Production -> SSO connections -> Google**.
2. Keep **Use custom credentials** toggled **ON** and click **Save**.

### Step 4: Publish Google OAuth Consent Screen & Verify Legal Links
1. In **Google Cloud Console -> Google Auth platform -> Branding / Audience** (formerly **OAuth consent screen**):
   - **Application home page**: `https://www.usetherelay.com`
   - **Privacy policy link**: `https://www.usetherelay.com/privacy` *(handled by [`src/routes/privacy.tsx`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/routes/privacy.tsx), currently returning `HTTP 200`)*
   - **Terms of service link**: `https://www.usetherelay.com/terms` *(handled by [`src/routes/terms.tsx`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/routes/terms.tsx), currently returning `HTTP 200`)*
   - **Authorized domains**: `usetherelay.com`
2. Ensure **Publishing status** is set to **In production** (if left in *Testing*, only manually listed Google test users can authenticate).
3. **Codebase Note on Legal Links**: While `/privacy` and `/terms` routes already exist and serve `HTTP 200`, the landing page footer ([`src/routes/index.tsx`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/routes/index.tsx#L3375-L3433)), [`STATIC_CANONICAL_ROUTES`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/lib/sitemap.server.ts#L4-L26), and [`PUBLIC_STATIC_ROUTES`](file:///Users/syedabbasmuttaqizaidi/Desktop/development/bulyam-web-studio/bws-apps/the-relay/ui/src/lib/public-routes.ts#L7-L11) do not yet include explicit links/entries for `/privacy` and `/terms`. Google app verification reviewers typically check that Privacy Policy & Terms links are visible on the homepage footer.

---

## 5. Google One Tap App Integration (All Routes)

The app renders Clerk's **Google One Tap** prompt globally across all routes (excluding `/sso-callback` and `/onboarding`) for confirmed signed-out visitors, hidden whenever an auth or write modal (`isAuthModalOpen` / `isPublicWriteModalOpen`) is active or an OAuth/client session is already in progress. Successful sign-in and sign-up route through `/sso-callback`, which resolves DB onboarding, reader-gate return URLs, and company studio context cleanly.

The implementation lives in [`src/components/GoogleOneTapPrompt.tsx`](./src/components/GoogleOneTapPrompt.tsx) (backed by [`src/lib/googleOneTap.ts`](./src/lib/googleOneTap.ts)) and is lazy-mounted via `React.lazy` inside `<Suspense>` in [`src/routes/__root.tsx`](./src/routes/__root.tsx) whenever `CLERK_PUBLISHABLE_KEY` is configured and `!rootData?.isAuthenticated`.

### Available Props (Verified in Installed `@clerk/shared` Types)
From `GoogleOneTapProps`:
- `signInForceRedirectUrl?: string | null`
- `signUpForceRedirectUrl?: string | null`
- `cancelOnTapOutside?: boolean` (default: `true`) — dismisses prompt when clicking outside.
- `itpSupport?: boolean` (default: `true`) — upgraded UX on Safari/ITP browsers.
- `fedCmSupport?: boolean` (default: `true`) — uses browser Federated Credential Management API instead of third-party cookies.
- `appearance?: ClerkAppearanceTheme`

### Current Integration Pattern

```tsx
<GoogleOneTap
  signInForceRedirectUrl="/sso-callback"
  signUpForceRedirectUrl="/sso-callback"
  cancelOnTapOutside
  itpSupport
  fedCmSupport
/>
```

### Clerk Dashboard & Origin Checklist Before Production Use
1. **Google Cloud Console -> Authorised JavaScript origins** must include every browser origin rendering `<GoogleOneTap />` (for example, `https://hatchpen.com` and `https://www.hatchpen.com`; add `http://localhost:3000` only if testing locally with custom credentials).
2. **Clerk Dashboard -> SSO connections -> Google** must have Google enabled with custom credentials in Production (One Tap reuses the same Google Client ID configured on your Clerk Google connection).
3. Verify Content Security Policy (if any custom headers are added later) allows `https://accounts.google.com/gsi/client` script/iframe/connect sources and FedCM.

### Common Google One Tap Issues & Solutions
- **`gsi_client: Invalid client_id or unauthorized origin`**:
  - The current browser origin (`https://hatchpen.com`, `https://www.hatchpen.com`, or `http://localhost:3000`) is missing from **Authorised JavaScript origins** in Google Cloud Console, or Clerk Production is missing custom Google credentials.
- **Prompt Does Not Appear During Testing**:
  - User is already signed into Clerk on that browser.
  - User dismissed the One Tap prompt recently (Google's SDK enforces an exponential cooldown period per origin).
  - Browser blocks third-party sign-in / FedCM prompts or no Google account is signed into the browser profile.
  - **Fix for testing**: Test in an Incognito/Private window signed into a test Google account, or inspect browser DevTools console for `[GSI_LOGGER]` messages.

---

## 6. Post-Setup Verification Checklist (HatchPen Production)

1. Open `https://hatchpen.com` (and `/discover`, `/works/<slug>`, `/login`) in a mobile browser or desktop Incognito window signed into a Google account.
2. Confirm the Google One Tap prompt appears without `[GSI_LOGGER]` or `Error 400: Missing required parameter: client_id` console errors.
3. Complete sign-in with a **new** Google account and confirm redirect flow:
   - `/sso-callback` -> `/onboarding` -> returns to your original route (or `/`).
4. Sign out, test in a fresh Incognito window with an **existing** onboarded account, and confirm redirect flow:
   - `/sso-callback` -> returns directly to your original route (or `/`) without onboarding loops.
5. Verify One Tap stays hidden when already signed in, on `/sso-callback`, on `/onboarding`, and while `AuthModal` is open (e.g., on gated `/read/<work>/<chapter-2>`).
