export default function ProjectWorkspaceLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 space-y-6 animate-pulse">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="h-5 w-24 rounded bg-slate-200" />
        <div className="flex items-center gap-2">
          <div className="h-8 w-24 rounded-md bg-slate-200" />
          <div className="h-8 w-24 rounded-md bg-slate-200" />
          <div className="h-8 w-20 rounded-md bg-slate-100" />
        </div>
      </div>
      <div className="space-y-2">
        <div className="h-7 w-64 rounded bg-slate-200" />
        <div className="h-3.5 w-44 rounded bg-slate-100" />
      </div>
      <div className="flex gap-3 border-b border-[#E2E8F0] pb-2.5">
        {[1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="h-5 w-24 rounded bg-slate-100" />
        ))}
      </div>
      <div className="space-y-4">
        <div className="h-28 rounded-xl border border-[#E2E8F0] bg-white p-5" />
        <div className="h-56 rounded-xl border border-[#E2E8F0] bg-white p-5" />
      </div>
    </div>
  );
}
