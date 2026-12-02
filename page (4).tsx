import { Card, CardHeader, PageHeader } from "@/components/ui";
import { env } from "@/lib/env";
import { requireUser } from "@/server/auth";
import { getCompany } from "@/server/services/company";

export const metadata = { title: "Website enquiry form" };

export default async function WebsiteForm() {
  await requireUser(["ADMIN"]);
  const company = await getCompany();
  const site = company.website ? (/^https?:\/\//.test(company.website) ? company.website : `https://${company.website}`) : "https://www.yourwebsite.co.uk";
  const snippet = `<form method="post" action="${env.appUrl}/api/public/enquiry">
  <input type="hidden" name="return_to" value="${site.replace(/\/$/, "")}/thank-you">
  <!-- spam trap: leave hidden and empty -->
  <input type="text" name="website_url" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px">
  <label>Name <input name="name" required maxlength="120"></label>
  <label>Company <input name="company" maxlength="120"></label>
  <label>Email <input type="email" name="email" maxlength="200"></label>
  <label>Phone <input type="tel" name="phone" maxlength="40"></label>
  <label>Postcode <input name="postcode" maxlength="12"></label>
  <label>How can we help? <textarea name="message" required maxlength="3000"></textarea></label>
  <button type="submit">Send enquiry</button>
</form>`;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Website enquiry form" subtitle="Enquiries from your website go straight into Enquiries, with a reply task and an email to the office" back={{ href: "/settings", label: "Settings" }} />
      <Card>
        <CardHeader title="Easiest: link to the ready-made form" subtitle="Add a 'Get a quote' button on your website that opens this page." />
        <div className="p-4 sm:p-5">
          <code className="block break-all rounded-lg bg-ink-50 px-3 py-2 text-sm">{env.appUrl}/enquire</code>
        </div>
      </Card>
      <Card>
        <CardHeader
          title="Or: use your website's own form"
          subtitle={`Paste this HTML into your website (or give it to your web designer). After sending, visitors return to ${site.replace(/\/$/, "")}/thank-you – change that address to any page on your site. The website address in Settings must match your website.`}
        />
        <div className="p-4 sm:p-5">
          <pre className="overflow-x-auto rounded-lg bg-ink-900 p-4 text-xs leading-relaxed text-ink-50">{snippet}</pre>
        </div>
      </Card>
    </div>
  );
}
