"use client";
/**
 * "Fire alarm system" part of the site form. Shows BS 5839-1 fields for commercial sites and
 * BS 5839-6 grade / category fields for residential sites (panel details only for Grade A and C,
 * zones only for Grade A).
 */
import { useState } from "react";
import { Checkbox, FormGrid, Input, Select } from "@/components/form";
import { Card } from "@/components/ui";
import type { Site } from "@/db/schema";
import { SYSTEM_TYPES } from "@/forms/definitions/shared";
import {
  COMMERCIAL_CATEGORIES,
  PANEL_GRADES,
  PREMISES_TYPES,
  RESIDENTIAL_GRADES,
  RESIDENTIAL_LIFE,
  RESIDENTIAL_PROPERTY,
  RESIDENTIAL_SYSTEM_TYPES,
  looksResidential,
  parseResidentialCategory,
  type PremisesType,
} from "@/lib/premises";

export function SiteSystemFields({ site }: { site?: Site }) {
  const initialType: PremisesType =
    site?.premisesType === "RESIDENTIAL" || (!site?.premisesType && looksResidential(site?.systemCategory)) ? "RESIDENTIAL" : "COMMERCIAL";
  const [premises, setPremises] = useState<PremisesType>(initialType);
  const parsed = parseResidentialCategory(initialType === "RESIDENTIAL" ? site?.systemCategory : "");
  const [grade, setGrade] = useState(parsed.grade);
  const residential = premises === "RESIDENTIAL";
  const hasPanel = !residential || PANEL_GRADES.includes(grade);

  return (
    <Card className="space-y-4 p-4 sm:p-6">
      <h2 className="font-semibold">Fire alarm system</h2>
      <p className="-mt-2 text-sm text-ink-500">These details pre-fill every certificate for this site.</p>

      <fieldset>
        <legend className="mb-1.5 block text-sm font-medium text-ink-700">
          Type of premises<span className="ml-0.5 text-brand-600">*</span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {PREMISES_TYPES.map((p) => (
            <label
              key={p.value}
              className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm ${premises === p.value ? "border-brand-500 bg-brand-50" : "border-ink-200 bg-white"}`}
            >
              <input
                type="radio"
                name="premisesType"
                value={p.value}
                checked={premises === p.value}
                onChange={() => setPremises(p.value)}
                className="h-4 w-4 accent-brand-600"
              />
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>

      {residential ? (
        <FormGrid>
          <Select
            name="residentialGrade"
            label="Grade of system"
            required
            placeholder="Select…"
            options={RESIDENTIAL_GRADES}
            defaultValue={parsed.grade}
            onChange={(e) => setGrade(e.target.value)}
          />
          <Select name="residentialLife" label="Category – life protection" required placeholder="Select…" options={RESIDENTIAL_LIFE} defaultValue={parsed.life} />
          <Select name="residentialProperty" label="Category – property protection" options={RESIDENTIAL_PROPERTY} defaultValue={parsed.property} />
          <Select
            name="systemType"
            label="System type"
            placeholder="Select…"
            options={RESIDENTIAL_SYSTEM_TYPES}
            defaultValue={RESIDENTIAL_SYSTEM_TYPES.some((t) => t.value === site?.systemType) ? site?.systemType : ""}
          />
        </FormGrid>
      ) : (
        <FormGrid>
          <Input
            name="systemCategory"
            label="System category"
            defaultValue={initialType === "COMMERCIAL" ? site?.systemCategory : ""}
            list="system-categories"
            placeholder="e.g. L2 or L2/M"
            help="BS 5839-1 category (M, L1–L5, P1, P2)"
          />
          <datalist id="system-categories">
            {COMMERCIAL_CATEGORIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <Select
            name="systemType"
            label="System type"
            placeholder="Select…"
            options={SYSTEM_TYPES}
            defaultValue={SYSTEM_TYPES.some((t) => t.value === site?.systemType) ? site?.systemType : ""}
          />
        </FormGrid>
      )}

      {hasPanel && (
        <FormGrid>
          <Input name="panelMake" label={residential ? "Control equipment manufacturer" : "Panel manufacturer"} defaultValue={site?.panelMake} />
          <Input name="panelModel" label={residential ? "Control equipment model" : "Panel model"} defaultValue={site?.panelModel} />
          <Input name="panelLocation" label={residential ? "Control equipment location" : "Panel location"} defaultValue={site?.panelLocation} />
          {(!residential || grade === "A") && (
            <Input name="zoneCount" label="Number of zones" type="number" inputMode="numeric" min={0} defaultValue={site?.zoneCount ?? ""} />
          )}
        </FormGrid>
      )}
      {residential && !grade && <p className="text-sm text-ink-500">Choose the grade. Panel details are only asked for Grade A and Grade C systems.</p>}

      <Checkbox
        name="arcConnected"
        label={residential ? "Connected to a telecare service or Alarm Receiving Centre (ARC)" : "Connected to an Alarm Receiving Centre (ARC)"}
        defaultChecked={site?.arcConnected}
      />
      <Input name="arcDetails" label={residential ? "Telecare / ARC name and account number" : "ARC name / account number"} defaultValue={site?.arcDetails} />
    </Card>
  );
}
