import Link from 'next/link';
import { Crown, Gem, Sparkles, User } from 'lucide-react';
import { USER_GROUPS, groupOf } from '@/lib/admin/userGroups';
import { BETA_SEATS } from '@/lib/ai/beta';
import type { AdminUserRow } from '@/components/admin/AdminUsersClient';

const ICONS = { free: User, beta: Sparkles, p99: Gem, p500: Crown };

export function UserGroupTiles({ users, betaCount }: { users: AdminUserRow[]; betaCount: number }) {
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:gap-3">
      {USER_GROUPS.map((g) => {
        const Icon = ICONS[g.id];
        const count = users.filter((u) => groupOf(u) === g.id).length;
        return (
          <Link
            key={g.id}
            href={`/admin/users/group/${g.id}`}
            className="flex min-h-[88px] flex-col justify-between gap-2 rounded-2xl border border-[#E8E3D6] bg-white p-3 transition-colors hover:border-[#bd9d4f]"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F7F0DE] text-[#967323]">
                <Icon aria-hidden className="h-5 w-5" />
              </span>
              <b className="text-xl tabular-nums text-[#292929]">{g.id === 'beta' ? `${betaCount}/${BETA_SEATS}` : count}</b>
            </span>
            <span className="text-[12px] text-[#77736a]">
              <b className="text-[13.5px] text-[#292929]">{g.label}</b> · {g.hint}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
