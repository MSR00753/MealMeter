import { z } from "zod";
import { session } from "../../../lib/server/auth-and-db";
import { findDevice, pushKeys, removeDevice, saveDevice, testDevice } from "../../../lib/server/device-push";

const endpoint = z.url({ protocol: /^https$/ }).max(2048).refine(value => {
  const url = new URL(value);
  const host = url.hostname;
  return !url.port && !url.username && !url.password && !url.hash && (
    host === "fcm.googleapis.com" ||
    host === "updates.push.services.mozilla.com" ||
    host.endsWith(".push.apple.com") ||
    host.endsWith(".notify.windows.com")
  );
});
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status"), endpoint }),
  z.object({ action: z.literal("test"), endpoint }),
  z.object({ action: z.literal("disable"), endpoint }),
  z.object({
    action: z.literal("enable"),
    endpoint,
    keys: z.object({ p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/), auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/) })
  })
]);
const unavailable = () => Response.json({ error: "Device notifications are temporarily unavailable." }, { status: 503 });

export async function GET() {
  try {
    if (!await session()) return Response.json({ error: "Please sign in." }, { status: 401 });
    const keys = await pushKeys();
    return keys ? Response.json({ publicKey: keys.publicKey }) : unavailable();
  } catch {
    return unavailable();
  }
}

export async function POST(request: Request) {
  try {
    const accountId = await session();
    if (!accountId) return Response.json({ error: "Please sign in." }, { status: 401 });
    const body = command.parse(await request.json());
    if (body.action === "status") return Response.json({ enabled: !!await findDevice(accountId, body.endpoint) });
    if (body.action === "test") {
      const result = await testDevice(accountId, body.endpoint);
      if (result === "cooldown") return Response.json({ error: "Wait 30 seconds before sending another test." }, { status: 429 });
      if (result === "expired") {
        return Response.json({ error: "This device needs to enable notifications again." }, { status: 410 });
      }
      return result === "accepted" ? Response.json({ ok: true }) : unavailable();
    }
    if (body.action === "disable") await removeDevice(accountId, body.endpoint);
    else await saveDevice(accountId, { endpoint: body.endpoint, keys: body.keys });
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      return Response.json({ error: "This browser's notification subscription could not be saved." }, { status: 400 });
    }
    return unavailable();
  }
}
