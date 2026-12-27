import { useState } from 'react';
import { Activity, KeyRound, Shield, Trash2, UserPlus } from 'lucide-react';
import type { AdminOverviewPayload, RoleRecord } from '../../types/commerce';
import { ALL_PERMISSIONS, type PermissionKey } from '../../shared/financeAndAccess';
import { api } from '../../lib/api';

interface AdminAccessViewProps {
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

type AccessTab = 'staff' | 'roles' | 'logs';

export function AdminAccessView({
  overview,
  onRefresh,
  onNotice,
  onError,
}: AdminAccessViewProps) {
  const [subTab, setSubTab] = useState<AccessTab>('staff');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create Staff User
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRoleId, setStaffRoleId] = useState('role-store-manager');
  const [staffPassword, setStaffPassword] = useState('');

  // Create Role
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [rolePerms, setRolePerms] = useState<PermissionKey[]>(['dashboard.view', 'commerce.read']);

  const staffUsers = overview.staffUsers ?? [];
  const roles = overview.roles ?? [];
  const activityLogs = overview.activityLogs ?? [];

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffName.trim() || !staffEmail.trim() || staffPassword.length < 6) {
      onError('Name, valid email, and at least 6-character password are required.');
      return;
    }
    setBusyId('staff-create');
    try {
      await api.createStaffUser({
        name: staffName.trim(),
        email: staffEmail.trim(),
        phone: staffPhone.trim(),
        roleId: staffRoleId,
        password: staffPassword,
      });
      setStaffName('');
      setStaffEmail('');
      setStaffPhone('');
      setStaffPassword('');
      onNotice('Created new staff account with RBAC credentials.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to create staff account');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleName.trim()) return;
    setBusyId('role-create');
    try {
      await api.createRole({
        name: roleName.trim(),
        description: roleDesc.trim(),
        permissions: rolePerms,
      });
      setRoleName('');
      setRoleDesc('');
      onNotice('Created custom RBAC role.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create role');
    } finally {
      setBusyId(null);
    }
  };

  const toggleRolePermission = async (role: RoleRecord, perm: PermissionKey) => {
    if (role.permissions.includes('*')) return;
    const exists = role.permissions.includes(perm);
    const next = exists
      ? role.permissions.filter((p) => p !== perm)
      : [...role.permissions, perm];
    setBusyId(role.id);
    try {
      await api.updateRole(role.id, { permissions: next });
      onNotice(`Updated permissions for role "${role.name}".`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update role');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">Users, Roles &amp; Access Control</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Manage administrator staff accounts, granular RBAC permissions, and immutable security audit logs.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Access control tabs"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E6EAF2] rounded-md"
        >
          {(
            [
              { id: 'staff', label: `Staff Accounts (${staffUsers.length})` },
              { id: 'roles', label: `Roles & Permissions (${roles.length})` },
              { id: 'logs', label: `Activity Logs (${activityLogs.length})` },
            ] as Array<{ id: AccessTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={subTab === item.id}
              onClick={() => setSubTab(item.id)}
              className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                subTab === item.id ? 'bg-[#2563EB] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: Staff Accounts */}
      {subTab === 'staff' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateStaff}
            className="bg-white border border-[#E6EAF2] rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Mahmudul Hasan"
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">Login Email</label>
              <input
                type="email"
                required
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="ops@baharimart.com"
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">Phone</label>
              <input
                type="text"
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">Role</label>
              <select
                value={staffRoleId}
                onChange={(e) => setStaffRoleId(e.target.value)}
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Password (min 6)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                placeholder="••••••"
                className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={busyId === 'staff-create'}
              className="h-9 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Staff</span>
            </button>
          </form>

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Staff Member</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-4 font-semibold">Last Sign-In</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {staffUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-[#64748B]">
                      No additional staff accounts created yet. Master passcode owner has full access.
                    </td>
                  </tr>
                ) : (
                  staffUsers.map((st) => (
                    <tr key={st.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0F172A]">{st.name}</p>
                        <p className="text-[11px] text-[#64748B]">{st.email}</p>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={st.roleId}
                          disabled={busyId === st.id}
                          onChange={(e) =>
                            void api
                              .updateStaffUser(st.id, { roleId: e.target.value })
                              .then(onRefresh)
                          }
                          className="h-8 px-2 border border-[#CBD5E1] rounded bg-white text-xs"
                        >
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#64748B]">
                        {st.lastLoginAt ? new Date(st.lastLoginAt).toLocaleString('en-GB') : 'Never'}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() =>
                            void api
                              .updateStaffUser(st.id, {
                                status: st.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                              })
                              .then(onRefresh)
                          }
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                            st.status === 'ACTIVE'
                              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                          }`}
                        >
                          {st.status}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void api.deleteStaffUser(st.id).then(onRefresh)}
                          className="p-1.5 text-[#DC2626] hover:bg-[#FEF2F2] rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* TAB 2: Roles & Granular Permissions */}
      {subTab === 'roles' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateRole}
            className="bg-white border border-[#E6EAF2] rounded-md p-4 space-y-3"
          >
            <div className="flex flex-wrap gap-3 items-end">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  New Role Name
                </label>
                <input
                  type="text"
                  required
                  value={roleName}
                  onChange={(e) => setRoleName(e.target.value)}
                  placeholder="Accountant & Reconciliation"
                  className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
                />
              </div>
              <div className="flex-1 min-w-[240px]">
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={roleDesc}
                  onChange={(e) => setRoleDesc(e.target.value)}
                  placeholder="Scope of access"
                  className="w-full h-9 px-3 border border-[#CBD5E1] rounded text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busyId === 'role-create'}
                className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Create Role</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {ALL_PERMISSIONS.map((perm) => (
                <label
                  key={perm.key}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#F8FAFC] border border-[#E6EAF2] rounded text-[11px] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={rolePerms.includes(perm.key)}
                    onChange={(e) =>
                      setRolePerms((prev) =>
                        e.target.checked ? [...prev, perm.key] : prev.filter((k) => k !== perm.key)
                      )
                    }
                    className="accent-[#2563EB]"
                  />
                  <span>{perm.group}</span>
                </label>
              ))}
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {roles.map((role) => {
              const isWildcard = role.permissions.includes('*');
              return (
                <section
                  key={role.id}
                  className="bg-white border border-[#E6EAF2] rounded-md p-4 space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                        <span>{role.name}</span>
                      </h2>
                      <p className="text-[11px] text-[#64748B] mt-0.5">{role.description}</p>
                    </div>
                    {isWildcard && (
                      <span className="text-[11px] font-mono-tabular font-semibold text-[#2563EB]">
                        Full Access (*)
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    {ALL_PERMISSIONS.map((perm) => (
                      <label
                        key={perm.key}
                        className={`inline-flex items-center gap-1.5 ${
                          isWildcard ? 'opacity-60' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={isWildcard || busyId === role.id}
                          checked={isWildcard || role.permissions.includes(perm.key)}
                          onChange={() => void toggleRolePermission(role, perm.key)}
                          className="accent-[#2563EB]"
                        />
                        <span className="text-[#334155] truncate">{perm.label}</span>
                      </label>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: Activity Audit Logs */}
      {subTab === 'logs' && (
        <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
          <div className="px-4 py-3 border-b border-[#E6EAF2] flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
            <Activity className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
            <span>Administrative Audit Trail</span>
          </div>
          <table className="w-full text-left text-xs min-w-[700px]">
            <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Time</th>
                <th className="py-2.5 px-4 font-semibold">Actor</th>
                <th className="py-2.5 px-4 font-semibold">Action / Resource</th>
                <th className="py-2.5 px-4 font-semibold">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {activityLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 px-4 text-center text-[#64748B]">
                    No administrative actions logged yet.
                  </td>
                </tr>
              ) : (
                activityLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-4 font-mono-tabular text-[#64748B] whitespace-nowrap">
                      {new Date(log.at).toLocaleString('en-GB')}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-[#0F172A]">
                      {log.actorName}
                      <span className="block text-[10px] text-[#64748B]">{log.actorRole}</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono-tabular text-[#2563EB]">
                      {log.action} · {log.resource}
                    </td>
                    <td className="py-2.5 px-4 text-[#334155]">{log.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
