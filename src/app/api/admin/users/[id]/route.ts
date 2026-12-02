import { createAdminClient } from '@/lib/supabase/admin';
import { requireSuperAdmin } from '@/lib/auth/guard';
import { writeAudit } from '@/lib/audit';
import { badRequest, conflict, fail, notFound, ok, serverError } from '@/lib/api/http';
import { parseBody, staffUserActiveSchema } from '@/lib/validation/schemas';

export const dynamic = 'force-dynamic';

/** PATCH /api/admin/users/[id] — activate or deactivate a staff account. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireSuperAdmin();
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw badRequest('Invalid user id.');
    const { active } = await parseBody(req, staffUserActiveSchema);
    if (id === actor.userId && !active) throw conflict('You cannot deactivate your own account.');

    const supabase = createAdminClient();
    const { data: profile, error: profileError } = await supabase
      .from('staff')
      .select('role, full_name, is_active')
      .eq('user_id', id)
      .maybeSingle();
    if (profileError) {
      console.error('[admin.users.PATCH] profile lookup failed:', profileError);
      throw serverError('We could not load this staff account.');
    }
    if (!profile) throw notFound('Staff account not found.');
    if (!active && profile.role === 'superadmin') throw conflict('SuperAdmin accounts cannot be deactivated here.');
    if (profile.is_active === active) return ok({ userId: id, active });

    if (active) {
      const { error } = await supabase.from('staff').update({ is_active: true }).eq('user_id', id);
      if (error) {
        console.error('[admin.users.PATCH] profile activation failed:', error);
        throw serverError('We could not reactivate this account.');
      }
      const { error: authError } = await supabase.auth.admin.updateUserById(id, { ban_duration: 'none' });
      if (authError) {
        await supabase.from('staff').update({ is_active: false }).eq('user_id', id);
        console.error('[admin.users.PATCH] auth unban failed:', authError);
        throw serverError('We could not reactivate this account.');
      }
    } else {
      const { error: authError } = await supabase.auth.admin.updateUserById(id, { ban_duration: '876000h' });
      if (authError) {
        console.error('[admin.users.PATCH] auth ban failed:', authError);
        throw serverError('We could not deactivate this account.');
      }
      const { error } = await supabase.from('staff').update({ is_active: false }).eq('user_id', id);
      if (error) {
        await supabase.auth.admin.updateUserById(id, { ban_duration: 'none' });
        console.error('[admin.users.PATCH] profile deactivation failed:', error);
        throw serverError('We could not deactivate this account.');
      }
    }

    await writeAudit({
      tableName: 'staff',
      recordId: id,
      action: 'UPDATE',
      summary: `${active ? 'Reactivated' : 'Deactivated'} staff account ${profile.full_name}`,
      actor,
      oldValues: { is_active: profile.is_active },
      newValues: { is_active: active },
    });

    return ok({ userId: id, active });
  } catch (err) {
    return fail(err, 'admin.users.PATCH');
  }
}
