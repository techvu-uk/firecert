import { and, asc, eq, ne } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { bookings, customers, leads, projects, users } from "@/db/schema";
import { Alert, Button, Card, CardHeader, DetailList, LinkButton, PageHeader, RowLink } from "@/components/ui";
import { IconCalendar, IconEdit } from "@/components/icons";
import { ActivityTimeline, LeadStatusBadge, WhatsAppButton, timeRange } from "@/components/crm-ui";
import { ConvertLeadForm, LogActivityForm } from "@/components/forms/crm-forms";
import { QuickTaskForm } from "@/components/forms/task-forms";
import { GroupedTasks } from "@/components/projects-ui";
import { formatUK, formatUKDateTime, todayISO } from "@/lib/dates";
import { bookingKindInfo, leadSourceLabel } from "@/lib/crm";
import { formatMoney } from "@/lib/projects";
import { oneLine } from "@/lib/utils";
import { requireUser, STAFF } from "@/server/auth";
import { activityRows } from "@/server/services/leads";
import { staffList, taskRows } from "@/server/services/projects";
import { getCompany } from "@/server/services/company";
import { convertLeadAction, logActivityAction, setLeadStatusAction } from "@/app/actions/crm";
import { quickAddTask } from "@/app/actions/projects";

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(STAFF);
  const { id } = await params;
  const [row] = await db
    .select({ lead: leads, owner: { name: users.name }, customer: { id: customers.id, name: customers.name }, project: { id: projects.id, number: projects.number, title: projects.title } })
    .from(leads)
    .leftJoin(users, eq(users.id, leads.ownerId))
    .leftJoin(customers, eq(customers.id, leads.customerId))
    .leftJoin(projects, eq(projects.id, leads.projectId))
    .where(eq(leads.id, id));
  if (!row) notFound();
  const l = row.lead;
  const today = todayISO();
  const [timeline, followUps, staff, custs, lb, company] = await Promise.all([
    activityRows({ leadId: id }),
    taskRows({ leadId: id, doneSinceDays: 30 }),
    staffList(),
    db.select({ id: customers.id, name: customers.name }).from(customers).where(eq(customers.archived, false)).orderBy(asc(customers.name)),
    db.select().from(bookings).where(and(eq(bookings.leadId, id), ne(bookings.status, "CANCELLED"))).orderBy(asc(bookings.startsAt)),
    getCompany(),
  ]);
  const open = l.status === "NEW" || l.status === "CONTACTED";
  const first = l.name.split(" ")[0];
  const waText = `Hi ${first}, this is ${company.name}. Thanks for your enquiry – `;

  return (
    <>
      <PageHeader
        title={
          <span>
            <span className="text-ink-400">{l.number}</span> {l.name}
          </span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <LeadStatusBadge status={l.status} />
            {l.company && <span>{l.company}</span>}
            <span>· {leadSourceLabel(l.source)}</span>
            <span>· received {formatUKDateTime(l.createdAt)}</span>
          </span>
        }
        back={{ href: "/leads", label: "Enquiries" }}
        actions={
          <>
            {l.phone && <WhatsAppButton phone={l.phone} text={waText} />}
            <LinkButton href={`/diary/new?leadId=${id}&kind=SURVEY`} variant="secondary">
              <IconCalendar /> Book survey
            </LinkButton>
            <LinkButton href={`/leads/${id}/edit`} variant="secondary">
              <IconEdit /> Edit
            </LinkButton>
          </>
        }
      />

      {l.status === "CONVERTED" && (
        <div className="mb-6">
          <Alert tone="good">
            Converted {formatUK(l.convertedAt)} →{" "}
            {row.customer?.id && (
              <Link href={`/customers/${row.customer.id}`} className="font-semibold underline">
                {row.customer.name}
              </Link>
            )}
            {row.project?.id && (
              <>
                {" · "}
                <Link href={`/projects/${row.project.id}`} className="font-semibold underline">
                  {row.project.number} {row.project.title}
                </Link>
              </>
            )}
          </Alert>
        </div>
      )}
      {l.status === "LOST" && (
        <div className="mb-6">
          <Alert tone="bad">
            Marked as lost{l.lostReason ? `: ${l.lostReason}` : ""}.{" "}
            <form action={setLeadStatusAction.bind(null, id, "CONTACTED")} className="inline">
              <button className="font-semibold underline">Reopen</button>
            </form>
          </Alert>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Follow-ups" subtitle="Tasks for this enquiry – they appear in My tasks and the morning email." />
            <div className="border-b border-ink-100 p-4 sm:p-5">
              <QuickTaskForm action={quickAddTask} staff={staff} defaultAssigneeId={l.ownerId ?? user.id} hidden={{ leadId: id, customerId: l.customerId ?? "" }} />
            </div>
            {followUps.length ? <GroupedTasks rows={followUps} today={today} show={{ project: false, assignee: true }} /> : <p className="px-4 py-5 text-sm text-ink-500 sm:px-5">No follow-ups yet. Add one above, e.g. &quot;Call back about survey date&quot;.</p>}
          </Card>

          <Card>
            <CardHeader title="Calls, emails & notes" />
            <div className="border-b border-ink-100 p-4 sm:p-5">
              <LogActivityForm action={logActivityAction.bind(null, { leadId: id })} />
            </div>
            <ActivityTimeline rows={timeline} currentUserId={user.id} isAdmin={user.role === "ADMIN"} />
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Enquiry" />
            <DetailList
              items={[
                { label: "Phone", value: l.phone ? <a href={`tel:${l.phone.replace(/\s/g, "")}`} className="text-brand-700 hover:underline">{l.phone}</a> : "" },
                { label: "Email", value: l.email ? <a href={`mailto:${l.email}`} className="break-all text-brand-700 hover:underline">{l.email}</a> : "" },
                { label: "Address", value: oneLine(l.addressLines, l.postcode) },
                { label: "Needs", value: l.description },
                { label: "Value", value: formatMoney(l.valuePence) },
                { label: "Owner", value: row.owner?.name ?? "" },
                { label: "Source", value: [leadSourceLabel(l.source), l.sourceDetail].filter(Boolean).join(" – ") },
              ]}
            />
            {open && (
              <div className="flex flex-wrap gap-2 border-t border-ink-100 p-4 sm:p-5">
                {l.status === "NEW" && (
                  <form action={setLeadStatusAction.bind(null, id, "CONTACTED")}>
                    <Button variant="secondary">Mark contacted</Button>
                  </form>
                )}
                <details className="w-full">
                  <summary className="cursor-pointer text-sm font-medium text-ink-600">Mark as lost…</summary>
                  <form action={setLeadStatusAction.bind(null, id, "LOST")} className="mt-2 flex gap-2">
                    <input name="reason" placeholder="Reason (optional)" className="h-10 min-w-0 flex-1 rounded-lg border border-ink-200 px-3 text-sm" />
                    <Button variant="danger">Lost</Button>
                  </form>
                </details>
              </div>
            )}
          </Card>

          {lb.length > 0 && (
            <Card>
              <CardHeader title="Booked" />
              <div className="divide-y divide-ink-100">
                {lb.map((b) => (
                  <RowLink key={b.id} href={`/diary/${b.id}`}>
                    <div className="text-sm font-semibold">{bookingKindInfo(b.kind).label}</div>
                    <div className="text-sm text-ink-500">
                      {formatUK(b.startsAt)} {timeRange({ start: b.startsAt, end: b.endsAt })}
                      {b.status === "DONE" ? " · done" : ""}
                    </div>
                  </RowLink>
                ))}
              </div>
            </Card>
          )}

          {open && (
            <Card>
              <CardHeader title="Won the work?" subtitle="Turn this enquiry into a customer, site and project. Notes, follow-ups and bookings move across." />
              <div className="p-4 sm:p-5">
                <ConvertLeadForm action={convertLeadAction.bind(null, id)} lead={l} customers={custs} />
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
