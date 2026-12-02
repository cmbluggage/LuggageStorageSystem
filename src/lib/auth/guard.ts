import { createClient } from '@/lib/supabase/server';
import { forbidden, unauthorized } from '@/lib/api/http';

/**
 * Route-handler authorization.
 *
 * `src/proxy.ts` guards the /staff and /admin *pages*, but middleware does
 * not protect API routes — anyone could previously POST to /api/time-slots
 * or /api/audit-log unauthenticated. Every mutating route now calls one of
 * these guards before touching the service-role client.
 */

export type StaffRole = 'staff' | 'superadmin';

export interface Actor {
  userId: string;
  email: string;
  role: StaffRole;
}

/** Resolve the signed-in portal user, or null when unauthenticated. */
export async function getActor(): Promise<Actor | null> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims as Record<string, unknown> | undefined;
    if (!claims) return null;

    const userId = (claims['sub'] as string | undefined) ?? '';
    const email = (claims['email'] as string | undefined) ?? '';
    if (!userId) return null;

    // The staff table is the access-control source of truth. This check
    // makes account deactivation effective immediately, even for existing
    // JWTs, and ignores user-editable JWT metadata for role assignment.
    const { data: profile, error } = await supabase
      .from('staff')
      .select('role, is_active')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !profile || !profile.is_active) return null;

    return { userId, email, role: profile.role };
  } catch {
    return null;
  }
}

/** Any portal user (staff or superadmin). Throws ApiError otherwise. */
export async function requireStaff(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) throw unauthorized('You must be signed in to the staff portal.');
  return actor;
}

/** SuperAdmin only — pricing, locations, settings, audit. */
export async function requireSuperAdmin(): Promise<Actor> {
  const actor = await requireStaff();
  if (actor.role !== 'superadmin') {
    throw forbidden('This action requires SuperAdmin access.');
  }
  return actor;
}
