export default function AdminSectionLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="border-b border-border pb-5 space-y-2">
        <div className="h-3 w-32 rounded bg-muted" />
        <div className="h-7 w-64 rounded-lg bg-muted" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="h-28 rounded-2xl border border-border bg-surface" />
        <div className="h-28 rounded-2xl border border-border bg-surface" />
        <div className="h-28 rounded-2xl border border-border bg-surface" />
        <div className="h-28 rounded-2xl border border-border bg-surface" />
      </div>
      <div className="h-64 rounded-2xl border border-border bg-surface" />
    </div>
  );
}
