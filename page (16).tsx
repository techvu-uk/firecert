import { getCompany } from "@/server/services/company";
import { EnquiryForm } from "./form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const c = await getCompany();
  return { title: `Get in touch – ${c.name}` };
}

/** Public enquiry page (no sign-in). Link to it from your website. */
export default async function EnquirePage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const [company, sp] = await Promise.all([getCompany(), searchParams]);
  return (
    <main className="min-h-screen bg-ink-50 px-4 py-10">
      <div className="mx-auto max-w-xl">
        <div className="mb-6 text-center">
          <div className="text-2xl font-bold tracking-tight text-ink-900">{company.name}</div>
          {company.tagline && <div className="text-sm text-ink-500">{company.tagline}</div>}
        </div>
        <div className="rounded-2xl border border-ink-200 bg-white p-5 shadow-sm sm:p-7">
          <h1 className="text-xl font-bold">Get a quote or ask a question</h1>
          <p className="mt-1 text-sm text-ink-500">Fire alarms, emergency lighting, servicing and certification. We usually reply within one working day.</p>
          {sp.sent ? (
            <p className="mt-6 rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">Thank you – we&apos;ve received your enquiry and will be in touch shortly.</p>
          ) : (
            <div className="mt-5">
              {sp.error && <p className="mb-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-800">Sorry, something went wrong sending your enquiry. Please try again or give us a call.</p>}
              <EnquiryForm />
            </div>
          )}
          {company.phone && <p className="mt-6 text-center text-sm text-ink-500">Prefer to talk? Call {company.phone}</p>}
        </div>
      </div>
    </main>
  );
}
