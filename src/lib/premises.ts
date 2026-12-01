/**
 * Commercial (BS 5839-1) and residential (BS 5839-6) sites.
 * A residential site stores its category and grade together in `systemCategory`,
 * e.g. "LD2 – Grade D1" or "LD2/PD2 – Grade C", so certificates can prefill from it.
 */
export const PREMISES_TYPES = [
  { value: "COMMERCIAL", label: "Commercial / non-domestic – BS 5839-1" },
  { value: "RESIDENTIAL", label: "Residential / domestic – BS 5839-6" },
] as const;
export type PremisesType = (typeof PREMISES_TYPES)[number]["value"];

export const premisesLabel = (t: string) => PREMISES_TYPES.find((p) => p.value === t)?.label ?? PREMISES_TYPES[0].label;

export const COMMERCIAL_CATEGORIES = ["M", "L1", "L2", "L3", "L4", "L5", "P1", "P2", "L1/M", "L2/M", "L3/M", "L4/M", "L5/M", "P1/M", "P2/M"];

export const RESIDENTIAL_GRADES = [
  { value: "A", label: "Grade A – panel system (BS 5839-1 type equipment)" },
  { value: "C", label: "Grade C – detectors and sounders with central control" },
  { value: "D1", label: "Grade D1 – mains alarms, sealed standby battery" },
  { value: "D2", label: "Grade D2 – mains alarms, replaceable standby battery" },
  { value: "F1", label: "Grade F1 – battery alarms, sealed battery" },
  { value: "F2", label: "Grade F2 – battery alarms, replaceable battery" },
];
export const RESIDENTIAL_LIFE = [
  { value: "LD1", label: "LD1 – all areas where a fire might start" },
  { value: "LD2", label: "LD2 – escape routes + higher-risk rooms" },
  { value: "LD3", label: "LD3 – escape routes only" },
  { value: "NONE", label: "None (property protection only)" },
];
export const RESIDENTIAL_PROPERTY = [
  { value: "NONE", label: "None" },
  { value: "PD1", label: "PD1 – throughout" },
  { value: "PD2", label: "PD2 – high-risk rooms only" },
];

/** Grades that have a control panel / central control equipment. */
export const PANEL_GRADES = ["A", "C"];

export const RESIDENTIAL_SYSTEM_TYPES = [
  "Mains alarms – hard-wired interlink",
  "Mains alarms – radio interlink",
  "Battery alarms – radio interlink",
  "Battery alarms – not interlinked",
  "Grade C – central control",
  "Grade A – panel system",
].map((v) => ({ value: v, label: v }));

export function buildResidentialCategory(grade: string, life: string, property: string): string {
  const parts = [life, property].filter((p) => p && p !== "NONE");
  const cat = parts.join("/");
  if (!grade) return cat;
  return cat ? `${cat} – Grade ${grade}` : `Grade ${grade}`;
}

export function parseResidentialCategory(value: string | null | undefined) {
  const s = String(value ?? "").toUpperCase();
  return {
    grade: s.match(/\bGRADE\s*(A|C|D1|D2|F1|F2)\b/)?.[1] ?? "",
    life: s.match(/\bLD[123]\b/)?.[0] ?? "",
    property: s.match(/\bPD[12]\b/)?.[0] ?? "NONE",
  };
}

/** Best guess for sites created before the premises type existed. */
export function looksResidential(category: string | null | undefined) {
  return /\b(LD[123]|PD[12])\b|\bGRADE\s*[CDF]/i.test(String(category ?? ""));
}
