export default function ReaderLoading() {
  return (
    <div className="w-full min-h-screen bg-[#FAF6EC] dark:bg-[#191919] animate-pulse">
      <div className="h-14 border-b border-border bg-surface/90 px-4 flex items-center justify-between">
        <div className="h-5 w-44 rounded-lg bg-muted" />
        <div className="flex gap-2">
          <div className="h-8 w-8 rounded-lg bg-muted" />
          <div className="h-8 w-8 rounded-lg bg-muted" />
        </div>
      </div>
      <div className="max-w-3xl mx-auto px-5 py-8 space-y-4">
        <div className="h-6 w-48 ms-auto rounded-lg bg-muted" />
        <div className="rounded-2xl border border-border bg-surface/80 p-6 space-y-3.5">
          <div className="h-5 w-full rounded bg-muted" />
          <div className="h-5 w-11/12 ms-auto rounded bg-muted" />
          <div className="h-5 w-full rounded bg-muted" />
          <div className="h-5 w-10/12 ms-auto rounded bg-muted" />
          <div className="h-5 w-full rounded bg-muted" />
          <div className="h-5 w-9/12 ms-auto rounded bg-muted" />
        </div>
      </div>
    </div>
  );
}
