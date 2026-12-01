import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.BREVO_API_KEY;
  delete process.env.SMTP_FROM;
});

describe("email channel", () => {
  it("parses the sender address", async () => {
    const { parseFrom } = await import("@/server/notify/channels");
    expect(parseFrom("TechVu Fire & Security <info@techvu.co.uk>")).toEqual({ name: "TechVu Fire & Security", email: "info@techvu.co.uk" });
    expect(parseFrom("info@techvu.co.uk")).toEqual({ email: "info@techvu.co.uk" });
  });

  it("sends through the Brevo API when a key is set, with the PDF attached", async () => {
    process.env.BREVO_API_KEY = "test-key";
    process.env.SMTP_FROM = "TechVu <info@techvu.co.uk>";
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ messageId: "<m1@brevo>" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const { CHANNELS } = await import("@/server/notify/channels");
    const r = await CHANNELS.email.send({
      to: "client@example.com",
      subject: "Certificate TV-2026-000001",
      text: "Hello",
      attachments: [{ filename: "cert.pdf", content: new Uint8Array([37, 80, 68, 70]), contentType: "application/pdf" }],
    });
    expect(r).toEqual({ status: "SENT", providerId: "<m1@brevo>" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((init.headers as Record<string, string>)["api-key"]).toBe("test-key");
    const body = JSON.parse(String(init.body));
    expect(body.sender).toEqual({ name: "TechVu", email: "info@techvu.co.uk" });
    expect(body.to).toEqual([{ email: "client@example.com" }]);
    expect(body.attachment).toEqual([{ name: "cert.pdf", content: Buffer.from("%PDF").toString("base64") }]);
  });

  it("reports Brevo errors so they show as FAILED in the log", async () => {
    process.env.BREVO_API_KEY = "bad";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "Key not found" }), { status: 401 })));
    const { CHANNELS } = await import("@/server/notify/channels");
    await expect(CHANNELS.email.send({ to: "a@b.test", subject: "s", text: "t" })).rejects.toThrow("Brevo error 401: Key not found");
  });
});
