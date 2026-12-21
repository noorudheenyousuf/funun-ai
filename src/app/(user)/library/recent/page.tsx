import { redirect } from 'next/navigation';

// "Recently opened" is now the Reading tab of My Shelf.
export default function RecentBooksPage() {
  redirect('/workspace?tab=reading');
}
