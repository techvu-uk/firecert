/**
 * Domestic fire detection and fire alarm system – Inspection and Servicing Certificate
 * for Grade C, D and F systems.
 * Structure follows the model certificate in Annex H of BS 5839-6:2019+A1:2020, with servicing
 * to Clause 26, Table 3 and the manufacturer's instructions. Grade A systems in dwellings are
 * serviced to BS 5839-1 – use the Fire Alarm Inspection & Servicing certificate for those.
 * Item wording is our own summary; check against your copy of the standard.
 */
import type { FormDefinition } from "../types";
import { clientFields, declarationFields, DEFECT_ACTIONS, DEFECT_PRIORITIES, item, prefillClient, prefillDeclaration, yesNo } from "./shared";
import { MAINTENANCE_NOTE, domesticSystemFields, prefillDomesticSystem } from "./domestic-shared";

const LEGEND = "✓ = yes / satisfactory, ✗ = no / defect (record in Part 4), N/A = not applicable, LIM = limitation (record in Part 2).";

export const domesticInspectionV1: FormDefinition = {
  id: "bs5839-6-inspection-servicing",
  version: 1,
  title: "Fire Detection and Fire Alarm System Inspection and Servicing Certificate",
  subtitle: "Grade C, D or F system in domestic premises",
  shortTitle: "Domestic Inspection & Servicing (BS 5839-6)",
  standard: "BS 5839-6:2019+A1:2020, Clause 26 and Annex H",
  description: "Periodic inspection and service of a Grade C, D or F system in a house, flat or HMO. For Grade A use the BS 5839-1 certificate.",
  visitType: "SERVICE",
  serviceKind: "FIRE_ALARM",
  // Routine visits roll the schedule on; follow-up visits don't.
  scheduleEffect: (data) => (data.visitKind === "ADDITIONAL" ? "none" : "complete-service"),
  intervalField: "nextInspectionMonths",
  nextDueField: "nextServiceDue",
  outcomeField: "overallCondition",
  visitDateField: "visitDate",
  prefill: (ctx) => ({
    ...prefillClient(ctx),
    visitDate: ctx.today,
    visitKind: "ROUTINE",
    inspectionMethod: "ON_SITE",
    ...prefillDomesticSystem(ctx),
    nextInspectionMonths: Math.min(Math.max(ctx.site.serviceIntervalMonths || 12, 1), 12),
    refPreviousInspection: ctx.previousCertificates["bs5839-6-inspection-servicing"] ?? "",
    refCommissioning: ctx.previousCertificates["bs5839-6-commissioning"] ?? "",
    ...prefillDeclaration(ctx),
  }),
  sections: [
    {
      id: "part1",
      title: "Part 1: Client and premises",
      description: "Contractor, client and premises details are printed from your company settings and the site record.",
      fields: [...clientFields()],
    },
    {
      id: "part2",
      title: "Part 2: Extent of the system and limitations",
      fields: [
        { type: "date", name: "visitDate", label: "Date of inspection and servicing", required: true, notFuture: true, width: "half" },
        {
          type: "radio",
          name: "visitKind",
          label: "Type of visit",
          required: true,
          width: "half",
          options: [
            { value: "ROUTINE", label: "Routine periodic inspection and service" },
            { value: "ADDITIONAL", label: "Additional / follow-up visit" },
          ],
        },
        {
          type: "radio",
          name: "inspectionMethod",
          label: "Method",
          required: true,
          options: [
            { value: "ON_SITE", label: "On site – every device functionally tested" },
            { value: "REMOTE", label: "Remote verification – functional testing of each device not possible" },
          ],
        },
        { type: "textarea", name: "extent", label: "Extent of the system covered by this certificate", required: true, rows: 2, placeholder: "e.g. HMO – individual letting rooms and shared kitchen" },
        { type: "textarea", name: "agreedLimitations", label: "Agreed limitations, if any, on the inspection and servicing", rows: 2, placeholder: "N/A" },
        ...domesticSystemFields(),
      ],
    },
    {
      id: "part3",
      title: "Part 3: Certification of inspection and servicing",
      fields: [
        {
          type: "note",
          name: "certText",
          label: "Certification",
          text: "I/We, being the competent person(s) responsible for the inspection and servicing of the fire detection and fire alarm system described in Part 2, certify that the work for which I/we have been responsible complies, to the best of my/our knowledge and belief, with the recommendations of Clause 26 of BS 5839-6:2019+A1:2020, except for the variations, if any, stated in this certificate.",
        },
        { type: "textarea", name: "variations", label: "Variations from the recommendations of Clause 26 of BS 5839-6", rows: 2, placeholder: "N/A" },
        {
          type: "radio",
          name: "overallCondition",
          label: "In my/our judgement the system was overall in the following condition at the time of the inspection and servicing",
          required: true,
          options: [
            { value: "SATISFACTORY", label: "Satisfactory" },
            { value: "UNSATISFACTORY", label: "Unsatisfactory" },
          ],
        },
        ...declarationFields(
          "The extent of liability of the signatory(s) is limited to the system described in Part 2. The system should be further inspected and serviced as recommended in Part 6.",
          { customer: "optional", customerLabel: "Received by (occupier / responsible person)" },
        ),
      ],
    },
    {
      id: "part4",
      title: "Part 4: Outstanding defects and recommendations",
      fields: [
        {
          type: "radio",
          name: "remedialWork",
          label: "Referring to the schedule of items inspected, and subject to any limitations in Part 2",
          required: true,
          options: [
            { value: "NONE", label: "There are no defects adversely affecting the operation of the system" },
            { value: "REQUIRED", label: "The following defects have been reported and remedial work / action is considered necessary" },
          ],
        },
        {
          type: "table",
          name: "remedialItems",
          label: "Defects and remedial work / action required",
          required: true,
          numbered: true,
          minRows: 1,
          maxRows: 100,
          addLabel: "Add item",
          showIf: { field: "remedialWork", equals: "REQUIRED" },
          columns: [
            { type: "text", name: "description", label: "Defect / action", required: true },
            { type: "select", name: "priority", label: "Priority", options: DEFECT_PRIORITIES, required: true },
            { type: "select", name: "action", label: "Status", options: DEFECT_ACTIONS },
          ],
        },
        { type: "photos", name: "photos", label: "Photos", maxPhotos: 12 },
      ],
    },
    {
      id: "part5",
      title: "Part 5: Summary",
      fields: [
        { type: "textarea", name: "generalCondition", label: "General condition of the system", required: true, rows: 2, placeholder: "e.g. Satisfactory, OK for continued use" },
        { type: "number", name: "alarmCount", label: "Number of alarms / detectors", decimals: 0, min: 0, max: 9999, required: true, width: "third" },
        { type: "number", name: "falseAlarms12m", label: "False alarms reported in the past 12 months", decimals: 0, min: 0, max: 9999, width: "third" },
        { type: "text", name: "earliestReplaceBy", label: "Earliest alarm replacement date", placeholder: "e.g. 11/2031", width: "third" },
        yesNo("defectsReported", "Outstanding defects reported to the occupier / premises management", { allowNA: true, width: "half" }),
        yesNo("logbookUpdated", "Log book completed (Grade C, sheltered and supported housing)", { allowNA: true, width: "half" }),
      ],
    },
    {
      id: "part6",
      title: "Part 6: Next inspection and servicing",
      fields: [
        { type: "note", name: "intervalText", label: "Recommended intervals", text: MAINTENANCE_NOTE },
        {
          type: "number",
          name: "nextInspectionMonths",
          label: "Recommended period until the next inspection and service",
          unit: "months",
          decimals: 0,
          min: 1,
          max: 12,
          required: true,
          width: "half",
          help: "12 months for sheltered housing and telecare-connected systems; otherwise as the manufacturer recommends or as agreed (HMO licences often require 12 months).",
        },
        { type: "auto", name: "nextServiceDue", label: "Next inspection and service due", format: "date", width: "half" },
      ],
    },
    {
      id: "part7",
      title: "Part 7: Related reference documents",
      fields: [
        { type: "text", name: "refCommissioning", label: "Design, installation and commissioning certificate", width: "third", placeholder: "N/A" },
        { type: "text", name: "refPreviousInspection", label: "Previous inspection and servicing certificate", width: "third", placeholder: "N/A" },
        { type: "text", name: "refEicr", label: "Electrical installation certificate / EICR", width: "third", placeholder: "N/A" },
        { type: "text", name: "refFra", label: "Fire risk assessment (HMO / communal areas)", width: "third", placeholder: "N/A" },
        { type: "text", name: "refLogbook", label: "Log book", width: "third", placeholder: "N/A" },
      ],
    },
    {
      id: "part8",
      title: "Part 8: Inspection and servicing",
      description: `Carried out to Clause 26 of BS 5839-6 and the manufacturer's instructions. ${LEGEND}`,
      fields: [
        item(1, "d01", "Log book and previous records examined; faults recorded since the last visit have received attention", { allowLim: true }),
        item(2, "d02", "Every alarm and detector present, securely fixed, undamaged and not painted, covered or contaminated", { allowLim: true }),
        item(3, "d03", "No alarm past the manufacturer's replacement date (earliest date recorded in Part 5)", { allowLim: true }),
        item(4, "d04", "Test button of every alarm operated", { allowLim: true }),
        item(5, "d05", "Detectors functionally tested as the manufacturer recommends (simulated smoke / heat), where on site", { allowLim: true }),
        item(6, "d06", "All alarm and warning devices operate when a fire signal is given (interconnection confirmed)", { allowLim: true }),
        item(7, "d07", "Silencing / hush facility operates correctly", { allowLim: true }),
        item(8, "d08", "Mains supply present on every mains-powered alarm; mains failure indication confirmed (N/A for Grade F)", { allowLim: true }),
        item(9, "d09", "Batteries serviceable: replaced as the manufacturer recommends, or where a low-battery warning is given", { allowLim: true }),
        item(10, "d10", "Alarms cleaned as the manufacturer recommends", { allowLim: true }),
        item(11, "d11", "Alarm signals sufficient to wake sleeping occupants in every bedroom", { allowLim: true }),
        item(12, "d12", "No change in the layout, use or occupancy that leaves areas without the detection needed for the category", { allowLim: true }),
        item(13, "d13", "No new partitions, storage or fittings that stop any detector sensing a fire", { allowLim: true }),
        item(14, "d14", "Type of detector still suitable for each room (e.g. heat in kitchens; no smoke alarms where steam or cooking fumes cause false alarms)", { allowLim: true }),
        item(15, "d15", "False alarm history reviewed and causes addressed", { allowLim: true }),
        item(16, "d16", "Central control equipment, indicators, fault warnings and standby supply operate correctly (Grade C)", { allowLim: true }),
        item(17, "d17", "Radio-linked devices communicating correctly with no low-battery or fault warnings (radio systems)", { allowLim: true }),
        item(18, "d18", "Telecare / ARC link and any deaf-alerting devices operate correctly, where fitted", { allowLim: true }),
        item(19, "d19", "Carbon monoxide alarms tested and within their replacement date, where fitted", { allowLim: true }),
        item(20, "d20", "On completion, outstanding defects reported to the occupier or premises management", { allowLim: true }),
      ],
    },
  ],
  pdfFooterNotes: [
    "This certificate confirms that the fire detection and fire alarm system described has been inspected and serviced in accordance with the recommendations of Clause 26 of BS 5839-6. Keep it in a safe place and show it to anyone who later inspects, services or alters the system.",
    "The occupier should test the system at least monthly, as described in the user instructions. Never disconnect or remove an alarm because of false alarms – ask a competent person for advice instead.",
    "Where Part 4 lists defects, remedial work should be arranged without delay. Where a defect may put people at risk, the landlord or responsible person should consider additional precautions until it is put right.",
  ],
};
