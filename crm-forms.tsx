"use client";
import { useState } from "react";
import { ActionForm, Checkbox, FormGrid, Input, Select, SubmitButton, Textarea } from "@/components/form";
import { Card } from "@/components/ui";
import type { Booking, Lead } from "@/db/schema";
import type { ActionState } from "@/lib/action-state";
import { ACTIVITY_KINDS, BOOKING_KINDS, LEAD_SOURCES, LEAD_STATUSES } from "@/lib/crm";

type Act = (p: ActionState, fd: FormData) => Promise<ActionState>;
type Opt = { id: string; name: string };

/** Log a call / email / note. */
export function LogActivityForm({ action }: { action: Act }) {
  return (
    <ActionForm action={action} resetOnSuccess className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
        <Select name="kind" label="Type" options={ACTIVITY_KINDS.map((k) => ({ value: k.value, label: `${k.icon} ${k.label}` }))} defaultValue="CALL" />
        <Textarea name="body" label="What happened" rows={2} placeholder="e.g. Called Jane – wants a quote for 6 extra detectors" />
      </div>
      <div className="flex justify-end">
        <SubmitButton variant="secondary">Log it</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function LeadForm({ action, lead, staff, defaultOwnerId }: { action: Act; lead?: Lead; staff: Opt[]; defaultOwnerId: string }) {
  const [status, setStatus] = useState<string>(lead?.status ?? "NEW");
  return (
    <ActionForm action={action}>
      <Card className="space-y-4 p-4 sm:p-6">
        <FormGrid>
          <Input name="name" label="Contact name" required defaultValue={lead?.name} />
          <Input name="company" label="Company / organisation" defaultValue={lead?.company} placeholder="Leave blank for a homeowner" />
          <Input name="phone" label="Phone" type="tel" defaultValue={lead?.phone} />
          <Input name="email" label="Email" type="email" defaultValue={lead?.email} />
          <Select name="source" label="Where did it come from?" options={LEAD_SOURCES.map((s) => ({ value: s.value, label: s.label }))} defaultValue={lead?.source ?? "PHONE"} />
          <Input name="sourceDetail" label="Source details" defaultValue={lead?.sourceDetail} placeholder="e.g. Checkatrade, referred by Acme" />
        </FormGrid>
        <FormGrid>
          <Textarea name="addressLines" label="Address" rows={2} defaultValue={lead?.addressLines} />
          <Input name="postcode" label="Postcode" defaultValue={lead?.postcode} autoCapitalize="characters" />
        </FormGrid>
        <Textarea name="description" label="What do they need?" rows={4} defaultValue={lead?.description} placeholder="e.g. New L2 system for a 3-storey office, wants it before March" />
        <FormGrid>
          <Input name="value" label="Estimated value (£)" inputMode="decimal" defaultValue={lead?.valuePence != null ? String(lead.valuePence / 100) : ""} />
          <Select name="ownerId" label="Owner" options={staff.map((s) => ({ value: s.id, label: s.name }))} defaultValue={lead?.ownerId ?? defaultOwnerId} />
          {lead && lead.status !== "CONVERTED" && (
            <Select
              name="status"
              label="Status"
              options={LEAD_STATUSES.filter((s) => s.value !== "CONVERTED").map((s) => ({ value: s.value, label: s.label }))}
              defaultValue={lead.status}
              onChange={(e) => setStatus(e.target.value)}
            />
          )}
          {status === "LOST" && <Input name="lostReason" label="Why was it lost?" defaultValue={lead?.lostReason} placeholder="e.g. Went with a cheaper quote" />}
        </FormGrid>
        {lead?.status === "CONVERTED" && <input type="hidden" name="status" value="CONVERTED" />}
      </Card>
      <div className="flex justify-end">
        <SubmitButton>{lead ? "Save changes" : "Add enquiry"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function ConvertLeadForm({ action, lead, customers }: { action: Act; lead: Lead; customers: Opt[] }) {
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [project, setProject] = useState(true);
  return (
    <ActionForm action={action} className="space-y-4">
      <div className="inline-flex rounded-lg border border-ink-200 bg-white p-0.5 text-sm font-semibold">
        {(["new", "existing"] as const).map((m) => (
          <label key={m} className={`cursor-pointer rounded-md px-3 py-1.5 ${mode === m ? "bg-ink-900 text-white" : "text-ink-600"}`}>
            <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />
            {m === "new" ? "New customer" : "Existing customer"}
          </label>
        ))}
      </div>
      {mode === "new" ? (
        <Input name="customerName" label="Customer name" defaultValue={lead.company || lead.name} required />
      ) : (
        <Select name="customerId" label="Customer" placeholder="Select…" options={customers.map((c) => ({ value: c.id, label: c.name }))} required />
      )}
      <Input
        name="siteName"
        label="Site name"
        defaultValue={lead.addressLines ? lead.addressLines.split(/\n/)[0] : ""}
        placeholder="Leave blank to skip (add the site later)"
        help="Creates a site with the enquiry's address and contact."
      />
      <div className="space-y-3 rounded-lg border border-ink-200 p-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="createProject" checked={project} onChange={(e) => setProject(e.target.checked)} className="h-4 w-4 accent-brand-600" />
          Create a project for this job
        </label>
        {project && <Input name="projectTitle" label="Project title" defaultValue={lead.description ? lead.description.split(/[.\n]/)[0].slice(0, 80) : `Job for ${lead.company || lead.name}`} />}
      </div>
      <SubmitButton>Convert enquiry</SubmitButton>
    </ActionForm>
  );
}

type CustomerOpt = { id: string; name: string; sites: { id: string; name: string }[] };

export function BookingForm({
  action,
  booking,
  customers,
  staff,
  projects,
  defaults,
  startDefault,
  leadLabel,
}: {
  action: Act;
  booking?: Booking;
  customers: CustomerOpt[];
  staff: Opt[];
  projects: { id: string; label: string }[];
  defaults: { kind?: string; customerId?: string; siteId?: string; projectId?: string; leadId?: string; engineerId?: string };
  startDefault: string;
  leadLabel?: string;
}) {
  const [customerId, setCustomerId] = useState(booking?.customerId ?? defaults.customerId ?? "");
  const [kind, setKind] = useState<string>(booking?.kind ?? defaults.kind ?? "SURVEY");
  const sites = customers.find((c) => c.id === customerId)?.sites ?? [];
  const minutes = booking ? Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000) : (BOOKING_KINDS.find((k) => k.value === kind)?.minutes ?? 60);
  const durations = [30, 60, 90, 120, 180, 240, 360, 480, 960, 1440, 2880].concat(minutes).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
  const label = (m: number) => (m < 60 ? `${m} minutes` : m % 1440 === 0 && m >= 1440 ? `${m / 1440} day${m === 1440 ? "" : "s"} (24h)` : m === 480 ? "Full day (8 hours)" : `${m / 60} hour${m === 60 ? "" : "s"}`);
  const leadId = booking?.leadId ?? defaults.leadId ?? "";
  return (
    <ActionForm action={action}>
      <input type="hidden" name="leadId" value={leadId} />
      <Card className="space-y-4 p-4 sm:p-6">
        <FormGrid>
          <Select name="kind" label="Type" options={BOOKING_KINDS.map((k) => ({ value: k.value, label: k.label }))} defaultValue={kind} onChange={(e) => setKind(e.target.value)} />
          <Select name="engineerId" label="Engineer / who" placeholder="Unassigned" options={staff.map((s) => ({ value: s.id, label: s.name }))} defaultValue={booking?.engineerId ?? defaults.engineerId ?? ""} />
          <Input name="startsAt" label="Start" type="datetime-local" required defaultValue={startDefault} />
          <Select key={kind} name="durationMinutes" label="Length" options={durations.map((m) => ({ value: String(m), label: label(m) }))} defaultValue={String(minutes)} />
        </FormGrid>
        {leadLabel ? (
          <p className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-700">For enquiry: {leadLabel}</p>
        ) : (
          <FormGrid>
            <Select
              name="customerId"
              label="Customer"
              placeholder="None"
              options={customers.map((c) => ({ value: c.id, label: c.name }))}
              defaultValue={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            />
            <Select key={customerId} name="siteId" label="Site" placeholder={customerId ? "No specific site" : "Choose a customer first"} options={sites.map((s) => ({ value: s.id, label: s.name }))} defaultValue={booking?.siteId ?? defaults.siteId ?? ""} />
            <Select name="projectId" label="Project" placeholder="None" options={projects.map((p) => ({ value: p.id, label: p.label }))} defaultValue={booking?.projectId ?? defaults.projectId ?? ""} />
          </FormGrid>
        )}
        <Input name="title" label="Title" defaultValue={booking?.title} placeholder="Leave blank to name it automatically, e.g. Site survey – Acme House" />
        <Input name="location" label="Address" defaultValue={booking?.location} placeholder="Leave blank to use the site's address" />
        <Textarea name="notes" label="Notes for the engineer" rows={3} defaultValue={booking?.notes} />
        <Checkbox
          name="notifyCustomer"
          label="Email the customer a confirmation (with calendar invite) and a reminder the day before"
          defaultChecked={booking?.notifyCustomer ?? true}
        />
      </Card>
      <div className="flex justify-end">
        <SubmitButton>{booking ? "Save booking" : "Book it"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
