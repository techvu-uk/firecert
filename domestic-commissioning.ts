/**
 * Domestic fire detection and fire alarm system – Certificate of Design, Installation and
 * Commissioning for Grade C, D and F systems.
 * Structure follows the model certificate in Annex E of BS 5839-6:2019+A1:2020, with commissioning
 * to Clause 23.3 and user instructions to Clause 24. Item wording is our own summary;
 * check against your copy of the standard.
 */
import type { FormDefinition } from "../types";
import { check, yesNo } from "./shared";
import { DOMESTIC_DEVICE_TYPES, DOMESTIC_POWER, MAINS_SUPPLY, MAINTENANCE_NOTE, domesticSystemFields, prefillDomesticSystem } from "./domestic-shared";

const LEGEND = "Pass = carried out and satisfactory, N/A = not applicable. A comment is needed for any Fail.";

export const domesticCommissioningV1: FormDefinition = {
  id: "bs5839-6-commissioning",
  version: 1,
  title: "Certificate of Design, Installation and Commissioning of a Fire Detection and Fire Alarm System",
  subtitle: "Grade C, D or F system in domestic premises",
  shortTitle: "Domestic Installation & Commissioning (BS 5839-6)",
  standard: "BS 5839-6:2019+A1:2020, Clause 23.3 and Annex E",
  description: "New, extended or replaced Grade C, D or F system in a house, flat or HMO. For Grade A use the BS 5839-1 certificates.",
  visitType: "INSTALLATION",
  serviceKind: "FIRE_ALARM",
  // Only start a service schedule if periodic servicing has been agreed (BS 5839-6 Table 3).
  scheduleEffect: (data) => (data.servicingAgreed === "YES" ? "start-schedule" : "none"),
  nextDueField: "nextServiceDue",
  outcomeField: "systemOperational",
  visitDateField: "completionDate",
  prefill: (ctx) => ({
    contactName: ctx.contact.name,
    contactNumber: ctx.contact.phone,
    occupier: ctx.customer.name,
    ...prefillDomesticSystem(ctx),
    workType: "NEW",
    workCovered: ["DESIGN", "INSTALLATION", "COMMISSIONING"],
    manufacturerProcedure: "NO",
    hasVariations: "NO",
    servicingAgreed: "NO",
    completionDate: ctx.today,
    instructionsDate: ctx.today,
    engineerName: ctx.engineer.name,
    engineerPosition: [ctx.engineer.position, ctx.engineer.qualification].filter(Boolean).join(" – "),
    engineerSignedDate: ctx.today,
    forOnBehalfOf: ctx.company.name,
    hasSecondSignatory: false,
    devices: [{ deviceId: "01" }],
    customerUnavailable: true,
  }),
  sections: [
    {
      id: "part1",
      title: "Part 1: Client and installation",
      description: "Contractor, client and premises details are printed from your company settings and the site record.",
      fields: [
        { type: "text", name: "jobReference", label: "Certificate / job no.", placeholder: "e.g. 1903-FA", width: "third" },
        { type: "text", name: "contactName", label: "Contact name", width: "third" },
        { type: "text", name: "contactNumber", label: "Contact number", width: "third" },
        { type: "text", name: "occupier", label: "Occupier", width: "half" },
        { type: "date", name: "completionDate", label: "Date of completion", required: true, notFuture: true, width: "half" },
        {
          type: "radio",
          name: "workType",
          label: "Extent of the work",
          required: true,
          options: [
            { value: "NEW", label: "New system" },
            { value: "MODIFICATION", label: "Modification or extension of an existing system" },
            { value: "REPLACEMENT", label: "Replacement of an existing system" },
          ],
        },
      ],
    },
    {
      id: "part2",
      title: "Part 2: System details",
      fields: [
        ...domesticSystemFields(),
        { type: "select", name: "mainsSupply", label: "Mains supply to the system", options: MAINS_SUPPLY, required: true, width: "half" },
        { type: "text", name: "standbySupply", label: "Standby supply", placeholder: "e.g. 10-year sealed lithium", required: true, width: "half" },
        { type: "textarea", name: "scope", label: "Description of the system", required: true, rows: 2, placeholder: "e.g. Two-storey rented house, five radio-interlinked alarms" },
      ],
    },
    {
      id: "part3",
      title: "Part 3: Commissioning (Clause 23.3)",
      description: LEGEND,
      fields: [
        check("siting", "Alarms and detectors sited as BS 5839-6 and the manufacturer recommend"),
        check("detectorTypes", "Suitable type of detector in each room (e.g. heat in kitchens, smoke in circulation areas)"),
        check("testButtons", "Test button of every alarm operated"),
        check("allDevicesOperate", "All alarm and warning devices operate when a fire signal is given (interconnection confirmed)"),
        check("silencing", "Silencing / hush facility checked"),
        yesNo("manufacturerProcedure", "Smoke and heat tests replaced by the manufacturer's inspection and test procedure", {
          help: "Answer Yes only if the alarm manufacturer's siting and installation instructions give an alternative test procedure that you followed.",
        }),
        { ...check("smokeTest", "Each smoke detector or alarm tested with simulated smoke or test aerosol"), showIf: { field: "manufacturerProcedure", equals: "NO" } },
        { ...check("heatTest", "Each heat detector or alarm tested with a suitable heat source"), showIf: { field: "manufacturerProcedure", equals: "NO" } },
        check(
          "soundLevel",
          "Sound pressure level of at least 85 dB(A) at the doorway of each bedroom with the door open, or an alarm or sounder within the bedroom (Clause 13.2 e)",
        ),
        { type: "number", name: "lowestSoundLevel", label: "Lowest bedroom doorway reading", unit: "dB(A)", decimals: 0, min: 0, max: 140, width: "third" },
        { type: "text", name: "soundMeter", label: "Sound level meter make / model", width: "third", placeholder: "N/A", help: "BS EN 61672 Class 2, A-weighted, slow response." },
        { type: "text", name: "soundMeterSerial", label: "Meter serial no.", width: "third", placeholder: "N/A" },
        check("dedicatedCircuit", "Mains supply taken from a suitable circuit (separately protected or regularly used lighting circuit)", "Mark N/A for battery-only (Grade F) systems."),
        check("deviceLabelled", "Protective device for the alarm circuit labelled at the consumer unit", "Mark N/A for battery-only (Grade F) systems."),
        check("mainsFailure", "Audible and visual indication of mains failure confirmed", "Mark N/A for battery-only (Grade F) systems."),
        check("standby", "System operates on its standby supply with the mains isolated", "Mark N/A for battery-only (Grade F) systems."),
        check("controlEquipment", "Central control equipment, indicators and fault warnings operate correctly", "Grade C only. Otherwise mark N/A."),
        check("ancillary", "Ancillary devices (deaf-alerting devices, telecare or ARC link) operate correctly", "Mark N/A if none fitted."),
        {
          type: "text",
          name: "electricalCertNo",
          label: "Electrical Installation Certificate / Minor Works Certificate no. (BS 7671)",
          required: true,
          showIf: { field: "mainsSupply", equals: ["DEDICATED", "LIGHTING", "OTHER"] },
        },
        {
          type: "radio",
          name: "systemOperational",
          label: "Result of commissioning",
          required: true,
          options: [
            { value: "OPERATIONAL", label: "The entire system has been tested and operates satisfactorily" },
            { value: "NOT_OPERATIONAL", label: "System not fully operational – see observations" },
          ],
        },
      ],
    },
    {
      id: "part4",
      title: "Part 4: Device schedule",
      fields: [
        {
          type: "table",
          name: "devices",
          label: "Alarms and devices installed and tested",
          required: true,
          minRows: 1,
          maxRows: 200,
          addLabel: "Add device",
          columns: [
            { type: "text", name: "deviceId", label: "ID", required: true },
            { type: "select", name: "deviceType", label: "Device type", required: true, options: DOMESTIC_DEVICE_TYPES },
            { type: "text", name: "location", label: "Location", required: true },
            { type: "select", name: "power", label: "Power", required: true, options: DOMESTIC_POWER },
            { type: "text", name: "replaceBy", label: "Replace by", placeholder: "e.g. 11/2036" },
            {
              type: "select",
              name: "result",
              label: "Test result",
              required: true,
              options: [
                { value: "PASS", label: "Pass" },
                { value: "FAIL", label: "Fail" },
                { value: "NA", label: "N/A" },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "part5",
      title: "Part 5: User instructions (Clause 24)",
      fields: [
        {
          type: "checklist",
          name: "userInstructions",
          label: "Written information supplied on",
          required: true,
          options: [
            { value: "OPERATION", label: "How the system works" },
            { value: "FIRE_ACTION", label: "What to do when the fire alarm sounds" },
            { value: "FALSE_ALARMS", label: "How to avoid false alarms, and what to do if one happens" },
            { value: "CO_WARNING", label: "Carbon monoxide alarm signals should not be assumed to be false" },
            { value: "TESTING", label: "Routine testing by the occupier" },
            { value: "SERVICING", label: "Servicing, maintenance and battery / alarm replacement" },
            { value: "CLEAR_SPACE", label: "Keeping the space around detectors clear" },
            { value: "LITHIUM", label: "Precautions with lithium batteries" },
            { value: "VACANT", label: "Checking the system after the dwelling has been empty" },
            { value: "PAINT", label: "Avoiding paint or decorating contamination of detectors" },
            { value: "DRAWING", label: "As-fitted drawing or location plan" },
          ],
        },
        { type: "text", name: "instructionsGivenTo", label: "Instructions supplied to", required: true, width: "half", placeholder: "Occupier, or owner / landlord where the dwelling is let" },
        { type: "date", name: "instructionsDate", label: "Date supplied", required: true, notFuture: true, width: "half" },
      ],
    },
    {
      id: "part6",
      title: "Part 6: Observations",
      fields: [
        { type: "textarea", name: "observations", label: "Limitations / observations", rows: 3, placeholder: "N/A" },
        { type: "photos", name: "photos", label: "Photos", maxPhotos: 12 },
      ],
    },
    {
      id: "part7",
      title: "Part 7: Maintenance",
      fields: [
        { type: "note", name: "maintenanceText", label: "Maintenance", text: MAINTENANCE_NOTE },
        yesNo("servicingAgreed", "Periodic servicing by TechVu agreed with the client", {
          help: "Yes starts a service schedule with reminders. Needed for sheltered housing and telecare-connected systems.",
        }),
        { type: "auto", name: "nextServiceDue", label: "Next service due", format: "month", showIf: { field: "servicingAgreed", equals: "YES" } },
      ],
    },
    {
      id: "part8",
      title: "Part 8: Certification of design, installation and commissioning",
      fields: [
        {
          type: "note",
          name: "certText",
          label: "Certification",
          text: "I/We, being the competent person(s) responsible for the work ticked below, certify that the fire detection and fire alarm system described in Part 2 complies, to the best of my/our knowledge and belief, with the recommendations of BS 5839-6:2019+A1:2020 for the design, installation and/or commissioning of a system of the grade and category stated, except for the variations, if any, recorded below. The extent of liability of the signatory(s) is limited to the system described in Part 2 and to the work for which they were responsible.",
        },
        {
          type: "checklist",
          name: "workCovered",
          label: "Work for which the signatory is responsible",
          required: true,
          options: [
            { value: "DESIGN", label: "Design" },
            { value: "INSTALLATION", label: "Installation" },
            { value: "COMMISSIONING", label: "Commissioning" },
          ],
        },
        yesNo("hasVariations", "Variations from the recommendations of BS 5839-6"),
        {
          type: "table",
          name: "variations",
          label: "Details of the variations",
          help: "For example a lower grade or category than BS 5839-6 Table 1 recommends, agreed with the client beforehand.",
          required: true,
          minRows: 1,
          maxRows: 50,
          addLabel: "Add variation",
          showIf: { field: "hasVariations", equals: "YES" },
          columns: [
            { type: "text", name: "clause", label: "Clause no." },
            { type: "text", name: "details", label: "Details of the variation", required: true },
          ],
        },
        { type: "text", name: "engineerName", label: "Name", required: true, width: "half" },
        { type: "text", name: "engineerPosition", label: "Position / qualification", width: "half" },
        { type: "signature", name: "engineerSignature", label: "Signature", required: true, width: "half" },
        { type: "date", name: "engineerSignedDate", label: "Date signed", required: true, notFuture: true, width: "half" },
        { type: "text", name: "forOnBehalfOf", label: "For and on behalf of", required: true },
        { type: "checkbox", name: "hasSecondSignatory", label: "Another person was responsible for part of the work", pdfHidden: true },
        { type: "text", name: "engineer2Name", label: "Second signatory name", required: true, width: "half", showIf: { field: "hasSecondSignatory", equals: true } },
        { type: "text", name: "engineer2Responsibility", label: "Responsible for", placeholder: "e.g. Design", required: true, width: "half", showIf: { field: "hasSecondSignatory", equals: true } },
        { type: "signature", name: "engineer2Signature", label: "Second signatory signature", required: true, width: "half", showIf: { field: "hasSecondSignatory", equals: true } },
        { type: "date", name: "engineer2Date", label: "Date", required: true, notFuture: true, width: "half", showIf: { field: "hasSecondSignatory", equals: true } },
        { type: "checkbox", name: "customerUnavailable", label: "No client acceptance signature", help: "Untick to capture the client's signature on handover", pdfHidden: true },
        { type: "text", name: "customerName", label: "Received by (client)", required: true, width: "half", showIf: { field: "customerUnavailable", equals: false } },
        { type: "signature", name: "customerSignature", label: "Client signature", required: true, width: "half", showIf: { field: "customerUnavailable", equals: false } },
      ],
    },
  ],
  pdfFooterNotes: [
    "This certificate is for a new system or new work on a Grade C, D or F system in domestic premises, not for periodic inspection and servicing. A mains-powered system should also have a BS 7671 electrical certificate. Each signatory certifies only the work shown against them in Part 8.",
    "Keep this certificate safe with the user instructions and show it to anyone who later inspects, services or alters the system. Never disconnect an alarm because of false alarms – ask a competent person for advice.",
  ],
};
