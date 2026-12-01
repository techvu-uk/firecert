import { describe, expect, it } from "vitest";
import { customerSchema, settingsSchema, siteSchema, userSchema, portalUserSchema } from "@/server/validation";
import { zodErrors } from "@/lib/action-state";

const errs = (r: { success: boolean; error?: { issues: readonly { path: readonly PropertyKey[]; message: string }[] } }) =>
  r.success ? {} : zodErrors(r.error!.issues);

const customer = {
  name: "Acme Ltd", accountRef: "", addressLines: "1 High St", postcode: "W1 1AA", contactName: "Jane",
  contactEmail: "jane@acme.example", contactPhone: "07700 900123", notifyEmail: "on", notes: "",
};

describe("office form validation", () => {
  it("accepts a valid customer and reads checkboxes", () => {
    const r = customerSchema.safeParse(customer);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.notifyEmail).toBe(true);
      expect(r.data.notifySms).toBe(false);
    }
  });
  it("rejects bad email/phone and requires a phone for SMS", () => {
    expect(errs(customerSchema.safeParse({ ...customer, contactEmail: "nope" })).contactEmail).toBeDefined();
    expect(errs(customerSchema.safeParse({ ...customer, contactPhone: "abc" })).contactPhone).toMatch(/phone/);
    expect(errs(customerSchema.safeParse({ ...customer, contactPhone: "", notifySms: "on" })).contactPhone).toMatch(/SMS/);
    expect(errs(customerSchema.safeParse({ ...customer, name: "  " })).name).toBe("Required");
  });
  it("validates sites", () => {
    const site = {
      name: "Acme House", addressLines: "22 Station Rd", postcode: "CR0 2AA", contactName: "", contactEmail: "", contactPhone: "",
      systemCategory: "L2 – Grade A", systemType: "Wireless", panelMake: "Ajax", panelModel: "", panelLocation: "", zoneCount: "",
      arcDetails: "", serviceIntervalMonths: "6", assignedEngineerId: "", accessNotes: "", nextServiceDue: "", nextElDue: "2027-01-01",
    };
    const r = siteSchema.safeParse(site);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.zoneCount).toBeNull();
      expect(r.data.serviceIntervalMonths).toBe(6);
      expect(r.data.arcConnected).toBe(false);
    }
    expect(errs(siteSchema.safeParse({ ...site, serviceIntervalMonths: "30" })).serviceIntervalMonths).toBeDefined();
    expect(errs(siteSchema.safeParse({ ...site, zoneCount: "2.5" })).zoneCount).toBeDefined();
    expect(errs(siteSchema.safeParse({ ...site, nextServiceDue: "tomorrow" })).nextServiceDue).toBeDefined();
  });
  it("validates staff and portal users", () => {
    const u = { name: "Sam", email: "SAM@Example.com ", phone: "", role: "ENGINEER", position: "", qualification: "", active: "on" };
    const r = userSchema.safeParse(u);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.email).toBe("sam@example.com");
    expect(errs(userSchema.safeParse({ ...u, role: "CUSTOMER" })).role).toBeDefined();
    expect(errs(portalUserSchema.safeParse({ name: "x", email: "bad" })).email).toBeDefined();
  });
  it("validates settings", () => {
    const s = { name: "Techvu Ltd", addressLines: "", phone: "", email: "", website: "", certificationBody: "", certificationNo: "",
      certPrefix: "tv", defaultServiceMonths: "6", tagline: "", companyRegNo: "16940054", mobile: "07491 391228" };
    const r = settingsSchema.safeParse(s);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.certPrefix).toBe("TV");
    expect(errs(settingsSchema.safeParse({ ...s, certPrefix: "TV-1" })).certPrefix).toBeDefined();
  });
});
