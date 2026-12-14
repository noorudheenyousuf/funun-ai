export default function WorkspaceLoading() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="h-14 rounded-2xl bg-muted" />
      <div className="grid grid-cols-3 gap-2">
        <div className="h-11 rounded-xl bg-muted" />
        <div className="h-11 rounded-xl bg-muted" />
        <div className="h-11 rounded-xl bg-muted" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-2xl bg-muted" />
        ))}
      </div>
    </div>
  );
}
