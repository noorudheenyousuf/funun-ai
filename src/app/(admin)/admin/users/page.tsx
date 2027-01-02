import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { adminDeleteUserAction, adminToggleUserStatusAction } from '@/lib/auth/actions';
import { AdminUsersClient, type AdminUserRow } from '@/components/admin/AdminUsersClient';
import { getAdminUserRows } from '@/lib/admin/userRows';
import { UserGroupTiles } from '@/components/admin/UserGroupTiles';
import { requireAdminUser } from '@/lib/auth/guards';
import { Sparkline } from '@/components/admin/charts';

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  // The rows are read with the service role, so check here too and not only in the layout
  await requireAdminUser();
  const params = await searchParams;
  const { userRows, betaCount, currentAdminId } = await getAdminUserRows();

  // 30-day signups, account status and beta seats, all from the loaded profiles
  const signupDays: { label: string; key: string; n: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - i);
    signupDays.push({
      key: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
      n: 0,
    });
  }
  for (const u of userRows) {
    const day = signupDays.find((d) => d.key === String(u.created_at).slice(0, 10));
    if (day) day.n += 1;
  }
  const activeCount = userRows.filter((u) => u.is_active).length;
  const proCount = userRows.filter((u) => u.plan).length;

  const signupTotal = signupDays.reduce((sum, d) => sum + d.n, 0);
  const activePct = userRows.length ? (activeCount / userRows.length) * 100 : 0;
  const box = 'flex flex-col min-w-0 rounded-2xl border border-[#E8E3D6] bg-white p-[11px] lg:p-4';
  const accountRows = [
    { label: 'Active', n: activeCount },
    { label: 'Suspended', n: userRows.length - activeCount },
    { label: 'Pro', n: proCount },
  ];

  return (
    <div className="max-w-xl md:max-w-none mx-auto space-y-2.5 lg:space-y-4">
      <h1 className="text-xl lg:text-2xl font-bold text-[#211C10]">Users</h1>

      {params.message === 'user_status_updated' && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>User account status updated and recorded in audit_logs.</span>
        </div>
      )}

      {params.message === 'user_deleted' && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>The account was deleted.</span>
        </div>
      )}

      {params.error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4" />
          <span>{params.error}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 lg:gap-3">
        <section className={box}>
          <h2 className="mb-1.5 flex items-center justify-between gap-1 text-[12.5px] font-bold text-[#211C10]">
            Sign-ups
            <span className="text-[11.5px] font-semibold text-[#77736a] whitespace-nowrap">{signupTotal} in 30d</span>
          </h2>
          <div
            className="mt-auto"
            role="img"
            aria-label={
              signupDays.filter((d) => d.n > 0).map((d) => `${d.label}: ${d.n}`).join(', ') || 'No sign-ups in the last 30 days'
            }
          >
            <Sparkline values={signupDays.map((d) => d.n)} color="#3f9369" height={54} />
          </div>
          <p className="mt-1 flex justify-between text-[10.5px] text-[#77736a]">
            <span>{signupDays[0].label}</span>
            <span>{signupDays[signupDays.length - 1].label}</span>
          </p>
        </section>

        <section className={box}>
          <h2 className="mb-1.5 text-[12.5px] font-bold text-[#211C10]">Accounts</h2>
          <div className="flex items-center gap-2">
            <div
              className="w-[52px] h-[52px] shrink-0 rounded-full flex items-center justify-center"
              style={{
                background: userRows.length
                  ? `conic-gradient(#bd9d4f ${activePct}%, #c93a32 0)`
                  : '#f1ecdd',
              }}
            >
              <span className="w-[38px] h-[38px] rounded-full bg-white flex items-center justify-center text-lg font-extrabold text-[#211C10] tabular-nums">
                {userRows.length}
              </span>
            </div>
            <ul className="flex-1 min-w-0 text-[11px] text-[#77736a]">
              {accountRows.map((r) => (
                <li key={r.label} className="flex justify-between gap-1">
                  {r.label}
                  <b className="text-[#211C10] tabular-nums">{r.n}</b>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      <UserGroupTiles users={userRows} betaCount={betaCount} />

      <AdminUsersClient
        profiles={userRows}
        currentAdminId={currentAdminId}
        toggleUserStatusAction={adminToggleUserStatusAction}
        deleteUserAction={adminDeleteUserAction}
      />
    </div>
  );
}
