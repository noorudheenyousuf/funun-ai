import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/adminApi';
import { getActivityPage } from '@/lib/admin/activity';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** GET /api/v1/admin/activity?before=&category=&from=&to=&searches=1  (admin only) */
export async function GET(request: Request) {
  const guard = await requireAdminApi();
  if ('response' in guard) return guard.response;

  const sp = new URL(request.url).searchParams;
  const before = sp.get('before');
  const category = sp.get('category');
  const from = sp.get('from');
  const to = sp.get('to');
  const page = await getActivityPage({
    before: before && !Number.isNaN(Date.parse(before)) ? before : undefined,
    category: category === 'admin' || category === 'user' || category === 'library' ? category : 'all',
    from: from && DAY.test(from) ? from : undefined,
    to: to && DAY.test(to) ? to : undefined,
    includeSearches: sp.get('searches') === '1',
  });
  return NextResponse.json(page);
}
