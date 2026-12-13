import { SlowRoute } from "@/components/busy";

/** Shown while a page's data loads: the shape of a page first, and the animated loader only if it takes a while. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse">
      <span className="sr-only">Loading</span>
      <SlowRoute />
      <div className="bg-surface-2 h-8 w-56 rounded-md" />
      <div className="bg-surface-2 mt-3 h-4 w-80 max-w-full rounded" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="border-line bg-surface h-28 rounded-[var(--radius-panel)] border" />
        ))}
      </div>
      <div className="border-line bg-surface mt-6 rounded-[var(--radius-panel)] border p-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3 py-3">
            <div className="bg-surface-2 size-9 rounded-full" />
            <div className="flex-1 space-y-2">
              <div className="bg-surface-2 h-3.5 w-1/3 rounded" />
              <div className="bg-surface-2 h-3 w-1/2 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
