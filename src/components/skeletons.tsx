import { SlowRoute } from "./busy";
import { PublicLoader } from "./public-loader";

/**
 * Loading skeletons shaped like the page that's coming, so nothing jumps when it arrives.
 * The animated loader joins in only if the load passes ~1 s (SlowRoute).
 */
const Bar = ({ className = "" }: { className?: string }) => <div className={`bg-surface-2 rounded ${className}`} />;
const Box = ({ className = "", children }: { className?: string; children?: React.ReactNode }) => (
  <div className={`border-line bg-surface rounded-[var(--radius-panel)] border ${className}`}>{children}</div>
);

function Shell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse motion-reduce:animate-none">
      <span className="sr-only">Loading</span>
      <SlowRoute />
      <Bar className="h-8 w-56 rounded-md" />
      <Bar className={`mt-3 h-4 ${wide ? "w-[32rem]" : "w-80"} max-w-full`} />
      <div className="mt-8">{children}</div>
    </div>
  );
}

const Rows = ({ n = 5, avatar = true }: { n?: number; avatar?: boolean }) => (
  <>
    {Array.from({ length: n }).map((_, i) => (
      <div key={i} className="flex items-center gap-3 py-3">
        {avatar ? <div className="bg-surface-2 size-9 shrink-0 rounded-full" /> : null}
        <div className="flex-1 space-y-2">
          <Bar className="h-3.5 w-1/3" />
          <Bar className="h-3 w-1/2" />
        </div>
      </div>
    ))}
  </>
);

/** Generic page: stat cards and a list. */
export function PageSkeleton() {
  return (
    <Shell>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Box key={i} className="h-28" />
        ))}
      </div>
      <Box className="mt-6 p-5">
        <Rows />
      </Box>
    </Shell>
  );
}

/** Feed: composer, post cards with a photo block, side column. */
export function FeedSkeleton() {
  return (
    <Shell>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Box className="h-16" />
          {[0, 1, 2].map((i) => (
            <Box key={i} className="space-y-3 p-5">
              <div className="flex items-center gap-3">
                <div className="bg-surface-2 size-10 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Bar className="h-3.5 w-40" />
                  <Bar className="h-3 w-24" />
                </div>
              </div>
              <Bar className="h-3.5 w-11/12" />
              <Bar className="h-3.5 w-2/3" />
              {i === 0 ? <Bar className="h-48 w-full rounded-xl" /> : null}
            </Box>
          ))}
        </div>
        <div className="hidden space-y-4 xl:block">
          <Box className="h-56 p-5">
            <Rows n={3} />
          </Box>
          <Box className="h-40" />
        </div>
      </div>
    </Shell>
  );
}

/** Attendance: clock card and a month grid. */
export function CalendarSkeleton() {
  return (
    <Shell>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Box className="h-72" />
        <Box className="p-5">
          <Bar className="mx-auto h-5 w-40" />
          <div className="mt-5 grid grid-cols-7 gap-1.5">
            {Array.from({ length: 35 }).map((_, i) => (
              <div key={i} className="bg-surface-2 aspect-square rounded-[9px]" />
            ))}
          </div>
        </Box>
      </div>
    </Shell>
  );
}

/** Timesheets and planners: a table. */
export function TableSkeleton({ cols = 8 }: { cols?: number }) {
  return (
    <Shell wide>
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Box className="p-5">
          <Bar className="h-5 w-48" />
          <div className="mt-5 space-y-3">
            {Array.from({ length: 4 }).map((_, r) => (
              <div key={r} className="grid gap-2" style={{ gridTemplateColumns: `2fr repeat(${cols - 1}, 1fr)` }}>
                {Array.from({ length: cols }).map((_, c) => (
                  <Bar key={c} className="h-8" />
                ))}
              </div>
            ))}
          </div>
        </Box>
        <Box className="h-64 p-5">
          <Rows n={4} avatar={false} />
        </Box>
      </div>
    </Shell>
  );
}

/** Two columns of lists (letters, learning, compensation). */
export function ListsSkeleton() {
  return (
    <Shell wide>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Box className="p-5">
          <Rows n={5} />
        </Box>
        <Box className="p-5">
          <Bar className="h-7 w-40" />
          <Bar className="mt-4 h-5 w-full rounded-full" />
          <Rows n={3} avatar={false} />
        </Box>
      </div>
    </Shell>
  );
}

export { PublicLoader };
