import { redirect } from 'next/navigation';

// Bookmarks and highlights now live in My Shelf (Notes tab).
export default function UserBookmarksPage() {
  redirect('/workspace?tab=notes');
}
