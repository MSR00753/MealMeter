import { createHash } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { generateVAPIDKeys, sendNotification, type PushSubscription } from "web-push";
import { database } from "./auth-and-db";

type Device = PushSubscription & { _id: string; accountId: string; lastTestAt?: Date };
type PushKeys = { _id: string; publicKey: string; privateKey: string };
const devices = () => database().collection<Device>("pushDevices");
const config = () => database().collection<PushKeys>("pushConfig");
const keyId = "vapid";

export async function pushKeys() {
  const existing = await config().findOne({ _id: keyId });
  if (existing) return existing;
  try {
    return await config().findOneAndUpdate({ _id: keyId }, { $setOnInsert: generateVAPIDKeys() }, { upsert: true, returnDocument: "after" });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    return config().findOne({ _id: keyId });
  }
}

export function saveDevice(accountId: string, subscription: PushSubscription) {
  return devices().updateOne({ _id: subscription.endpoint }, { $set: { ...subscription, accountId } }, { upsert: true });
}

export function removeDevice(accountId: string, endpoint: string) {
  return devices().deleteOne({ _id: endpoint, accountId });
}

export function findDevice(accountId: string, endpoint: string) {
  return devices().findOne({ _id: endpoint, accountId }, { projection: { _id: 1 } });
}

async function deliver(device: Device, keys: PushKeys, title: string, eventId: string, test = false) {
  const { endpoint, keys: deviceKeys, _id, accountId } = device;
  const topic = createHash("sha256").update(eventId).digest("base64url").slice(0, 32);
  const payload = JSON.stringify({ title, tag: topic, test });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await sendNotification({ endpoint, keys: deviceKeys }, payload, {
        vapidDetails: { publicKey: keys.publicKey, privateKey: keys.privateKey, subject: "https://meal-meter-five.vercel.app" },
        TTL: test ? 300 : 86400,
        timeout: 4500,
        topic
      });
      return "accepted";
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await devices().deleteOne({ _id, accountId, keys: deviceKeys });
        return "expired";
      }
      if (attempt === 0 && (!status || status >= 500)) {
        await setTimeout(750);
        if (!await devices().findOne({ _id, accountId, keys: deviceKeys }, { projection: { _id: 1 } })) return "expired";
        continue;
      }
      console.warn("MealMeter push delivery failed", status ?? "network");
    }
  }
  return "failed";
}

export async function testDevice(accountId: string, endpoint: string) {
  const now = new Date();
  const keys = await config().findOne({ _id: keyId });
  if (!keys) return "expired";
  const device = await devices().findOneAndUpdate({
    _id: endpoint,
    accountId,
    $or: [{ lastTestAt: { $exists: false } }, { lastTestAt: { $lt: new Date(now.getTime() - 30000) } }]
  }, { $set: { lastTestAt: now } }, { returnDocument: "after" });
  if (!device) return await findDevice(accountId, endpoint) ? "cooldown" : "expired";
  return deliver(device, keys, "Test notification", "test:" + now.toISOString(), true);
}

export async function notifyDevices(accountIds: string[], title: string, eventId: string) {
  if (!accountIds.length) return;
  const subscriptions = await devices().find({ accountId: { $in: accountIds } }).toArray();
  if (!subscriptions.length) return;
  const keys = await config().findOne({ _id: keyId });
  if (!keys) return;
  await Promise.all(subscriptions.map(device => deliver(device, keys, title, eventId)));
}
