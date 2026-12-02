import Link from "next/link";
import { LinkButton, PageHeader } from "@/components/ui";
import { IconChevronLeft, IconChevronRight, IconPlus } from "@/components/icons";
import { DiaryCard } from "@/components/crm-ui";
import { cn } from "@/lib/utils";
import { addDaysISO, todayISO } from "@/lib/dates";
import { requireUser, STAFF } from "@/server/auth";
import { diaryItems, staffForDiary } from "@/server/services/bookings";

export const metadata = { title: "Diary" };

/** Monday of the week containing `iso`. */
function mondayOf(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  return addDaysISO(iso, -dow);
}

export default async function DiaryPage({ searchParams }: { searchParams: Promise<{ week?: string; who?: string }> }) {
  await requireUser(STAFF);
  const sp = await searchParams;
  const today = todayISO();
  const start = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(sp.week ?? "") ? sp.week! : today);
  const end = addDaysISO(start, 7);
  const staff = await staffForDiary();
  const who = sp.who && staff.some((s) => s.id === sp.who) ? sp.who : undefined;
  const items = await diaryItems(start, end, { engineerId: who });
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(start, i));
  const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(new Date(`${iso}T12:00:00Z`));
  const href = (o: { week?: string; who?: string | null }) => {
    const u = new URLSearchParams();
    const w = o.week ?? start;
    if (w !== mondayOf(today)) u.set("week", w);
    const p = o.who === null ? undefined : (o.who ?? who);
    if (p) u.set("who", p);
    const s = u.toString();
    return `/diary${s ? `?${s}` : ""}`;
  };
  const byDay = (d: string) => items.filter((i) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(i.start) === d);

  return (
    <>
      <PageHeader
        title="Diary"
        subtitle={`${fmt(start, { day: "numeric", month: "short" })} – ${fmt(addDaysISO(start, 6), { day: "numeric", month: "short", year: "numeric" })} · ${items.length} booking${items.length === 1 ? "" : "s"}`}
        actions={
          <LinkButton href="/diary/new">
            <IconPlus /> New booking
          </LinkButton>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center rounded-lg border border-ink-200 bg-white">
          <Link href={href({ week: addDaysISO(start, -7) })} className="p-2 text-ink-600 hover:bg-ink-50" aria-label="Previous week">
            <IconChevronLeft />
          </Link>
          <Link href={href({ week: mondayOf(today) })} className="border-x border-ink-200 px-3 py-1.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
            This week
          </Link>
          <Link href={href({ week: addDaysISO(start, 7) })} className="p-2 text-ink-600 hover:bg-ink-50" aria-label="Next week">
            <IconChevronRight />
          </Link>
        </div>
        <div className="flex flex-wrap gap-1.5 text-sm">
          <Link href={href({ who: null })} className={cn("rounded-full border px-3 py-1", !who ? "border-ink-900 bg-ink-900 text-white" : "border-ink-200 bg-white text-ink-600")}>
            Everyone
          </Link>
          {staff.map((s) => (
            <Link key={s.id} href={href({ who: s.id })} className={cn("rounded-full border px-3 py-1", who === s.id ? "border-ink-900 bg-ink-900 text-white" : "border-ink-200 bg-white text-ink-600")}>
              {s.name}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-7">
        {days.map((d) => {
          const list = byDay(d);
          const isToday = d === today;
          const weekend = new Date(`${d}T12:00:00Z`).getUTCDay() % 6 === 0;
          return (
            <section key={d} className={cn("rounded-xl border bg-white p-2 lg:min-h-[260px]", isToday ? "border-brand-400 ring-1 ring-brand-200" : "border-ink-200", weekend && !list.length && "hidden lg:block lg:bg-ink-50/60")}>
              <div className="mb-2 flex items-center justify-between px-1">
                <div className={cn("text-sm font-semibold", isToday ? "text-brand-700" : "text-ink-700")}>
                  {fmt(d, { weekday: "short" })} <span className="font-normal text-ink-500">{fmt(d, { day: "numeric", month: "short" })}</span>
                </div>
                <Link href={`/diary/new?date=${d}${who ? `&engineerId=${who}` : ""}`} className="rounded px-1.5 text-lg leading-none text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label={`Book on ${d}`} title="Add booking">
                  +
                </Link>
              </div>
              <div className="space-y-1.5">
                {list.map((i) => (
                  <DiaryCard key={`${i.type}-${i.id}`} item={i} />
                ))}
                {!list.length && <div className="px-1 py-2 text-xs text-ink-400">Free</div>}
              </div>
            </section>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-ink-500">Dashed green entries are booked service visits from the Schedule. Everything here can also appear in your Google Calendar – see Settings → Calendar.</p>
    </>
  );
}
