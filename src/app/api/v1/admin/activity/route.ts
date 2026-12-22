import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/adminApi';
import { getActivityPage } from '@/lib/admin/activity';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const validDay = (v: string) => DAY.test(v) && !Number.isNaN(Date.parse(v));

/** GET /api/v1/admin/activity?before=&category=&user=&from=&to=&tz=&searches=1  (admin only) */
export async function GET(request: Request) {
  const guard = await requireAdminApi();
  if ('response' in guard) return guard.response;

  const sp = new URL(request.url).searchParams;
  const before = sp.get('before');
  const category = sp.get('category');
  const from = sp.get('from');
  const to = sp.get('to');
  const user = sp.get('user');
  const tz = Number(sp.get('tz') ?? 0);
  const page = await getActivityPage({
    before: before && !Number.isNaN(Date.parse(before)) ? before : undefined,
    category: category === 'admin' || category === 'user' || category === 'library' ? category : 'all',
    from: from && validDay(from) ? from : undefined,
    to: to && validDay(to) ? to : undefined,
    userId: user && UUID.test(user) ? user : undefined,
    tzOffset: Number.isFinite(tz) && Math.abs(tz) <= 840 ? tz : 0,
    includeSearches: sp.get('searches') === '1',
  });
  return NextResponse.json(page);
}
