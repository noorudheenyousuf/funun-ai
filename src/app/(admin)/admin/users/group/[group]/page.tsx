import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { AdminUsersClient } from '@/components/admin/AdminUsersClient';
import { requireAdminUser } from '@/lib/auth/guards';
import { adminDeleteUserAction, adminToggleUserStatusAction } from '@/lib/auth/actions';
import { getAdminUserRows } from '@/lib/admin/userRows';
import { USER_GROUPS, groupOf } from '@/lib/admin/userGroups';

export const dynamic = 'force-dynamic';

export default async function AdminUserGroupPage({ params }: { params: Promise<{ group: string }> }) {
  await requireAdminUser();
  const { group } = await params;
  const found = USER_GROUPS.find((g) => g.id === group);
  if (!found) notFound();
  const { userRows, currentAdminId } = await getAdminUserRows();

  return (
    <div className="max-w-xl md:max-w-none mx-auto space-y-2.5 lg:space-y-4">
      <div className="flex items-center gap-2">
        <Link href="/admin/users" aria-label="Back to Users" className="grid h-11 w-11 place-items-center rounded-full border border-[#E8E3D6] bg-white text-[#292929]">
          <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
        </Link>
        <h1 className="text-xl lg:text-2xl font-bold text-[#292929]">{found.label} users</h1>
      </div>

      {found.id === 'beta' && (
        <Link href="/admin/users/beta" className="flex min-h-12 items-center justify-between gap-2 rounded-2xl border border-[#E8E3D6] bg-white px-3.5 text-[13.5px] font-bold text-[#292929] hover:border-[#bd9d4f]">
          Manage Beta 20 (add, remove, daily limit)
          <ChevronRight aria-hidden className="h-4 w-4 text-[#77736a]" />
        </Link>
      )}

      <AdminUsersClient
        profiles={userRows.filter((u) => groupOf(u) === found.id)}
        currentAdminId={currentAdminId}
        toggleUserStatusAction={adminToggleUserStatusAction}
        deleteUserAction={adminDeleteUserAction}
        moneyFor={found.id === 'p99' || found.id === 'p500' ? found.id : undefined}
      />
    </div>
  );
}
