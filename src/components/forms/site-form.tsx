import { ActionForm, Checkbox, FormGrid, Input, Select, SubmitButton, Textarea } from "@/components/form";
import { Card } from "@/components/ui";
import type { Site } from "@/db/schema";
import type { ActionState } from "@/lib/action-state";
import { SiteSystemFields } from "./site-system-fields";

export function SiteForm({
  action,
  site,
  engineers,
  defaultInterval,
  currentDue,
  currentElDue,
}: {
  action: (p: ActionState, fd: FormData) => Promise<ActionState>;
  site?: Site;
  engineers: { id: string; name: string }[];
  defaultInterval: number;
  currentDue?: string | null;
  currentElDue?: string | null;
}) {
  const s = site;
  return (
    <ActionForm action={action}>
      <Card className="space-y-4 p-4 sm:p-6">
        <h2 className="font-semibold">Premises</h2>
        <Input name="name" label="Site name" defaultValue={s?.name} required placeholder="e.g. Acme House" />
        <FormGrid>
          <Textarea name="addressLines" label="Address" defaultValue={s?.addressLines} required />
          <Input name="postcode" label="Postcode" defaultValue={s?.postcode} required autoCapitalize="characters" />
        </FormGrid>
        <Textarea name="accessNotes" label="Access notes for engineers" defaultValue={s?.accessNotes} placeholder="Key holder, parking, alarm codes location…" />
      </Card>

      <Card className="space-y-4 p-4 sm:p-6">
        <h2 className="font-semibold">Site contact</h2>
        <p className="-mt-2 text-sm text-ink-500">Leave blank to use the customer&apos;s main contact.</p>
        <FormGrid>
          <Input name="contactName" label="Name" defaultValue={s?.contactName} />
          <Input name="contactEmail" label="Email" type="email" defaultValue={s?.contactEmail} />
          <Input name="contactPhone" label="Mobile number" type="tel" defaultValue={s?.contactPhone} />
        </FormGrid>
      </Card>

      <SiteSystemFields site={s} />

      <Card className="space-y-4 p-4 sm:p-6">
        <h2 className="font-semibold">Servicing</h2>
        <p className="-mt-2 text-sm text-ink-500">The interval applies to the fire alarm. Emergency lighting uses the interval recorded on its certificate (normally 12 months).</p>
        <FormGrid>
          <Select
            name="serviceIntervalMonths"
            label="Fire alarm service interval"
            defaultValue={String(s?.serviceIntervalMonths ?? defaultInterval)}
            options={[1, 3, 4, 6, 12].map((m) => ({ value: String(m), label: m === 1 ? "Monthly" : `Every ${m} months` }))}
            help="Commercial (BS 5839-1): not more than 6 months. Residential (BS 5839-6): Grade A 6 months; Grade C, D and F normally 12 months where servicing is agreed."
          />
          <Select
            name="assignedEngineerId"
            label="Usual engineer"
            defaultValue={s?.assignedEngineerId ?? ""}
            placeholder="Unassigned"
            options={engineers.map((e) => ({ value: e.id, label: e.name }))}
          />
          <Input
            name="nextServiceDue"
            label={currentDue ? "Change next fire alarm service due" : "Next fire alarm service due"}
            type="date"
            help={
              currentDue
                ? "Leave blank to keep the current due date."
                : "Leave blank to schedule automatically when the first certificate is issued."
            }
          />
          <Input
            name="nextElDue"
            label={currentElDue ? "Change emergency lighting inspection due" : "Emergency lighting inspection due"}
            type="date"
            help={currentElDue ? "Leave blank to keep the current date." : "Only if this site has emergency lighting. Also set automatically when an emergency lighting certificate is issued."}
          />
        </FormGrid>
      </Card>

      <div className="flex justify-end">
        <SubmitButton>{s ? "Save changes" : "Create site"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
