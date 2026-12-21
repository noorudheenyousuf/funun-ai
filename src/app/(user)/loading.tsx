export default function UserSectionLoading() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-4 animate-pulse" aria-busy="true">
      <div className="h-12 rounded-2xl bg-muted" />
      <div className="h-24 rounded-2xl bg-muted" />
      <div className="space-y-2.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-20 rounded-2xl bg-muted" />
        ))}
      </div>
    </div>
  );
}
