/**
 * Sets up the database for first use.
 *
 *   npm run db:seed -- --admin you@company.co.uk "Your Name"   create the first admin (prints a set-password link)
 *   npm run db:seed -- --demo                                  load demo data for trying the app (NOT for production)
 */
import "./load-env";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../src/db/schema";
import { addDaysISO, addMonthsISO, todayISO } from "../src/lib/dates";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool, { schema });
const { activities, authTokens, bookings, companySettings, counters, customers, leads, projectNotes, projects, sites, tasks, users, visits } = schema;

async function createAdmin(email: string, name: string) {
  const [u] = await db
    .insert(users)
    .values({ email: email.toLowerCase(), name, role: "ADMIN" })
    .onConflictDoNothing()
    .returning();
  if (!u) {
    console.log(`A user with email ${email} already exists.`);
    return;
  }
  const raw = randomBytes(32).toString("base64url");
  await db.insert(authTokens).values({
    userId: u.id,
    type: "INVITE",
    tokenHash: createHash("sha256").update(raw).digest("hex"),
    expiresAt: new Date(Date.now() + 7 * 86400_000),
  });
  const url = `${(process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000").replace(/\/$/, "")}/set-password/${raw}`;
  console.log(`\nAdmin created: ${email}\nOpen this link to set your password (valid 7 days):\n\n  ${url}\n`);
}

async function demo() {
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(customers);
  if (Number(n) > 0) {
    console.log("Database already has customers – skipping demo data.");
    return;
  }
  const hash = await bcrypt.hash("Demo12345!", 12);
  await db
    .insert(companySettings)
    .values({
      id: "company",
      name: "Techvu Ltd",
      tagline: "Your Gate to Technology",
      addressLines: "30 Harman Court, Rectory Park Avenue, Northolt, UB5 6SS",
      phone: "020 4615 3656",
      mobile: "07491 391228",
      email: "info@techvu.co.uk",
      website: "www.techvu.co.uk",
      companyRegNo: "16940054",
      certPrefix: "TV",
    })
    .onConflictDoNothing();

  const [admin, eng1, eng2] = await db
    .insert(users)
    .values([
      { email: "admin@demo.test", name: "Office Admin", role: "ADMIN", passwordHash: hash, position: "Service Manager" },
      { email: "engineer@demo.test", name: "Sam Carter", role: "ENGINEER", passwordHash: hash, position: "Fire Alarm Engineer", qualification: "FIA Unit 3" },
      { email: "engineer2@demo.test", name: "Priya Shah", role: "ENGINEER", passwordHash: hash, position: "Senior Engineer", qualification: "FIA Units 1–4" },
    ])
    .returning();

  const today = todayISO();
  const custData = [
    { name: "Acme Property Management Ltd", accountRef: "ACME01", contactName: "Jane Holloway", contactEmail: "jane@acme.example", contactPhone: "07700 900123", postcode: "SW1A 1AA", addressLines: "1 Example Street\nLondon" },
    { name: "Greenfield Primary School", accountRef: "GRN02", contactName: "Mark Evans", contactEmail: "bursar@greenfield.example", contactPhone: "07700 900456", postcode: "CR0 1AB", addressLines: "School Lane\nCroydon" },
    { name: "Harbour View Care Home", accountRef: "HVC03", contactName: "Lisa Grant", contactEmail: "manager@harbourview.example", contactPhone: "07700 900789", postcode: "BN1 1AA", addressLines: "12 Marine Parade\nBrighton" },
  ];
  const custs = await db.insert(customers).values(custData).returning();

  const siteData = [
    { c: 0, name: "Acme House", addressLines: "22 Station Road\nCroydon", postcode: "CR0 2AA", systemCategory: "L2/M", systemType: "Addressable", panelMake: "Advanced", panelModel: "MxPro 5", panelLocation: "Main reception", zoneCount: 8, arcConnected: true, arcDetails: "Southern Monitoring – A12345", due: addMonthsISO(today, 0).replace(/-\d\d$/, "-01"), eng: eng1.id },
    { c: 0, name: "Acme Warehouse", addressLines: "Unit 7, Riverside Estate\nDartford", postcode: "DA1 5AA", systemCategory: "L3", systemType: "Conventional", panelMake: "C-TEC", panelModel: "CFP708", panelLocation: "Goods-in office", zoneCount: 6, arcConnected: false, arcDetails: "", due: addMonthsISO(today, 1), eng: eng1.id },
    { c: 1, name: "Greenfield Primary School", addressLines: "School Lane\nCroydon", postcode: "CR0 1AB", systemCategory: "L2/M", systemType: "Addressable", panelMake: "Gent", panelModel: "Vigilon", panelLocation: "Front office", zoneCount: 14, arcConnected: false, arcDetails: "", due: addMonthsISO(today, 3), eng: eng2.id },
    { c: 2, name: "Harbour View Care Home", addressLines: "12 Marine Parade\nBrighton", postcode: "BN1 1AA", systemCategory: "L1", systemType: "Addressable", panelMake: "Kentec", panelModel: "Syncro AS", panelLocation: "Nurses' station", zoneCount: 20, arcConnected: true, arcDetails: "Redcare – 99887", due: addMonthsISO(today, -1), eng: eng2.id },
  ];
  for (const s of siteData) {
    const { c, due, eng, ...rest } = s;
    const [site] = await db.insert(sites).values({ ...rest, customerId: custs[c].id, assignedEngineerId: eng }).returning();
    await db.insert(visits).values({ siteId: site.id, type: "SERVICE", status: "DUE", dueDate: due, engineerId: eng });
    if (s.c === 2) {
      // The care home also has emergency lighting on an annual schedule
      await db.insert(visits).values({ siteId: site.id, type: "SERVICE", serviceKind: "EMERGENCY_LIGHTING", status: "DUE", dueDate: addMonthsISO(today, 1), engineerId: eng });
    }
  }

  await db.insert(users).values({ email: "customer@demo.test", name: "Jane Holloway", role: "CUSTOMER", customerId: custs[0].id, passwordHash: hash });

  // Demo projects and tasks
  const siteRows = await db.select().from(sites);
  const siteOf = (name: string) => siteRows.find((x) => x.name === name)!;
  const projectData = [
    { title: "L2 fire alarm upgrade – Acme House", c: 0, site: "Acme House", stage: "IN_PROGRESS" as const, valuePence: 845000, start: -10, target: 14 },
    { title: "Warehouse beam detection", c: 0, site: "Acme Warehouse", stage: "QUOTED" as const, valuePence: 380000, start: 5, target: 40 },
    { title: "New annexe – emergency lighting", c: 1, site: "Greenfield Primary School", stage: "SURVEY" as const, valuePence: 260000, start: 2, target: 30 },
    { title: "Nurse call interface", c: 2, site: "Harbour View Care Home", stage: "ENQUIRY" as const, valuePence: null, start: 7, target: 60 },
  ];
  let pn = 0;
  for (const pd of projectData) {
    pn++;
    const site = siteOf(pd.site);
    const [pr] = await db
      .insert(projects)
      .values({
        number: `P-${String(pn).padStart(4, "0")}`,
        title: pd.title,
        customerId: custs[pd.c].id,
        siteId: site.id,
        stage: pd.stage,
        ownerId: admin.id,
        valuePence: pd.valuePence,
        startDate: addDaysISO(today, pd.start),
        targetDate: addDaysISO(today, pd.target),
        description: "Demo project.",
      })
      .returning();
    await db.insert(projectNotes).values({ projectId: pr.id, userId: admin.id, kind: "CREATED", body: "Project created" });
    if (pn === 1) {
      await db.insert(tasks).values([
        { title: "Order devices and cable", projectId: pr.id, customerId: custs[0].id, siteId: site.id, assigneeId: admin.id, createdById: admin.id, dueDate: addDaysISO(today, -12), status: "DONE", completedAt: new Date(), completedById: admin.id },
        { title: "First fix – cabling and containment", projectId: pr.id, customerId: custs[0].id, siteId: site.id, assigneeId: eng1.id, createdById: admin.id, dueDate: addDaysISO(today, -2), priority: "HIGH" },
        { title: "Confirm panel location with client", projectId: pr.id, customerId: custs[0].id, siteId: site.id, assigneeId: admin.id, createdById: admin.id, dueDate: today, checklist: [{ text: "Send drawing", done: true }, { text: "Get written OK", done: false }] },
        { title: "Second fix – devices and panel", projectId: pr.id, customerId: custs[0].id, siteId: site.id, assigneeId: eng1.id, createdById: admin.id, dueDate: addDaysISO(today, 5) },
        { title: "Commission and test system", projectId: pr.id, customerId: custs[0].id, siteId: site.id, assigneeId: eng1.id, createdById: admin.id, dueDate: addDaysISO(today, 10) },
      ]);
    }
  }
  await db.insert(counters).values({ key: "project", lastNumber: pn }).onConflictDoNothing();

  // Demo enquiries, timeline and diary
  const [l1, l2] = await db
    .insert(leads)
    .values([
      { number: "L-0001", status: "NEW", source: "WEBSITE", sourceDetail: "Website enquiry form", name: "Tom Baker", company: "Baker & Co Dental", email: "tom@bakerdental.example", phone: "07700 900321", postcode: "SE1 7PB", description: "New fire alarm for a two-storey dental practice, opening in March.", valuePence: 520000, ownerId: admin.id },
      { number: "L-0002", status: "CONTACTED", source: "TRADE_SITE", sourceDetail: "Checkatrade", name: "Sarah Lee", email: "sarah.lee@example.com", phone: "07700 900654", addressLines: "8 Elm Close\nBromley", postcode: "BR1 3AA", description: "Mains smoke alarms for a rented 3-bed house (landlord).", valuePence: 65000, ownerId: admin.id },
    ])
    .returning();
  await db.insert(counters).values({ key: "lead", lastNumber: 2 }).onConflictDoNothing();
  await db.insert(activities).values([
    { kind: "CALL", body: "Spoke to Sarah – wants Grade D1 LD2 interlinked alarms. Sending price.", leadId: l2.id, userId: admin.id },
    { kind: "CALL", body: "Jane asked about adding two call points on the first floor.", customerId: custs[0].id, userId: admin.id },
  ]);
  await db.insert(tasks).values([
    { title: "Reply to website enquiry from Tom Baker", leadId: l1.id, assigneeId: admin.id, createdById: admin.id, dueDate: today, priority: "HIGH" },
    { title: "Send Sarah the price for D1 alarms", leadId: l2.id, assigneeId: admin.id, createdById: admin.id, dueDate: addDaysISO(today, 1) },
  ]);
  const at = (days: number, hour: number) => {
    const d = new Date(`${addDaysISO(today, days)}T${String(hour).padStart(2, "0")}:00:00Z`);
    return d;
  };
  const acme = siteOf("Acme House");
  await db.insert(bookings).values([
    { kind: "SURVEY", title: "Site survey – Sarah Lee", startsAt: at(1, 10), endsAt: at(1, 11), engineerId: eng1.id, leadId: l2.id, location: "8 Elm Close, Bromley, BR1 3AA", createdById: admin.id },
    { kind: "INSTALLATION", title: "Second fix – Acme House", startsAt: at(2, 8), endsAt: at(2, 16), engineerId: eng1.id, customerId: custs[0].id, siteId: acme.id, location: "22 Station Road, Croydon, CR0 2AA", createdById: admin.id },
    { kind: "CALLOUT", title: "Fault call-out – Harbour View", startsAt: at(0, 14), endsAt: at(0, 16), engineerId: eng2.id, customerId: custs[2].id, siteId: siteOf("Harbour View Care Home").id, location: "12 Marine Parade, Brighton, BN1 1AA", createdById: admin.id },
  ]);

  await db.insert(tasks).values([
    { title: "Renew public liability insurance", assigneeId: admin.id, createdById: admin.id, dueDate: addDaysISO(today, 3), priority: "URGENT" },
    { title: "Call Greenfield bursar about annexe access", customerId: custs[1].id, assigneeId: admin.id, createdById: admin.id, dueDate: addDaysISO(today, -1) },
  ]);

  console.log(`
Demo data loaded. Sign in with password Demo12345! as:
  admin@demo.test       (office admin)
  engineer@demo.test    (engineer)
  customer@demo.test    (customer portal – Acme Property Management)
`);
  void admin;
}

async function main() {
  const args = process.argv.slice(2);
  await db.insert(companySettings).values({ id: "company" }).onConflictDoNothing();
  if (args[0] === "--demo") await demo();
  else if (args[0] === "--admin" && args[1]) await createAdmin(args[1], args.slice(2).join(" ") || "Administrator");
  else console.log('Usage:\n  npm run db:seed -- --admin email@company.co.uk "Full Name"\n  npm run db:seed -- --demo');
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
