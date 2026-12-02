import { createAdminClient } from '@/lib/supabase/admin';
import { requireSuperAdmin } from '@/lib/auth/guard';
import { writeAudit } from '@/lib/audit';
import { conflict, fail, ok, serverError, NO_STORE } from '@/lib/api/http';
import { parseBody, createStaffUserSchema } from '@/lib/validation/schemas';

export const dynamic = 'force-dynamic';

/** GET /api/admin/users — list managed staff accounts. */
export async function GET() {
  try {
    await requireSuperAdmin();
    const supabase = createAdminClient();
    const [{ data: staff, error: staffError }, { data: auth, error: authError }] = await Promise.all([
      supabase.from('staff').select('user_id, role, full_name, is_active, created_at').order('created_at'),
      supabase.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);

    if (staffError || authError) {
      console.error('[admin.users.GET] failed:', staffError ?? authError);
      throw serverError('We could not load staff accounts.');
    }

    const usersById = new Map((auth.users ?? []).map((user) => [user.id, user]));
    return ok({
      users: (staff ?? []).map((profile) => ({
        id: profile.user_id,
        email: usersById.get(profile.user_id)?.email ?? '',
        fullName: profile.full_name,
        role: profile.role,
        active: profile.is_active,
        createdAt: profile.created_at,
      })),
    }, NO_STORE);
  } catch (err) {
    return fail(err, 'admin.users.GET');
  }
}

/** POST /api/admin/users — provision a staff-only account. */
export async function POST(req: Request) {
  try {
    const actor = await requireSuperAdmin();
    const input = await parseBody(req, createStaffUserSchema);
    const supabase = createAdminClient();
    const { data, error } = await supabase.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
      app_metadata: { role: 'staff' },
      user_metadata: { full_name: input.fullName, role: 'staff' },
    });

    if (error || !data.user) {
      if (error?.message.toLowerCase().includes('already')) {
        throw conflict('An account with that email already exists.');
      }
      console.error('[admin.users.POST] auth user creation failed:', error);
      throw serverError('We could not create this staff account.');
    }

    const userId = data.user.id;
    const { error: profileError } = await supabase.from('staff').insert({
      user_id: userId,
      role: 'staff',
      full_name: input.fullName,
      is_active: true,
    });

    if (profileError) {
      console.error('[admin.users.POST] staff profile creation failed:', profileError);
      const { error: rollbackError } = await supabase.auth.admin.deleteUser(userId);
      if (rollbackError) console.error('[admin.users.POST] auth rollback failed:', rollbackError);
      throw serverError('The account could not be added to the staff roster. No account was created.');
    }

    await writeAudit({
      tableName: 'staff',
      recordId: userId,
      action: 'INSERT',
      summary: `Created staff account for ${input.fullName}`,
      actor,
      newValues: { role: 'staff', is_active: true },
    });

    return ok({ created: userId });
  } catch (err) {
    return fail(err, 'admin.users.POST');
  }
}
