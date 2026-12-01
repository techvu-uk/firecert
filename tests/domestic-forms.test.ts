import { describe, expect, it } from "vitest";
import { getForm } from "@/forms/registry";
import { validateForm } from "@/forms/validate";
import { completeDomesticCommissioning, completeDomesticInspection } from "./fixtures";

const TODAY = "2026-11-09";
const commissioning = getForm("bs5839-6-commissioning");
const inspection = getForm("bs5839-6-inspection-servicing");
const optionsOf = (def: typeof commissioning, name: string) => {
  const f = def.sections.flatMap((s) => s.fields).find((x) => x.name === name);
  return f && "options" in f ? f.options.map((o) => o.value) : [];
};
type Effect = (d: Record<string, unknown>) => string;

describe("BS 5839-6 domestic certificates", () => {
  it("example certificates validate for issue", () => {
    expect(validateForm(commissioning, completeDomesticCommissioning, "issue", TODAY).errors).toEqual({});
    expect(validateForm(inspection, completeDomesticInspection, "issue", TODAY).errors).toEqual({});
  });

  it("covers Grades C, D and F only (Grade A uses the BS 5839-1 certificates; B and E withdrawn)", () => {
    expect(optionsOf(commissioning, "grade")).toEqual(["C", "D1", "D2", "F1", "F2"]);
    expect(optionsOf(inspection, "grade")).toEqual(["C", "D1", "D2", "F1", "F2"]);
    expect(validateForm(commissioning, { ...completeDomesticCommissioning, grade: "A" }, "issue", TODAY).errors.grade).toBeDefined();
  });

  it("requires grade and category", () => {
    const r = validateForm(commissioning, { ...completeDomesticCommissioning, grade: "", lifeCategory: "" }, "issue", TODAY);
    expect(r.errors.grade).toBe("Required");
    expect(r.errors.lifeCategory).toBe("Required");
  });

  it("asks for protected areas only for Category LD2", () => {
    expect(validateForm(commissioning, { ...completeDomesticCommissioning, protectedAreas: "" }, "issue", TODAY).errors.protectedAreas).toBe("Required");
    const ld1 = validateForm(commissioning, { ...completeDomesticCommissioning, lifeCategory: "LD1", protectedAreas: "" }, "issue", TODAY);
    expect(ld1.errors).toEqual({});
  });

  it("asks for control equipment only on Grade C", () => {
    expect(validateForm(commissioning, completeDomesticCommissioning, "issue", TODAY).data.panelMakeModel).toBeUndefined();
    expect(validateForm(commissioning, { ...completeDomesticCommissioning, grade: "C" }, "issue", TODAY).errors.panelMakeModel).toBe("Required");
  });

  it("requires the electrical certificate number for mains systems only", () => {
    expect(validateForm(commissioning, { ...completeDomesticCommissioning, electricalCertNo: "" }, "issue", TODAY).errors.electricalCertNo).toBe("Required");
    const f1 = validateForm(commissioning, { ...completeDomesticCommissioning, grade: "F1", mainsSupply: "NA", electricalCertNo: "" }, "issue", TODAY);
    expect(f1.errors).toEqual({});
  });

  it("skips smoke / heat tests when the manufacturer's procedure is used", () => {
    const data = { ...completeDomesticCommissioning, manufacturerProcedure: "YES", smokeTest: undefined, heatTest: undefined };
    expect(validateForm(commissioning, data, "issue", TODAY).errors).toEqual({});
    expect(validateForm(commissioning, { ...data, manufacturerProcedure: "NO" }, "issue", TODAY).errors.smokeTest).toBe("Required");
  });

  it("requires user instructions and who they were given to (Clause 24)", () => {
    const r = validateForm(commissioning, { ...completeDomesticCommissioning, userInstructions: [], instructionsGivenTo: "" }, "issue", TODAY);
    expect(r.errors.userInstructions).toBeDefined();
    expect(r.errors.instructionsGivenTo).toBe("Required");
  });

  it("requires a second signature only when another person did part of the work", () => {
    const r = validateForm(commissioning, { ...completeDomesticCommissioning, hasSecondSignatory: true }, "issue", TODAY);
    expect(r.errors.engineer2Signature).toBeDefined();
    expect(r.errors.engineer2Responsibility).toBe("Required");
  });

  it("requires communal details only for mixed systems", () => {
    expect(validateForm(inspection, { ...completeDomesticInspection, communalGrade: "" }, "issue", TODAY).errors.communalGrade).toBe("Required");
    const single = validateForm(inspection, { ...completeDomesticInspection, mixedSystem: "NO" }, "issue", TODAY);
    expect(single.errors).toEqual({});
    expect(single.data.communalGrade).toBeUndefined();
  });

  it("requires a variation row when variations are recorded", () => {
    expect(validateForm(commissioning, { ...completeDomesticCommissioning, hasVariations: "YES" }, "issue", TODAY).errors.variations).toBeDefined();
  });

  it("caps the domestic service interval at 12 months", () => {
    expect(validateForm(inspection, { ...completeDomesticInspection, nextInspectionMonths: 24 }, "issue", TODAY).errors.nextInspectionMonths).toMatch(/no more than 12/);
  });

  it("requires a comment on a failed item", () => {
    expect(validateForm(inspection, { ...completeDomesticInspection, d03: { result: "FAIL" } }, "issue", TODAY).errors["d03.note"]).toBeDefined();
  });

  it("only starts a service schedule when servicing is agreed (Table 3)", () => {
    const install = commissioning.scheduleEffect as Effect;
    expect(install({ servicingAgreed: "YES" })).toBe("start-schedule");
    expect(install({ servicingAgreed: "NO" })).toBe("none");
    const service = inspection.scheduleEffect as Effect;
    expect(service({ visitKind: "ROUTINE" })).toBe("complete-service");
    expect(service({ visitKind: "ADDITIONAL" })).toBe("none");
  });

  it("prefills category and grade from the site record when they match", () => {
    const ctx = {
      today: TODAY,
      site: { name: "", address: "", postcode: "", systemCategory: "LD2 Grade D1", systemType: "", panelMake: "", panelModel: "", panelLocation: "", zoneCount: null, arcConnected: false, arcDetails: "", serviceIntervalMonths: 12 },
      customer: { name: "", accountRef: "" },
      contact: { name: "", phone: "", email: "" },
      engineer: { name: "A", position: "", qualification: "" },
      company: { name: "Techvu Ltd" },
      previousCertificates: {},
    };
    const p = inspection.prefill!(ctx);
    expect(p.lifeCategory).toBe("LD2");
    expect(p.grade).toBe("D1");
    expect(p.nextInspectionMonths).toBe(12);
    const other = inspection.prefill!({ ...ctx, site: { ...ctx.site, systemCategory: "L2 Grade A" } });
    expect(other.lifeCategory).toBeUndefined();
    expect(other.grade).toBeUndefined();
    expect(validateForm(inspection, other, "draft", TODAY).ok).toBe(true);
    expect(validateForm(commissioning, commissioning.prefill!(ctx), "draft", TODAY).ok).toBe(true);
  });
});

describe("site system types", () => {
  it("prefill interconnection from a residential site type", () => {
    const ctx = {
      today: TODAY,
      site: { name: "", address: "", postcode: "", systemCategory: "LD2 – Grade D1", systemType: "Mains alarms – radio interlink", panelMake: "", panelModel: "", panelLocation: "", zoneCount: null, arcConnected: false, arcDetails: "", serviceIntervalMonths: 12 },
      customer: { name: "", accountRef: "" },
      contact: { name: "", phone: "", email: "" },
      engineer: { name: "A", position: "", qualification: "" },
      company: { name: "Techvu Ltd" },
      previousCertificates: {},
    };
    expect(inspection.prefill!(ctx).interconnection).toBe("RADIO");
    expect(inspection.prefill!({ ...ctx, site: { ...ctx.site, systemType: "Addressable" } }).interconnection).toBeUndefined();
  });
});

describe("premises type", () => {
  it("builds and reads residential categories", async () => {
    const { buildResidentialCategory, parseResidentialCategory, looksResidential } = await import("@/lib/premises");
    expect(buildResidentialCategory("D1", "LD2", "NONE")).toBe("LD2 – Grade D1");
    expect(buildResidentialCategory("C", "LD1", "PD2")).toBe("LD1/PD2 – Grade C");
    expect(parseResidentialCategory("LD1/PD2 – Grade C")).toEqual({ grade: "C", life: "LD1", property: "PD2" });
    expect(looksResidential("LD3 – Grade F1")).toBe(true);
    expect(looksResidential("L2/M")).toBe(false);
  });

  it("stores residential sites without zones, and panel details only for Grade A / C", async () => {
    const { siteSchema } = await import("@/server/validation");
    const base = { name: "Flat 2", addressLines: "1 Road", postcode: "W1 1AA", contactName: "", contactEmail: "", contactPhone: "", systemType: "Mains alarms – radio interlink", panelMake: "X", panelModel: "Y", panelLocation: "Hall", zoneCount: "3", arcConnected: "", arcDetails: "", serviceIntervalMonths: "12", assignedEngineerId: "", accessNotes: "", nextServiceDue: "", nextElDue: "" };
    const d1 = siteSchema.parse({ ...base, premisesType: "RESIDENTIAL", residentialGrade: "D1", residentialLife: "LD2", residentialProperty: "NONE" });
    expect(d1.systemCategory).toBe("LD2 – Grade D1");
    expect(d1.panelMake).toBe("");
    expect(d1.zoneCount).toBeNull();
    const c = siteSchema.parse({ ...base, premisesType: "RESIDENTIAL", residentialGrade: "C", residentialLife: "LD1", residentialProperty: "NONE" });
    expect(c.panelMake).toBe("X");
    expect(c.zoneCount).toBeNull();
    expect(siteSchema.safeParse({ ...base, premisesType: "RESIDENTIAL", residentialGrade: "", residentialLife: "" }).success).toBe(false);
    // Hidden panel / zone fields are not sent by the browser for Grade D
    const { panelMake: _a, panelModel: _b, panelLocation: _c, zoneCount: _d, ...noPanel } = base;
    expect(siteSchema.safeParse({ ...noPanel, premisesType: "RESIDENTIAL", residentialGrade: "D1", residentialLife: "LD3" }).success).toBe(true);
    const commercial = siteSchema.parse({ ...base, premisesType: "COMMERCIAL", systemCategory: "L2" });
    expect(commercial).toMatchObject({ systemCategory: "L2", panelMake: "X", zoneCount: 3 });
  });

  it("offers certificates that match the site", async () => {
    const { formsForSite } = await import("@/forms/registry");
    const res = formsForSite({ premisesType: "RESIDENTIAL", systemCategory: "LD2 – Grade D1" });
    expect(res.primary.map((f) => f.id).slice(0, 2)).toEqual(["bs5839-6-commissioning", "bs5839-6-inspection-servicing"]);
    expect(res.primary.map((f) => f.id)).toContain("bs5266-periodic-inspection");
    expect(res.other.map((f) => f.id)).toContain("bs5839-inspection-servicing");
    const com = formsForSite({ premisesType: "COMMERCIAL", systemCategory: "L2" });
    expect(com.primary.map((f) => f.id)).toContain("bs5839-inspection-servicing");
    expect(com.other.map((f) => f.id)).toEqual(["bs5839-6-commissioning", "bs5839-6-inspection-servicing"]);
    const gradeA = formsForSite({ premisesType: "RESIDENTIAL", systemCategory: "LD1 – Grade A" });
    expect(gradeA.primary.map((f) => f.id)).toContain("bs5839-inspection-servicing");
  });
});
