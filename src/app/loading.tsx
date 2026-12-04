export default function RootLoading() {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="h-1 w-full bg-primary/20 overflow-hidden">
        <div className="h-full w-1/3 bg-primary animate-pulse" />
      </div>
      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="h-9 w-64 mx-auto rounded-xl bg-muted animate-pulse" />
        <div className="h-4 w-80 max-w-full mx-auto rounded-lg bg-muted animate-pulse" />
        <div className="h-36 w-full rounded-2xl bg-surface border border-border animate-pulse" />
      </div>
    </div>
  );
}
