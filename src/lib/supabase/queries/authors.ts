import { supabase } from '../client.ts'
import { createAdminClient } from '../server.ts'
import type { Database } from '../types'

export type ProfileRow = Database['public']['Tables']['profiles']['Row']

/**
 * Get an author's public profile by their unique canonical username.
 * Strictly excludes private identifiers (Clerk user ID, private email, internal flags).
 */
export async function getPublicAuthor(username: string) {
  const normalizedUsername = username.toLowerCase().trim()

  const { data, error } = await supabase
    .from('profiles')
    .select(`
      id,
      username,
      display_name,
      bio,
      avatar_path,
      website_url,
      location,
      pronouns,
      preferences,
      is_verified,
      created_at,
      links:profile_links(platform, url, display_order)
    `)
    .eq('username', normalizedUsername)
    .eq('is_public', true)
    .eq('account_status', 'active')
    .single()

  if (error) {
    console.error(`[getPublicAuthor] Error fetching '${username}':`, error.message)
    return null
  }
  return data
}

/**
 * Get all published works by an author with pagination and card-specific projection.
 */
export async function getAuthorPublishedWorks(
  authorId: string,
  options?: { limit?: number; offset?: number }
) {
  const { limit = 20, offset = 0 } = options || {}
  const boundedLimit = Math.min(Math.max(1, limit), 50)

  const { data, error } = await supabase
    .from('works')
    .select(`
      id,
      title,
      slug,
      description,
      cover_image_path,
      status,
      word_count,
      chapter_count,
      reading_time_minutes,
      view_count,
      like_count,
      save_count,
      published_at,
      category:categories(id, name, slug)
    `)
    .eq('author_id', authorId)
    .eq('visibility', 'public')
    .eq('publication_status', 'published')
    .order('published_at', { ascending: false, nullsFirst: false })
    .range(offset, offset + boundedLimit - 1)

  if (error) {
    console.error(`[getAuthorPublishedWorks] Error fetching author ${authorId}:`, error.message)
    return []
  }
  return data
}

/**
 * Syncs a Clerk User into Hatchpen's `profiles` table.
 * Uses the Service Role client to ensure reliable synchronization during webhooks or login hooks.
 * Projects only safe identity fields.
 */
export async function syncClerkUserToProfile(params: {
  clerkUserId: string
  username: string
  displayName: string
  avatarUrl?: string | null
  bio?: string | null
  email?: string | null
  onboardingCompleted?: boolean
  signupSource?: 'reader_gate' | 'standard'
  preserveUnverifiedUsername?: boolean
  stage?: string | null
}) {
  const admin = createAdminClient()

  // 1. Check if user profile already exists
  const { data: existing } = await admin
    .from('profiles')
    .select('id, clerk_user_id, username, display_name, avatar_path, bio, is_public, account_status, onboarding_completed, is_username_verified, preferences, created_at')
    .eq('clerk_user_id', params.clerkUserId)
    .maybeSingle()

  if (existing) {
    const existingPrefs = (existing.preferences as Record<string, any>) || {}
    const isExistingReaderGate = existingPrefs.signup_source === 'reader_gate' && !existing.onboarding_completed

    // If profile row was created seconds ago by username reservation before ClerkSync ran, emit signup alert once
    const existingCreatedMs = existing.created_at ? new Date(existing.created_at).getTime() : 0
    const isRecentProfile = existingCreatedMs > 0 && Date.now() - existingCreatedMs < 30 * 60_000
    if (!existingPrefs.telegramSignupAlertSent && isRecentProfile) {
      try {
        const { notifyNewUserSignupTelegram } = await import('../../telegram.ts')
        const tgRes = await notifyNewUserSignupTelegram({
          clerkUserId: params.clerkUserId,
          displayName: existing.display_name || params.displayName,
          username: existing.username || params.username,
          email: params.email,
          signupSource: existingPrefs.signup_source || params.signupSource || 'standard',
          stage: params.stage || undefined,
        })
        if (tgRes.sent) {
          existingPrefs.telegramSignupAlertSent = true
          existingPrefs.telegramSignupAlertSentAt = new Date().toISOString()
          await admin
            .from('profiles')
            .update({ preferences: existingPrefs })
            .eq('id', existing.id)
          existing.preferences = existingPrefs
        }
      } catch (tgErr: any) {
        console.warn('[syncClerkUserToProfile] Non-blocking Telegram signup alert error:', tgErr?.message || tgErr)
      }
    }

    // If incoming signup source is reader_gate and profile has not completed onboarding, persist reader_gate into preferences
    if (params.signupSource === 'reader_gate' && !existing.onboarding_completed && existingPrefs.signup_source !== 'reader_gate') {
      const nextPrefs = {
        ...existingPrefs,
        signup_source: 'reader_gate',
        reader_gate_converted: false,
      }
      await admin
        .from('profiles')
        .update({
          preferences: nextPrefs,
          is_username_verified: false,
          onboarding_completed: false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id)
      existing.preferences = nextPrefs
      existing.is_username_verified = false
      existing.onboarding_completed = false
    }

    // Self-healing: If Clerk metadata or client knows onboarding is completed, but DB says false, heal DB record
    // Strictly preserve incomplete onboarding status for deferred reader_gate accounts
    if (params.onboardingCompleted && !existing.onboarding_completed && !isExistingReaderGate && params.signupSource !== 'reader_gate') {
      await admin
        .from('profiles')
        .update({ onboarding_completed: true, updated_at: new Date().toISOString() })
        .eq('id', existing.id)
      existing.onboarding_completed = true
    }

    // If the profile already exists, NEVER overwrite a custom/removed avatar or custom pen name!
    // Only backfill avatar_path if it was null/empty and NOT explicitly removed ('none')
    if (existing.avatar_path === null && params.avatarUrl) {
      const { data: updated } = await admin
        .from('profiles')
        .update({ avatar_path: params.avatarUrl })
        .eq('id', existing.id)
        .select('id, clerk_user_id, username, display_name, avatar_path, bio, is_public, account_status, onboarding_completed')
        .single()
      return { ...(updated || existing), isNewUser: false }
    }
    return { ...existing, isNewUser: false }
  }

  // 2. Initial insert for new user
  let candidateUsername =
    params.username
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_]/g, '') || `user_${params.clerkUserId.slice(0, 8)}`

  // Pre-check if this username is already claimed by a different user
  const { data: usernameOwner } = await admin
    .from('profiles')
    .select('id, clerk_user_id')
    .eq('username', candidateUsername)
    .maybeSingle()

  if (usernameOwner && usernameOwner.clerk_user_id !== params.clerkUserId) {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000)
    candidateUsername = `${candidateUsername.slice(0, 20)}_${randomSuffix}`
  }

  const isReaderGate = params.signupSource === 'reader_gate'

  const payload: Record<string, any> = {
    clerk_user_id: params.clerkUserId,
    username: candidateUsername,
    display_name: params.displayName,
    avatar_path: params.avatarUrl || null,
    is_public: true,
    account_status: 'active',
    onboarding_completed: isReaderGate ? false : Boolean(params.onboardingCompleted),
    is_username_verified: !isReaderGate,
    last_seen_at: new Date().toISOString(),
    preferences: {
      signup_source: params.signupSource || 'standard',
      reader_gate_converted: false,
    },
  }

  if (params.preserveUnverifiedUsername) {
    payload.onboarding_completed = false
    payload.is_username_verified = false
  }

  if (params.bio !== undefined) {
    payload.bio = params.bio
  }

  let { data, error } = await admin
    .from('profiles')
    .upsert(payload, { onConflict: 'clerk_user_id' })
    .select('id, clerk_user_id, username, display_name, avatar_path, bio, is_public, account_status')
    .single()

  // Concurrency safety: If a race condition caused a unique constraint violation on username
  if (
    error &&
    (error.code === '23505' ||
      error.message?.includes('duplicate key') ||
      error.message?.includes('profiles_username_key') ||
      error.message?.includes('unique'))
  ) {
    console.warn(`[syncClerkUserToProfile] Username collision on "${payload.username}", retrying with unique suffix...`)
    payload.username = `user_${params.clerkUserId.slice(-6)}_${Math.floor(100 + Math.random() * 900)}`
    const retry = await admin
      .from('profiles')
      .upsert(payload, { onConflict: 'clerk_user_id' })
      .select('id, clerk_user_id, username, display_name, avatar_path, bio, is_public, account_status')
      .single()

    data = retry.data
    error = retry.error
  }

  if (error) {
    console.error('[syncClerkUserToProfile] Error syncing Clerk user:', error.message)
    throw new Error(error.message)
  }

  if (data?.id) {
    try {
      const { notifyNewUserSignupTelegram } = await import('../../telegram.ts')
      const tgRes = await notifyNewUserSignupTelegram({
        clerkUserId: params.clerkUserId,
        displayName: data.display_name || params.displayName,
        username: data.username || candidateUsername,
        email: params.email,
        signupSource: params.signupSource || 'standard',
        stage: params.stage || undefined,
      })
      if (tgRes.sent) {
        await admin
          .from('profiles')
          .update({
            preferences: {
              ...payload.preferences,
              telegramSignupAlertSent: true,
              telegramSignupAlertSentAt: new Date().toISOString(),
            },
          })
          .eq('id', data.id)
      }
    } catch (tgErr: any) {
      console.warn('[syncClerkUserToProfile] Non-blocking Telegram signup alert error:', tgErr?.message || tgErr)
    }
  }

  return data ? { ...data, isNewUser: true } : data
}

/**
 * Updates an author's profile details in Supabase
 */
export async function updateAuthorProfile(clerkUserId: string, updates: {
  username?: string
  displayName?: string
  bio?: string | null
}) {
  const admin = createAdminClient()
  const payload: Record<string, any> = {
    updated_at: new Date().toISOString()
  }
  if (updates.username) payload.username = updates.username.toLowerCase().trim()
  if (updates.displayName) payload.display_name = updates.displayName
  if (updates.bio !== undefined) payload.bio = updates.bio

  const { data, error } = await admin
    .from('profiles')
    .update(payload)
    .eq('clerk_user_id', clerkUserId)
    .select('id, clerk_user_id, username, display_name, avatar_path, bio, is_public, account_status')
    .single()

  if (error) {
    console.error('[updateAuthorProfile] Error updating author profile:', error.message)
    throw new Error(error.message)
  }
  return data
}

/**
 * Get a user's full profile by their clerk_user_id.
 */
export async function getUserProfileByClerkId(clerkUserId: string) {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('profiles')
    .select(`
      id,
      clerk_user_id,
      username,
      display_name,
      bio,
      avatar_path,
      website_url,
      location,
      is_verified,
      is_username_verified,
      pronouns,
      gender,
      onboarding_completed,
      preferences,
      created_at,
      links:profile_links(platform, url, display_order)
    `)
    .eq('clerk_user_id', clerkUserId)
    .maybeSingle()

  if (error) {
    console.error('[getUserProfileByClerkId] Error:', error.message)
    return null
  }

  if (!data) return null

  // Fetch live dynamic stats, authored works, and saved library items from the database
  const [
    { count: followersCount },
    { count: followingCount },
    { count: savedWorksCount },
    { count: authoredWorksCount },
    { data: authoredWorks },
    { data: libraryRecords },
  ] = await Promise.all([
    admin.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', data.id),
    admin.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', data.id),
    admin.from('library_items').select('*', { count: 'exact', head: true }).eq('user_id', data.id),
    admin.from('works').select('*', { count: 'exact', head: true }).eq('author_id', data.id),
    admin
      .from('works')
      .select(`
        id,
        title,
        slug,
        description,
        cover_image_path,
        status,
        visibility,
        publication_status,
        chapter_count,
        word_count,
        reading_time_minutes,
        view_count,
        like_count,
        save_count,
        published_at,
        created_at,
        updated_at,
        category:categories(id, name, slug)
      `)
      .eq('author_id', data.id)
      .order('updated_at', { ascending: false }),
    admin
      .from('library_items')
      .select(`
        id,
        created_at,
        work:works(
          id,
          title,
          slug,
          description,
          cover_image_path,
          status,
          chapter_count,
          word_count,
          published_at,
          category:categories(id, name, slug),
          author:profiles!works_author_id_fkey(
            id,
            username,
            display_name,
            avatar_path
          )
        )
      `)
      .eq('user_id', data.id)
      .order('created_at', { ascending: false }),
  ])

  return {
    ...data,
    authoredWorks: authoredWorks ?? [],
    savedWorks: (libraryRecords ?? []).map((item: any) => item.work).filter(Boolean),
    stats: {
      followersCount: followersCount ?? 0,
      followingCount: followingCount ?? 0,
      savedWorksCount: savedWorksCount ?? 0,
      authoredWorksCount: authoredWorksCount ?? 0,
    },
  }
}
