import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Badge, Button, Card, CardHeader, DetailList, LinkButton, PageHeader } from "@/components/ui";
import { IconCheck, IconEdit, IconMail } from "@/components/icons";
import { WhatsAppButton, timeRange } from "@/components/crm-ui";
import { formatUK, formatUKDateTime } from "@/lib/dates";
import { bookingKindInfo } from "@/lib/crm";
import { requireUser, STAFF } from "@/server/auth";
import { bookingContact, bookingDetail, bookingWhatsAppText } from "@/server/services/bookings";
import { connectionStatus } from "@/server/services/google-calendar";
import { bookingStatusAction, resendConfirmationAction } from "@/app/actions/crm";

export const metadata = { title: "Booking" };

export default async function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser(STAFF);
  const { id } = await params;
  const d = await bookingDetail(id);
  if (!d) notFound();
  const b = d.booking;
  const contact = bookingContact(d);
  const [waText, google] = await Promise.all([bookingWhatsAppText(d), connectionStatus()]);
  const minutes = Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60_000);
  const length = minutes < 60 ? `${minutes} min` : minutes % 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes / 60}h`;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={b.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={b.status === "CANCELLED" ? "bad" : b.status === "DONE" ? "good" : "info"}>{b.status === "BOOKED" ? "Booked" : b.status === "DONE" ? "Done" : "Cancelled"}</Badge>
            <span>{bookingKindInfo(b.kind).label}</span>
            <span>
              · {formatUK(b.startsAt)} {timeRange({ start: b.startsAt, end: b.endsAt })}
            </span>
          </span>
        }
        back={{ href: "/diary", label: "Diary" }}
        actions={
          <>
            <LinkButton href={`/diary/${id}/edit`} variant="secondary">
              <IconEdit /> Edit
            </LinkButton>
            {b.status === "BOOKED" && (
              <form action={bookingStatusAction.bind(null, id, "DONE")}>
                <Button>
                  <IconCheck /> Mark done
                </Button>
              </form>
            )}
          </>
        }
      />

      {b.status === "BOOKED" && (contact.phone || contact.email) && (
        <Card className="p-4 sm:p-5">
          <div className="mb-3 text-sm font-semibold text-ink-700">Let {contact.name || "the customer"} know</div>
          <div className="flex flex-wrap gap-2">
            {contact.phone && <WhatsAppButton phone={contact.phone} text={waText} />}
            {contact.email && !contact.optedOutOfEmail && (
              <form action={resendConfirmationAction.bind(null, id)}>
                <Button variant="secondary">
                  <IconMail /> {b.confirmationSentAt ? "Resend email confirmation" : "Email confirmation"}
                </Button>
              </form>
            )}
          </div>
          <p className="mt-2 text-xs text-ink-500">
            {b.confirmationSentAt ? `Email confirmation sent ${formatUKDateTime(b.confirmationSentAt)}. ` : b.notifyCustomer ? "" : "Automatic emails are off for this booking. "}
            {b.notifyCustomer && contact.email ? "A reminder email goes out the day before." : ""}
          </p>
        </Card>
      )}

      <Card>
        <CardHeader title="Details" />
        <DetailList
          items={[
            { label: "When", value: `${formatUKDateTime(b.startsAt)} (${length})` },
            { label: "Engineer", value: d.engineer?.name ?? "Unassigned" },
            {
              label: "Customer",
              value: d.customer ? (
                <Link href={`/customers/${d.customer.id}`} className="text-brand-700 hover:underline">
                  {d.customer.name}
                </Link>
              ) : d.lead ? (
                <Link href={`/leads/${d.lead.id}`} className="text-brand-700 hover:underline">
                  {d.lead.number} {d.lead.name} (enquiry)
                </Link>
              ) : (
                ""
              ),
            },
            { label: "Site", value: d.site ? <Link href={`/sites/${d.site.id}`} className="text-brand-700 hover:underline">{d.site.name}</Link> : "" },
            { label: "Project", value: d.project?.id ? <Link href={`/projects/${d.project.id}`} className="text-brand-700 hover:underline">{d.project.number} {d.project.title}</Link> : "" },
            {
              label: "Address",
              value: b.location ? (
                <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.location)}`} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">
                  {b.location}
                </a>
              ) : (
                ""
              ),
            },
            { label: "Contact", value: [contact.name, contact.phone, contact.email].filter(Boolean).join("\n") },
            { label: "Notes", value: b.notes },
          ]}
        />
      </Card>

      {google.connected && b.googleSyncError && <Alert tone="warn">Google Calendar: {b.googleSyncError}</Alert>}
      {google.connected && !b.googleSyncError && b.googleEventId && <p className="text-xs text-ink-500">✓ In Google Calendar ({google.email}).</p>}

      <div className="flex flex-wrap gap-2">
        {b.status !== "CANCELLED" ? (
          <form action={bookingStatusAction.bind(null, id, "CANCELLED")}>
            <Button variant="danger">Cancel booking</Button>
          </form>
        ) : (
          <form action={bookingStatusAction.bind(null, id, "BOOKED")}>
            <Button variant="secondary">Restore booking</Button>
          </form>
        )}
        {b.status === "DONE" && (
          <form action={bookingStatusAction.bind(null, id, "BOOKED")}>
            <Button variant="ghost">Mark not done</Button>
          </form>
        )}
      </div>
    </div>
  );
}
