export default function AdminLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-28 rounded-2xl bg-[#F7F0DE] border border-[#E8E3D6]" />
      <div className="grid grid-cols-2 gap-3.5">
        <div className="h-24 rounded-2xl bg-white border border-[#E8E3D6]" />
        <div className="h-24 rounded-2xl bg-white border border-[#E8E3D6]" />
      </div>
      <div className="h-20 rounded-2xl bg-white border border-[#E8E3D6]" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="h-28 rounded-2xl bg-white border border-[#E8E3D6]" />
        <div className="h-28 rounded-2xl bg-white border border-[#E8E3D6]" />
        <div className="h-28 rounded-2xl bg-white border border-[#E8E3D6]" />
        <div className="h-28 rounded-2xl bg-white border border-[#E8E3D6]" />
      </div>
    </div>
  );
}
