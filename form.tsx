"use client";
import { useState } from "react";
import { ActionForm, Input, SubmitButton, Textarea } from "@/components/form";
import { publicEnquiryAction } from "@/app/actions/crm";

export function EnquiryForm() {
  // When the form was shown – submissions faster than a few seconds are treated as spam
  const [t] = useState(() => String(Date.now()));
  return (
    <ActionForm action={publicEnquiryAction} resetOnSuccess className="space-y-4">
      <input type="hidden" name="t" value={t} />
      <input type="text" name="website_url" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input name="name" label="Your name" required maxLength={120} />
        <Input name="company" label="Company (optional)" maxLength={120} />
        <Input name="phone" label="Phone" type="tel" maxLength={40} />
        <Input name="email" label="Email" type="email" maxLength={200} />
        <Input name="postcode" label="Postcode of the property" maxLength={12} />
      </div>
      <Textarea name="message" label="How can we help?" required rows={5} maxLength={3000} placeholder="e.g. Annual fire alarm service for a small office, or a quote for a new system" />
      <SubmitButton className="w-full sm:w-auto">Send enquiry</SubmitButton>
    </ActionForm>
  );
}
