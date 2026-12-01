/**
 * Building blocks for the domestic (BS 5839-6:2019+A1:2020) certificates: grades, categories and
 * the property / system details that both domestic forms share.
 * Kept separate from shared.ts so the BS 5839-1 forms are not affected.
 *
 * Grade A systems in dwellings use BS 5839-1 type certificates (BS 5839-6 Annex D), so the
 * domestic forms here cover Grades C, D and F (Annex E and Annex H).
 */
import type { Field, Option, PrefillContext } from "../types";
import { yesNo } from "./shared";

/** All grades in BS 5839-6:2019+A1:2020 (Grades B and E were withdrawn in 2019). */
export const DOMESTIC_GRADES: Option[] = [
  { value: "A", label: "Grade A – control and indicating equipment, detectors, sounders and call points (BS 5839-1 type equipment)" },
  { value: "C", label: "Grade C – detectors and sounders with central control and a standby supply" },
  { value: "D1", label: "Grade D1 – mains-powered alarms with a tamper-proof standby battery" },
  { value: "D2", label: "Grade D2 – mains-powered alarms with a user-replaceable standby battery" },
  { value: "F1", label: "Grade F1 – battery-powered alarms with a tamper-proof battery" },
  { value: "F2", label: "Grade F2 – battery-powered alarms with a user-replaceable battery" },
];

/** Grades covered by the domestic certificates (Annex E / Annex H). */
export const DOMESTIC_GRADES_CDF: Option[] = DOMESTIC_GRADES.filter((g) => g.value !== "A");

/** Life protection categories. */
export const DOMESTIC_LIFE_CATEGORIES: Option[] = [
  { value: "LD1", label: "LD1 – detection in all areas where a fire might start, other than bathrooms and shower rooms" },
  { value: "LD2", label: "LD2 – escape routes plus the rooms or areas of higher fire risk" },
  { value: "LD3", label: "LD3 – circulation areas forming part of the escape routes" },
  { value: "NONE", label: "None – property protection only" },
];

/** Property protection categories. */
export const DOMESTIC_PROPERTY_CATEGORIES: Option[] = [
  { value: "NONE", label: "None" },
  { value: "PD1", label: "PD1 – detection in all areas where a fire might start" },
  { value: "PD2", label: "PD2 – detection only in defined rooms or areas of high fire risk" },
];

export const PROPERTY_TYPES: Option[] = [
  { value: "OWNER_OCCUPIED", label: "Owner-occupied single-family dwelling" },
  { value: "RENTED", label: "Rented single-family dwelling (private or social)" },
  { value: "HMO", label: "House in multiple occupation (HMO)" },
  { value: "FLAT_BLOCK", label: "Flat in a purpose-built block" },
  { value: "SHELTERED", label: "Sheltered housing" },
  { value: "SUPPORTED", label: "Supported housing" },
  { value: "OTHER", label: "Other (describe in scope)" },
];

export const INTERCONNECTION: Option[] = [
  { value: "HARDWIRED", label: "Hard-wired interlink" },
  { value: "RADIO", label: "Radio (wireless) interlink" },
  { value: "PANEL", label: "Via central control equipment (Grade C)" },
  { value: "MIXED", label: "Mixture of wired and radio" },
  { value: "NONE", label: "Not interconnected (single alarm)" },
];

export const MAINS_SUPPLY: Option[] = [
  { value: "DEDICATED", label: "Separately protected circuit at the consumer unit" },
  { value: "LIGHTING", label: "Regularly used local lighting circuit" },
  { value: "OTHER", label: "Other (describe in comments)" },
  { value: "NA", label: "N/A – battery-only system (Grade F)" },
];

/** Property and system details shared by both domestic certificates. */
export const domesticSystemFields = (): Field[] => [
  { type: "select", name: "propertyType", label: "Type of premises", options: PROPERTY_TYPES, required: true, width: "half" },
  { type: "number", name: "storeys", label: "Number of storeys (including basement)", decimals: 0, min: 1, max: 50, width: "half" },
  yesNo("telecare", "System connected to a telecare service or alarm receiving centre", { width: "half" }),
  {
    type: "select",
    name: "grade",
    label: "Grade of system",
    options: DOMESTIC_GRADES_CDF,
    required: true,
    help: "Grade A systems in dwellings are certified on the BS 5839-1 certificates (BS 5839-6 Annex D).",
  },
  { type: "select", name: "lifeCategory", label: "Category – life protection", options: DOMESTIC_LIFE_CATEGORIES, required: true, width: "half" },
  { type: "select", name: "propertyCategory", label: "Category – property protection", options: DOMESTIC_PROPERTY_CATEGORIES, required: true, width: "half" },
  {
    type: "textarea",
    name: "protectedAreas",
    label: "Rooms and areas protected (Category LD2)",
    rows: 2,
    required: true,
    placeholder: "e.g. Hall, landing, kitchen (heat) and living room",
    showIf: { field: "lifeCategory", equals: "LD2" },
  },
  { type: "select", name: "interconnection", label: "Interconnection", options: INTERCONNECTION, required: true, width: "half" },
  { type: "text", name: "alarmMakeModel", label: "Alarm / detector make and model", required: true, width: "half", placeholder: "e.g. Aico Ei3016" },
  {
    type: "text",
    name: "panelMakeModel",
    label: "Central control equipment make / model",
    required: true,
    width: "half",
    showIf: { field: "grade", equals: "C" },
  },
  {
    type: "text",
    name: "panelLocation",
    label: "Central control equipment location",
    width: "half",
    showIf: { field: "grade", equals: "C" },
  },
  yesNo("mixedSystem", "Separate communal system as well (mixed system, e.g. HMO or sheltered housing)"),
  {
    type: "select",
    name: "communalGrade",
    label: "Communal system – grade",
    options: DOMESTIC_GRADES.filter((g) => ["A", "C", "D1", "D2"].includes(g.value)),
    required: true,
    width: "half",
    showIf: { field: "mixedSystem", equals: "YES" },
  },
  {
    type: "text",
    name: "communalCategory",
    label: "Communal system – category",
    placeholder: "e.g. LD2 (BS 5839-1 L2)",
    required: true,
    width: "half",
    showIf: { field: "mixedSystem", equals: "YES" },
  },
  {
    type: "note",
    name: "communalNote",
    label: "Communal system",
    text: "The communal system is not covered by this certificate. A Grade A communal system should have its own BS 5839-1 certificate.",
    showIf: { field: "mixedSystem", equals: "YES" },
  },
];

const INTERCONNECTION_FROM_SITE: Record<string, string> = {
  "Mains alarms – hard-wired interlink": "HARDWIRED",
  "Mains alarms – radio interlink": "RADIO",
  "Battery alarms – radio interlink": "RADIO",
  "Battery alarms – not interlinked": "NONE",
  "Grade C – central control": "PANEL",
  "Grade A – panel system": "PANEL",
};

/** Prefill domestic details from the site record where they match a known value. */
export function prefillDomesticSystem(ctx: PrefillContext) {
  const cat = String(ctx.site.systemCategory ?? "").toUpperCase();
  const life = cat.match(/\bLD[123]\b/)?.[0];
  const prop = cat.match(/\bPD[12]\b/)?.[0];
  const grade = cat.match(/\bGRADE\s*(C|D1|D2|F1|F2)\b/)?.[1];
  const interconnection = INTERCONNECTION_FROM_SITE[ctx.site.systemType];
  return {
    ...(interconnection ? { interconnection } : {}),
    ...(life ? { lifeCategory: life } : {}),
    propertyCategory: prop ?? "NONE",
    ...(grade ? { grade } : {}),
    telecare: "NO",
    mixedSystem: "NO",
  };
}

export const DOMESTIC_DEVICE_TYPES: Option[] = [
  "Smoke alarm (optical)",
  "Smoke alarm (ionisation)",
  "Multi-sensor alarm",
  "Heat alarm",
  "Carbon monoxide alarm",
  "Combined smoke / CO alarm",
  "Combined heat / CO alarm",
  "Smoke detector (Grade C system)",
  "Heat detector (Grade C system)",
  "Sounder",
  "Alarm control unit / test-hush switch",
  "Radio interlink module / base",
  "Deaf-alerting device (strobe / vibrating pad)",
  "Central control equipment",
  "Other",
].map((v) => ({ value: v, label: v }));

export const DOMESTIC_POWER: Option[] = [
  "Mains + sealed lithium",
  "Mains + rechargeable",
  "Mains + replaceable battery",
  "Sealed lithium only",
  "Replaceable battery only",
  "Powered from control equipment",
].map((v) => ({ value: v, label: v }));

export const MAINTENANCE_NOTE =
  "BS 5839-6 Table 3: the occupier should test Grade C, D and F systems at least monthly (test button, or at the control equipment for Grade C). Servicing by a competent person is recommended every 12 months in sheltered housing and telecare-connected systems; otherwise Grade C systems should be serviced as the manufacturer recommends. Replace batteries as the manufacturer recommends or when a low-battery warning appears, whichever is sooner, and replace alarms by their replacement date.";
