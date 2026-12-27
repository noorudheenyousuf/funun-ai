export default function ProfileLoading() {
  return (
    <div className="w-full animate-pulse">
      <div className="h-24 rounded-b-[30px] lg:mx-6 lg:mt-4 lg:rounded-[28px] bg-gradient-to-b from-[#C49A3A] to-[#84611B]" />
      <div className="mx-auto max-w-xl px-4 sm:px-6 space-y-6">
        <div className="relative -mt-9 h-64 rounded-[28px] bg-muted" />
        <div className="h-20 rounded-[22px] bg-muted" />
        <div className="h-52 rounded-[22px] bg-muted" />
      </div>
    </div>
  );
}
