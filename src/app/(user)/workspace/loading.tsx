export default function WorkspaceLoading() {
  return (
    <div className="w-full animate-pulse">
      <div className="h-[142px] rounded-b-[30px] lg:mx-6 lg:mt-4 lg:rounded-[28px] bg-gradient-to-b from-[#8C6B1F] to-[#6B5017]" />
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
        <div className="relative -mt-7 h-[74px] rounded-[22px] bg-muted" />
        <div className="h-[330px] max-w-2xl rounded-[30px] bg-muted" />
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-28 rounded-[18px] bg-muted" />
          ))}
        </div>
      </div>
    </div>
  );
}
