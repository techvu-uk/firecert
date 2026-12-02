import { Alert, Button, Card, CardHeader, LinkButton, PageHeader } from "@/components/ui";
import { env } from "@/lib/env";
import { formatUKDateTime } from "@/lib/dates";
import { requireUser } from "@/server/auth";
import { getCompany } from "@/server/services/company";
import { connectionStatus, googleConfigured, redirectUri } from "@/server/services/google-calendar";
import { disconnectGoogleAction, newFeedTokenAction } from "@/app/actions/crm";

export const metadata = { title: "Calendar settings" };

export default async function CalendarSettings({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  await requireUser(["ADMIN"]);
  const sp = await searchParams;
  const [status, company] = await Promise.all([connectionStatus(), getCompany()]);
  const configured = googleConfigured();
  const feedUrl = company.calendarFeedToken ? `${env.appUrl}/api/calendar/${company.calendarFeedToken}.ics` : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Calendar" subtitle="Show diary bookings and booked service visits in your own calendar" back={{ href: "/settings", label: "Settings" }} />
      {sp.connected && <Alert tone="good">Google Calendar connected. New and changed bookings will appear there automatically.</Alert>}
      {sp.error && <Alert tone="bad">{sp.error}</Alert>}

      <Card>
        <CardHeader title="Google Calendar (live sync)" subtitle="Bookings are added, moved and removed in Google Calendar as soon as you change them here." />
        <div className="space-y-4 p-4 sm:p-5">
          {!configured ? (
            <Alert tone="warn">
              Not set up on the server yet. Add <b>GOOGLE_CLIENT_ID</b> and <b>GOOGLE_CLIENT_SECRET</b> on Render (Environment), using an OAuth client from Google Cloud Console with this redirect address:
              <code className="mt-2 block break-all rounded bg-white/70 px-2 py-1 text-xs">{redirectUri()}</code>
            </Alert>
          ) : status.connected ? (
            <>
              <p className="text-sm">
                Connected to <b>{status.email || "Google"}</b> (calendar: {status.calendarId}) since {formatUKDateTime(status.connectedAt)}.
              </p>
              {status.lastError && <Alert tone="warn">{status.lastError}</Alert>}
              <div className="flex flex-wrap gap-2">
                <LinkButton href="/api/google/connect" variant="secondary">
                  Reconnect
                </LinkButton>
                <form action={disconnectGoogleAction}>
                  <Button variant="danger">Disconnect</Button>
                </form>
              </div>
            </>
          ) : (
            <LinkButton href="/api/google/connect">Connect Google Calendar</LinkButton>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Calendar link (any calendar app)" subtitle="A private read-only link for Google, Outlook or iPhone calendars. These apps refresh subscribed calendars every few hours, so use Google sync above for instant updates." />
        <div className="space-y-3 p-4 sm:p-5">
          {feedUrl ? (
            <>
              <code className="block break-all rounded-lg bg-ink-50 px-3 py-2 text-xs">{feedUrl}</code>
              <p className="text-xs text-ink-500">Google Calendar: Other calendars → + → From URL → paste the link. Keep it private – anyone with the link can see your diary.</p>
            </>
          ) : (
            <p className="text-sm text-ink-600">No link created yet.</p>
          )}
          <form action={newFeedTokenAction}>
            <Button variant="secondary">{feedUrl ? "Make a new link (stops the old one)" : "Create calendar link"}</Button>
          </form>
        </div>
      </Card>
    </div>
  );
}
