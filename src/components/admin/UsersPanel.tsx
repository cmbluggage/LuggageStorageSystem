'use client';

import React, { useCallback, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { notify } from '@/lib/toast';
import { AdminApiError, usersApi, type ManagedUser } from '@/lib/admin/api';
import { PanelHeader, Section, ErrorBanner, EmptyState, TextField, useDeferredLoad } from './primitives';
import { Check, CircleUserRound, LoaderCircle, UserPlus, UserRoundX } from 'lucide-react';

export function UsersPanel({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await usersApi.list();
      setUsers(result.users);
    } catch (e) {
      const message = e instanceof AdminApiError ? e.message : 'Could not load staff accounts.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useDeferredLoad(load);

  const createUser = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await usersApi.create({ email, fullName, password });
      setEmail('');
      setFullName('');
      setPassword('');
      await load();
      notify.success('Staff account created. Share the initial password securely.');
    } catch (e) {
      const message = e instanceof AdminApiError ? e.message : 'Could not create staff account.';
      setError(message);
      notify.error(message);
    } finally {
      setSaving(false);
    }
  };

  const setActive = async (user: ManagedUser) => {
    const active = !user.active;
    setPendingId(user.id);
    setError('');
    try {
      await usersApi.setActive(user.id, active);
      setUsers((current) => current.map((entry) => entry.id === user.id ? { ...entry, active } : entry));
      notify.success(active ? 'Staff account reactivated.' : 'Staff account deactivated.');
    } catch (e) {
      const message = e instanceof AdminApiError ? e.message : 'Could not update this staff account.';
      setError(message);
      notify.error(message);
    } finally {
      setPendingId(null);
    }
  };

  return (
    <div>
      <PanelHeader
        title="Team Members"
        description="Create staff logins and remove access when someone leaves. Deactivated accounts remain in payment history."
      />

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      <Section title="Add an operator" description="New accounts can sign in at the staff portal. Set an initial password and share it with the person securely.">
        <form onSubmit={createUser} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <TextField id="staff-full-name" label="Full name" value={fullName} onChange={setFullName} autoComplete="name" required minLength={2} maxLength={120} />
          <TextField id="staff-email" label="Email address" type="email" value={email} onChange={setEmail} autoComplete="email" required maxLength={254} />
          <TextField id="staff-password" label="Initial password" type="password" value={password} onChange={setPassword} autoComplete="new-password" required minLength={12} maxLength={72} hint="Use at least 12 characters. Share it privately." />
          <div className="flex items-end md:justify-end">
            <Button type="submit" variant="primary" size="md" loading={saving} disabled={!fullName.trim() || !email.trim() || password.length < 12}>
              <UserPlus className="w-4 h-4" /> Create staff account
            </Button>
          </div>
        </form>
      </Section>

      <Section title="Accounts" description="SuperAdmin accounts are listed for visibility and cannot be deactivated here.">
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm font-semibold text-slate-500" aria-live="polite">
            <LoaderCircle className="w-4 h-4 animate-spin" /> Loading team members…
          </div>
        ) : users.length === 0 ? (
          <EmptyState title="No accounts found" hint="Create an operator account above to get started." />
        ) : (
          <div className="divide-y divide-slate-100">
            {users.map((user) => {
              const isAdmin = user.role === 'superadmin';
              const isCurrentUser = user.id === currentUserId;
              return (
                <div key={user.id} className="flex flex-col sm:flex-row sm:items-center gap-3 py-4 first:pt-0 last:pb-0">
                  <div className="w-10 h-10 rounded-full bg-orange-50 text-orange-700 flex items-center justify-center shrink-0" aria-hidden="true">
                    <CircleUserRound className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 truncate">{user.fullName || 'Unnamed account'}</p>
                    <p className="text-xs font-medium text-slate-500 break-all">{user.email}</p>
                  </div>
                  <div className="flex items-center gap-2 sm:justify-end">
                    <span className={[
                      'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold',
                      user.active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-500',
                    ].join(' ')}>
                      <span className={['w-1.5 h-1.5 rounded-full', user.active ? 'bg-emerald-500' : 'bg-slate-400'].join(' ')} />
                      {user.active ? 'Active' : 'Inactive'}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 text-[11px] font-bold">
                      {isAdmin ? 'SuperAdmin' : 'Staff'}
                    </span>
                    {!isAdmin && (
                      <button
                        type="button"
                        disabled={pendingId === user.id || (isCurrentUser && user.active)}
                        onClick={() => void setActive(user)}
                        className={[
                          'inline-flex items-center justify-center gap-1.5 min-h-10 px-3 rounded-full text-xs font-bold transition-colors',
                          user.active
                            ? 'bg-red-50 text-red-700 hover:bg-red-100'
                            : 'bg-orange-50 text-orange-800 hover:bg-orange-100',
                          'disabled:opacity-50 disabled:cursor-not-allowed',
                        ].join(' ')}
                        aria-label={`${user.active ? 'Deactivate' : 'Reactivate'} ${user.fullName}`}
                      >
                        {pendingId === user.id ? <LoaderCircle className="w-3.5 h-3.5 animate-spin" /> : user.active ? <UserRoundX className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                        {user.active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    )}
                    {isCurrentUser && <span className="text-[10px] font-semibold text-slate-400">You</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Section>
    </div>
  );
}
