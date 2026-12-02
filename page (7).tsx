import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { PageHeader } from "@/components/ui";
import { LeadForm } from "@/components/forms/crm-forms";
import { requireUser, STAFF } from "@/server/auth";
import { staffList } from "@/server/services/projects";
import { saveLead } from "@/app/actions/crm";

export const metadata = { title: "Edit enquiry" };

export default async function EditLead({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(STAFF);
  const { id } = await params;
  const [l] = await db.select().from(leads).where(eq(leads.id, id));
  if (!l) notFound();
  const staff = await staffList();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Edit ${l.number}`} back={{ href: `/leads/${id}`, label: l.name }} />
      <LeadForm action={saveLead.bind(null, id)} lead={l} staff={staff} defaultOwnerId={user.id} />
    </div>
  );
}
