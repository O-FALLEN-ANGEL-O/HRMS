import Link from "@/components/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Avatar, Panel } from "@/components/ui";
import type { CalDay } from "@/lib/calendar";
import { getFmt } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";
import { DAY_STYLE } from "./day-style";

/** People × days for one month: who is in, off, on leave or missing, at a glance. */
export async function TeamCalendar({
  people,
  cal,
  month,
  today,
  prev,
  next,
  title,
}: {
  people: { id: string; name: string; hue: number }[];
  cal: Map<string, CalDay[]>;
  month: string;
  today: string;
  prev: string | null;
  next: string | null;
  title: string;
}) {
  const [fmt, t] = await Promise.all([getFmt(), getT()]);
  const dates = cal.get(people[0]?.id ?? "")?.map((d) => d.date) ?? [];
  const away = (d: string) => people.filter((p) => cal.get(p.id)?.find((x) => x.date === d && (x.state === "leave" || x.state === "half"))).length;
  const nav = (m: string | null, label: string, Icon: typeof ChevronLeft) =>
    m ? (
      <Link href={`/attendance?month=${m}#team`} scroll={false} className="text-ink-2 hover:text-ink rounded-md p-1" aria-label={label}>
        <Icon className="size-4 rtl:rotate-180" aria-hidden />
      </Link>
    ) : (
      <span className="text-ink-3 p-1 opacity-40" aria-hidden>
        <Icon className="size-4" />
      </span>
    );
  return (
    <Panel
      title={title}
      action={
        <span className="flex items-center gap-1 text-sm">
          {nav(prev, t("Previous month"), ChevronLeft)}
          <span className="tabular min-w-24 text-center font-medium">{fmt.date(`${month}-01`, { month: "short", year: "numeric" })}</span>
          {nav(next, t("Next month"), ChevronRight)}
        </span>
      }
      bodyClassName="p-0"
    >
      <div id="team" className="overflow-x-auto">
        <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              <th className="bg-surface sticky start-0 z-10 px-4 py-2 text-start font-medium">{t("Person")}</th>
              {dates.map((d) => (
                <th key={d} className={cn("w-7 px-0.5 py-2 text-center font-medium", d === today ? "text-ink" : "text-ink-3")}>
                  <span className="block text-[0.6rem] uppercase">{fmt.date(d, { weekday: "narrow" })}</span>
                  {Number(d.slice(8))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id}>
                <th scope="row" className="bg-surface border-line sticky start-0 z-10 border-t px-4 py-1.5 text-start font-normal">
                  <Link href={`/people/${p.id}`} className="flex max-w-40 items-center gap-2 hover:underline">
                    <Avatar name={p.name} hue={p.hue} size={22} />
                    <span className="truncate">{p.name}</span>
                  </Link>
                </th>
                {(cal.get(p.id) ?? []).map((d) => (
                  <td key={d.date} className="border-line border-t px-0.5 py-1.5">
                    <span
                      title={`${p.name}, ${fmt.date(d.date, { day: "numeric", month: "short" })}: ${t(DAY_STYLE[d.state].label)}${d.leave ? ` (${d.leave.type})` : ""}${d.holiday ? ` (${d.holiday})` : ""}`}
                      className={cn(
                        "grid size-6 place-items-center rounded-[5px] text-[0.6rem] font-semibold",
                        DAY_STYLE[d.state].cls,
                        d.date === today && "ring-ink ring-1",
                        d.late && "outline-marigold outline-2 -outline-offset-2",
                      )}
                    >
                      {DAY_STYLE[d.state].short}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row" className="bg-surface border-line sticky start-0 z-10 border-t px-4 py-2 text-start font-medium">
                {t("Away")}
              </th>
              {dates.map((d) => {
                const n = away(d);
                return (
                  <td key={d} className={cn("border-line tabular border-t py-2 text-center", n ? "text-sky font-semibold" : "text-ink-3")}>
                    {n || "·"}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
