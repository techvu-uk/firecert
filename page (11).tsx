import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { PageHeader } from "@/components/ui";
import { BookingForm } from "@/components/forms/crm-forms";
import { BOOKING_KIND_VALUES } from "@/lib/crm";
import { requireUser, STAFF } from "@/server/auth";
import { customerOptionsWithSites, projectOptions, staffList } from "@/server/services/projects";
import { saveBooking } from "@/app/actions/crm";
import { dateToUkLocal } from "@/lib/dates";

export const metadata = { title: "New booking" };

export default async function NewBooking({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser(STAFF);
  const sp = await searchParams;
  const [customers, staff, projects] = await Promise.all([customerOptionsWithSites(), staffList(), projectOptions()]);
  const [lead] = sp.leadId ? await db.select().from(leads).where(eq(leads.id, sp.leadId)) : [];
  // Default start: the chosen day at 09:00, otherwise the next whole hour
  let start: string;
  if (sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date)) start = `${sp.date}T09:00`;
  else {
    const d = new Date(Date.now() + 3600_000);
    d.setMinutes(0, 0, 0);
    start = dateToUkLocal(d);
  }
  const kind = BOOKING_KIND_VALUES.includes(sp.kind as never) ? sp.kind : undefined;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New booking" back={{ href: lead ? `/leads/${lead.id}` : "/diary", label: lead ? lead.name : "Diary" }} />
      <BookingForm
        action={saveBooking.bind(null, null)}
        customers={customers}
        staff={staff}
        projects={projects}
        startDefault={start}
        defaults={{
          kind,
          customerId: lead?.customerId ?? sp.customerId,
          siteId: sp.siteId,
          projectId: sp.projectId,
          leadId: lead && !lead.customerId ? lead.id : undefined,
          engineerId: sp.engineerId ?? user.id,
        }}
        leadLabel={lead && !lead.customerId ? `${lead.number} ${lead.name}` : undefined}
      />
    </div>
  );
}
