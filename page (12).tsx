import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { BookingForm } from "@/components/forms/crm-forms";
import { dateToUkLocal } from "@/lib/dates";
import { requireUser, STAFF } from "@/server/auth";
import { bookingDetail } from "@/server/services/bookings";
import { customerOptionsWithSites, projectOptions, staffList } from "@/server/services/projects";
import { saveBooking } from "@/app/actions/crm";

export const metadata = { title: "Edit booking" };

export default async function EditBooking({ params }: { params: Promise<{ id: string }> }) {
  await requireUser(STAFF);
  const { id } = await params;
  const d = await bookingDetail(id);
  if (!d) notFound();
  const [customers, staff, projects] = await Promise.all([customerOptionsWithSites(), staffList(), projectOptions()]);
  if (d.project?.id && !projects.some((p) => p.id === d.project!.id)) projects.unshift({ id: d.project.id, label: `${d.project.number} – ${d.project.title}` });
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Edit booking" back={{ href: `/diary/${id}`, label: d.booking.title }} />
      <BookingForm
        action={saveBooking.bind(null, id)}
        booking={d.booking}
        customers={customers}
        staff={staff}
        projects={projects}
        startDefault={dateToUkLocal(d.booking.startsAt)}
        defaults={{}}
        leadLabel={d.lead && !d.booking.customerId ? `${d.lead.number} ${d.lead.name}` : undefined}
      />
    </div>
  );
}
