import { PageHeader } from "@/components/ui";
import { LeadForm } from "@/components/forms/crm-forms";
import { requireUser, STAFF } from "@/server/auth";
import { staffList } from "@/server/services/projects";
import { saveLead } from "@/app/actions/crm";

export const metadata = { title: "New enquiry" };

export default async function NewLead() {
  const user = await requireUser(STAFF);
  const staff = await staffList();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New enquiry" back={{ href: "/leads", label: "Enquiries" }} />
      <LeadForm action={saveLead.bind(null, null)} staff={staff} defaultOwnerId={user.id} />
    </div>
  );
}
