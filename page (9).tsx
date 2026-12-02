import Link from "next/link";
import { Card, EmptyState, LinkButton, PageHeader, RowLink, Stat } from "@/components/ui";
import { IconPlus } from "@/components/icons";
import { LeadStatusBadge } from "@/components/crm-ui";
import { cn } from "@/lib/utils";
import { daysUntil, formatUK, todayISO } from "@/lib/dates";
import { LEAD_STATUSES, leadSourceLabel } from "@/lib/crm";
import { formatMoney } from "@/lib/projects";
import type { LeadStatus } from "@/db/schema";
import { requireUser, STAFF } from "@/server/auth";
import { leadRows } from "@/server/services/leads";

export const metadata = { title: "Enquiries" };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireUser(STAFF);
  const sp = await searchParams;
  const status = LEAD_STATUSES.some((s) => s.value === sp.status) ? (sp.status as LeadStatus) : undefined;
  const [rows, open] = await Promise.all([leadRows(status ? { status } : { open: true }), leadRows({ open: true })]);
  const today = todayISO();
  const due = open.filter((r) => r.nextFollowUp && r.nextFollowUp <= today).length;
  const fresh = open.filter((r) => r.lead.status === "NEW").length;
  const pipeline = open.reduce((t, r) => t + (r.lead.valuePence ?? 0), 0);
  const tab = (value: string | undefined, label: string) => (
    <Link
      key={label}
      href={value ? `/leads?status=${value}` : "/leads"}
      className={cn("rounded-full border px-3 py-1 text-sm", (status ?? "") === (value ?? "") ? "border-ink-900 bg-ink-900 text-white" : "border-ink-200 bg-white text-ink-600")}
    >
      {label}
    </Link>
  );

  return (
    <>
      <PageHeader
        title="Enquiries"
        subtitle="Leads from calls, emails, your website and trade sites"
        actions={
          <LinkButton href="/leads/new">
            <IconPlus /> New enquiry
          </LinkButton>
        }
      />
      <div className="mb-5 grid grid-cols-3 gap-3 sm:gap-4">
        <Stat label="New" value={fresh} tone={fresh ? "warn" : undefined} href="/leads?status=NEW" />
        <Stat label="Follow-ups due" value={due} tone={due ? "bad" : undefined} />
        <Stat label="Open value" value={formatMoney(pipeline) || "£0"} />
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {tab(undefined, "Open")}
        {LEAD_STATUSES.map((s) => tab(s.value, s.label))}
      </div>
      <Card>
        {rows.length === 0 ? (
          <EmptyState title="No enquiries here" body="Add enquiries as they come in by phone or email. Website enquiries appear here automatically." action={<LinkButton href="/leads/new">New enquiry</LinkButton>} />
        ) : (
          <div className="divide-y divide-ink-100">
            {rows.map(({ lead: l, owner, nextFollowUp }) => {
              const overdue = nextFollowUp && daysUntil(nextFollowUp, today) <= 0;
              return (
                <RowLink key={l.id} href={`/leads/${l.id}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="truncate font-semibold">
                      <span className="text-ink-500">{l.number}</span> {l.name}
                      {l.company ? <span className="font-normal text-ink-500"> · {l.company}</span> : null}
                    </span>
                    <span className="flex items-center gap-2">
                      {l.valuePence != null && <span className="text-sm font-semibold">{formatMoney(l.valuePence)}</span>}
                      <LeadStatusBadge status={l.status} />
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-2 text-sm text-ink-500">
                    <span>{leadSourceLabel(l.source)}</span>
                    <span>· {formatUK(l.createdAt)}</span>
                    {owner?.name && <span>· {owner.name}</span>}
                    {nextFollowUp && (l.status === "NEW" || l.status === "CONTACTED") && (
                      <span className={cn(overdue && "font-semibold text-brand-700")}>· follow up {nextFollowUp === today ? "today" : formatUK(nextFollowUp)}</span>
                    )}
                  </div>
                  {l.description && <div className="mt-0.5 truncate text-sm text-ink-600">{l.description}</div>}
                </RowLink>
              );
            })}
          </div>
        )}
      </Card>
    </>
  );
}
