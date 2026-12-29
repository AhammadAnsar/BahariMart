import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  Monitor,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ActivityLogRecord,
  AdminPrincipalProfile,
  AdminSessionView,
} from '../../types/commerce';
import { api } from '../../lib/api';
import { UserAvatar } from '../BrandIdentity';

interface AdminPersonalProfileViewProps {
  onProfileUpdated: (profile: AdminPrincipalProfile) => void;
}

export function AdminPersonalProfileView({ onProfileUpdated }: AdminPersonalProfileViewProps) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<AdminPrincipalProfile | null>(null);
  const [sessions, setSessions] = useState<AdminSessionView[]>([]);
  const [history, setHistory] = useState<ActivityLogRecord[]>([]);

  // Profile fields
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [locale, setLocale] = useState<'bn' | 'en'>('bn');

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Status
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAdminMeProfile();
      setProfile(data.profile);
      setSessions(data.sessions);
      setHistory(data.securityHistory);
      setDisplayName(data.profile.displayName);
      setEmail(data.profile.email);
      setPhone(data.profile.phone);
      setLocale(data.profile.locale);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load personal profile');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.updateAdminMeProfile({
        displayName: displayName.trim(),
        email: email.trim() || undefined,
        phone: phone.trim(),
        locale,
      });
      setProfile(res.profile);
      onProfileUpdated(res.profile);
      setNotice('Personal profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarUpload = (file: File) => {
    setUploadingAvatar(true);
    setError(null);
    setNotice(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api.uploadAdminMeAvatar({
          filename: file.name,
          dataBase64: String(reader.result || ''),
        });
        setProfile(res.profile);
        onProfileUpdated(res.profile);
        setNotice('Personal avatar uploaded and saved to your account.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload avatar');
      } finally {
        setUploadingAvatar(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAvatarRemove = async () => {
    setUploadingAvatar(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.deleteAdminMeAvatar();
      setProfile(res.profile);
      onProfileUpdated(res.profile);
      setNotice('Personal avatar removed. Using initials fallback.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove avatar');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await api.changeAdminMePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice(
        `Password updated successfully (${res.revokedOtherSessions} other active session(s) signed out).`
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change password');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeSession = async (jti: string) => {
    setError(null);
    setNotice(null);
    try {
      await api.revokeAdminMeSession(jti);
      setNotice('Device session revoked.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke session');
    }
  };

  if (loading && !profile) {
    return (
      <div className="bg-white border border-[#E5E4DF] rounded-xl p-8 text-center text-xs text-[#71717A]">
        Loading personal profile…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#14532D] shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Personal Identity & Avatar (7 cols) */}
        <div className="lg:col-span-7 space-y-5">
          <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E5E4DF]">
              <div className="flex items-center gap-4 min-w-0">
                <UserAvatar
                  name={profile?.displayName || 'Workspace User'}
                  avatarUrl={profile?.avatarUrl}
                  size="lg"
                />
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#18181B] truncate">
                    {profile?.displayName || 'Workspace User'}
                  </h2>
                  <p className="text-xs text-[#52525B]">
                    {profile?.roleName} · Principal ID:{' '}
                    <span className="font-mono-tabular">{profile?.actorId}</span>
                  </p>
                  <p className="text-[11px] text-[#71717A] mt-0.5">
                    Personal avatar is bound exclusively to your account (PNG/JPEG/WebP, max 2 MB).
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label className="h-9 px-3 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] hover:bg-[#F3F4F1] text-xs font-semibold text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {uploadingAvatar
                      ? 'Uploading…'
                      : profile?.avatarUrl
                        ? 'Replace Photo'
                        : 'Upload Photo'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    disabled={uploadingAvatar}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleAvatarUpload(file);
                      e.target.value = '';
                    }}
                  />
                </label>
                {profile?.avatarUrl && (
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={handleAvatarRemove}
                    className="h-9 px-3 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Display Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Email Address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Preferred Language</label>
                  <select
                    value={locale}
                    onChange={(e) => setLocale(e.target.value === 'en' ? 'en' : 'bn')}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm bg-white"
                  >
                    <option value="bn">বাংলা (Bangla)</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <p className="text-[11px] text-[#71717A]">
                  Role & permissions are managed strictly by Super Admin under Settings → Team, Roles & Audit.
                </p>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="h-9 px-4 rounded-lg bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingProfile ? 'Saving…' : 'Save Profile'}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Password Change */}
          <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#14532D]" />
              <h3 className="text-sm font-bold text-[#18181B]">Change Password</h3>
            </div>
            <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">New Password (12+ chars)</label>
                <input
                  type="password"
                  required
                  minLength={12}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3F3F46] mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  minLength={12}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-sm"
                />
              </div>
              <div className="sm:col-span-3 flex items-center justify-between pt-1">
                <p className="text-[11px] text-[#71717A]">
                  Changing your password automatically signs out all other devices for your account.
                </p>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="h-9 px-4 rounded-lg border border-[#14532D] text-[#14532D] hover:bg-[#EDF5F0] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingPassword ? 'Updating…' : 'Update Password'}
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Security Status, Active Sessions & Personal Audit History (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#14532D]" />
              <h3 className="text-sm font-bold text-[#18181B]">Security & Two-Factor Status</h3>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] p-3">
                <p className="text-[#71717A]">2FA / TOTP</p>
                <p className="font-bold text-[#18181B] mt-0.5">
                  {profile?.mfaEnabled ? 'Enabled' : 'Not Enrolled'}
                </p>
              </div>
              <div className="rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] p-3">
                <p className="text-[#71717A]">Current Session</p>
                <p className="font-bold text-[#18181B] mt-0.5">
                  {profile?.mfaVerified ? 'MFA Verified' : 'Password Verified'}
                </p>
              </div>
            </div>
          </section>

          <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Monitor className="w-4 h-4 text-[#14532D]" />
                <h3 className="text-sm font-bold text-[#18181B]">Active Sessions ({sessions.filter((s) => !s.revokedAt).length})</h3>
              </div>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {sessions.length === 0 ? (
                <p className="text-xs text-[#71717A]">No durable session records found yet.</p>
              ) : (
                sessions.map((s) => (
                  <div
                    key={s.jti}
                    className="rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#18181B] truncate">
                        {s.isCurrent ? 'Current Session' : 'Signed-in Device'}
                        {s.revokedAt ? ' (Revoked)' : ''}
                      </p>
                      <p className="text-[11px] text-[#71717A] truncate font-mono-tabular">
                        {s.ip || 'Local'} · {new Date(s.createdAt).toLocaleString()}
                      </p>
                    </div>
                    {!s.revokedAt && !s.isCurrent && (
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(s.jti)}
                        className="h-7 px-2.5 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <LogOut className="w-3 h-3" />
                        <span>Revoke</span>
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#18181B]">Recent Account Activity</h3>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {history.length === 0 ? (
                <p className="text-xs text-[#71717A]">No recent personal security events recorded.</p>
              ) : (
                history.slice(0, 10).map((log) => (
                  <div key={log.id} className="text-xs border-b border-[#E5E4DF] last:border-0 pb-2">
                    <p className="font-medium text-[#18181B]">{log.summary}</p>
                    <p className="text-[11px] text-[#71717A] font-mono-tabular">
                      {log.action} · {new Date(log.at).toLocaleString()}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
