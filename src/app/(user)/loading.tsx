export default function UserSectionLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="border-b border-border pb-5 space-y-2">
        <div className="h-3 w-28 rounded bg-muted" />
        <div className="h-7 w-56 rounded-lg bg-muted" />
        <div className="h-3.5 w-80 max-w-full rounded bg-muted" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="h-36 rounded-2xl border border-border bg-surface" />
        <div className="h-36 rounded-2xl border border-border bg-surface" />
        <div className="h-36 rounded-2xl border border-border bg-surface" />
      </div>
    </div>
  );
}
