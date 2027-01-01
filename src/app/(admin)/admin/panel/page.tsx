import Link from 'next/link';
import {
  BookCopy,
  Cpu,
  Database,
  Flag,
  Gift,
  History,
  IndianRupee,
  Layers,
  LayoutDashboard,
  SlidersHorizontal,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAdminUser } from '@/lib/auth/guards';
import { getAdminNavBadges } from '@/lib/admin/insights';
import { BETA_SEATS } from '@/lib/ai/beta';

export const metadata = { title: 'Admin Panel' };

interface Tile {
  href: string;
  title: string;
  about: string;
  icon: LucideIcon;
  figure?: string;
}

const STAR = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='72' height='72' fill='none' stroke='#fff' stroke-opacity='.17' stroke-width='1.2'><path d='M22 22h28v28H22zM36 16.2 55.8 36 36 55.8 16.2 36zM36 0v16M36 56v16M0 36h16M56 36h16'/></svg>"
)}")`;

export default async function AdminPanelPage() {
  const ctx = await requireAdminUser();
  const count = async (table: 'books' | 'profiles' | 'categories') => {
    if (!ctx.isConfigured) return undefined;
    const supabase = await createServerSupabaseClient();
    const { count: n } = await supabase.from(table).select('id', { count: 'exact', head: true });
    return n ?? undefined;
  };
  const [books, people, disciplines, badges] = await Promise.all([
    count('books'),
    count('profiles'),
    count('categories'),
    ctx.isConfigured ? getAdminNavBadges() : Promise.resolve({} as Record<string, number>),
  ]);
  const number = (n: number | undefined, noun: string) => (n === undefined ? undefined : `${n.toLocaleString('en-IN')} ${noun}`);

  const groups: Array<{ title: string; tiles: Tile[] }> = [
    {
      title: 'Library',
      tiles: [
        { href: '/admin/books', title: 'Books', about: 'Browse and publish', icon: BookCopy, figure: number(books, 'books') },
        { href: '/admin/categories', title: 'Disciplines', about: 'Names, order, colours', icon: Layers, figure: number(disciplines, 'disciplines') },
        { href: '/admin/qdrant', title: 'Search index', about: 'What AI can search', icon: Sparkles },
        { href: '/admin/statistics', title: 'Storage', about: 'Space used', icon: Database },
      ],
    },
    {
      title: 'People',
      tiles: [
        { href: '/admin/users', title: 'Users', about: 'Accounts and plans', icon: Users, figure: number(people, 'accounts') },
        { href: '/admin/users/beta', title: `Beta ${BETA_SEATS}`, about: 'Free AI members', icon: Gift },
        { href: '/admin/feedback', title: 'Feedback', about: 'Reports and requests', icon: Flag },
        { href: '/admin/settings', title: 'Activity log', about: 'What happened', icon: History },
      ],
    },
    {
      title: 'AI and app',
      tiles: [
        { href: '/admin/ai-config', title: 'AI models', about: 'Which model answered', icon: Cpu },
        { href: '/admin/ai-cost', title: 'AI cost', about: 'Profit and loss', icon: IndianRupee },
        { href: '/admin/permissions', title: 'Display settings', about: 'Fonts and switches', icon: SlidersHorizontal },
        { href: '/admin', title: 'Dashboard', about: 'Charts and health', icon: LayoutDashboard },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      <header
        className="rounded-3xl bg-[#B8912F] px-6 py-6 text-white lg:-mx-8 lg:-mt-8 lg:rounded-t-none lg:rounded-b-[40px] lg:px-8 lg:pb-10 lg:!bg-none lg:!bg-[var(--cap)] lg:text-[var(--cap-ink)]"
        style={{ backgroundImage: `${STAR}, linear-gradient(105deg,#9C7A24,#C49A3A 55%,#CFA94C)` }}
      >
        <h1 className="text-2xl font-bold">Admin Panel</h1>
        <p className="mt-1 text-sm">Everything you manage, in one place</p>
      </header>

      {groups.map((group) => (
        <section key={group.title}>
          <h2 className="mb-2.5 text-sm font-bold">{group.title}</h2>
          <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            {group.tiles.map(({ href, title, about, icon: Icon, figure }) => (
              <li key={href}>
                <Link
                  href={href}
                  className="relative flex h-full items-start gap-3.5 rounded-2xl border border-[#E8E3D6] bg-white p-4 shadow-2xs transition-colors hover:border-[#C29D3D]"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#F6ECD0] text-[#8C6D20]">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold">{title}</span>
                    <span className="block text-[13px] text-[#6b675e]">{about}</span>
                    {figure && <span className="mt-1 block text-xs font-bold text-[#8C6D20]">{figure}</span>}
                  </span>
                  {!!badges[href] && (
                    <span className="absolute end-3 top-3 rounded-full bg-red-600 px-2 text-[11px] font-bold leading-5 text-white">
                      {badges[href]}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
