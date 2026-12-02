/** CRM building blocks (server-safe). */
import Link from "next/link";
import { Badge } from "@/components/ui";
import { IconTrash } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatUKDateTime } from "@/lib/dates";
import { activityInfo, leadStatusInfo, whatsAppLink } from "@/lib/crm";
import { deleteActivityAction } from "@/app/actions/crm";
import type { DiaryItem } from "@/server/services/bookings";

export function LeadStatusBadge({ status }: { status: string }) {
  const s = leadStatusInfo(status);
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

type ActivityRow = {
  activity: { id: string; kind: string; body: string; occurredAt: Date; userId: string | null };
  user: { name: string } | null;
  lead: { id: string; number: string } | null;
};

export function ActivityTimeline({ rows, currentUserId, isAdmin, showLead }: { rows: ActivityRow[]; currentUserId: string; isAdmin: boolean; showLead?: boolean }) {
  if (!rows.length) return <p className="px-4 py-6 text-center text-sm text-ink-500 sm:px-5">Nothing logged yet.</p>;
  return (
    <ul className="divide-y divide-ink-100">
      {rows.map(({ activity: a, user, lead }) => {
        const k = activityInfo(a.kind);
        return (
          <li key={a.id} className="flex gap-3 px-4 py-3 sm:px-5">
            <span className="mt-0.5 text-lg leading-none" aria-hidden>
              {k.icon}
            </span>
            <div className="min-w-0 flex-1">
              <div className="whitespace-pre-line text-sm text-ink-900">{a.body}</div>
              <div className="mt-0.5 text-xs text-ink-400">
                {k.label} · {user?.name ?? "System"} · {formatUKDateTime(a.occurredAt)}
                {showLead && lead?.id && (
                  <>
                    {" · "}
                    <Link href={`/leads/${lead.id}`} className="hover:underline">
                      {lead.number}
                    </Link>
                  </>
                )}
              </div>
            </div>
            {(isAdmin || a.userId === currentUserId) && (
              <form action={deleteActivityAction.bind(null, a.id)}>
                <button className="rounded p-1 text-ink-300 hover:bg-ink-100 hover:text-brand-700" aria-label="Delete entry" title="Delete">
                  <IconTrash width={15} height={15} />
                </button>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Opens WhatsApp with the message written; you press send from your own phone. */
export function WhatsAppButton({ phone, text, label = "Send on WhatsApp", className }: { phone: string; text: string; label?: string; className?: string }) {
  const href = whatsAppLink(phone, text);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-emerald-300 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-100 sm:h-10",
        className,
      )}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
      </svg>
      {label}
    </a>
  );
}

export function timeRange(i: { start: Date; end: Date }) {
  const f = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(d);
  return `${f(i.start)}–${f(i.end)}`;
}

export function DiaryCard({ item, compact }: { item: DiaryItem; compact?: boolean }) {
  return (
    <Link
      href={item.href}
      className={cn(
        "block rounded-md border-l-4 border px-2 py-1.5 text-xs shadow-sm transition hover:shadow",
        item.color,
        item.status === "DONE" && "opacity-60",
        item.status === "CANCELLED" && "line-through opacity-50",
      )}
    >
      <div className="font-semibold">{timeRange(item)}</div>
      <div className="font-medium leading-snug">{item.title}</div>
      {!compact && (
        <div className="opacity-80">
          {item.engineerName || "Unassigned"}
          {item.status === "DONE" ? " · done" : ""}
        </div>
      )}
    </Link>
  );
}
