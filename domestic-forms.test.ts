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

describe("site category suggestions", () => {
  it("include every domestic grade and prefill the domestic forms", async () => {
    const { SYSTEM_CATEGORIES } = await import("@/server/validation");
    for (const g of ["C", "D1", "D2", "F1", "F2"]) expect(SYSTEM_CATEGORIES).toContain(`LD2 – Grade ${g}`);
    expect(SYSTEM_CATEGORIES).toContain("L2"); // BS 5839-1 options unchanged
    const ctx = {
      today: TODAY,
      site: { name: "", address: "", postcode: "", systemCategory: "LD3 – Grade F1", systemType: "", panelMake: "", panelModel: "", panelLocation: "", zoneCount: null, arcConnected: false, arcDetails: "", serviceIntervalMonths: 12 },
      customer: { name: "", accountRef: "" },
      contact: { name: "", phone: "", email: "" },
      engineer: { name: "A", position: "", qualification: "" },
      company: { name: "Techvu Ltd" },
      previousCertificates: {},
    };
    const p = commissioning.prefill!(ctx);
    expect(p.lifeCategory).toBe("LD3");
    expect(p.grade).toBe("F1");
  });
});
