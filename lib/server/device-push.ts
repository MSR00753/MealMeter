import { generateVAPIDKeys, sendNotification, type PushSubscription } from "web-push";
import { database } from "./auth-and-db";

const devices = () => database().collection<PushSubscription & { _id: string; accountId: string }>("pushDevices");
const config = () => database().collection<{ _id: string; publicKey: string; privateKey: string }>("pushConfig");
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

export async function notifyDevices(accountIds: string[]) {
  if (!accountIds.length) return;
  const subscriptions = await devices().find({ accountId: { $in: accountIds } }).toArray();
  if (!subscriptions.length) return;
  const keys = await config().findOne({ _id: keyId });
  if (!keys) return;
  await Promise.all(subscriptions.map(async ({ _id, accountId, endpoint, keys: deviceKeys }) => {
    try {
      await sendNotification({ endpoint, keys: deviceKeys }, JSON.stringify({ update: true }), {
        vapidDetails: { publicKey: keys.publicKey, privateKey: keys.privateKey, subject: "https://meal-meter-five.vercel.app" },
        TTL: 3600,
        timeout: 4500
      });
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await devices().deleteOne({ _id, accountId, keys: deviceKeys });
      else console.warn("MealMeter push delivery failed", status ?? "network");
    }
  }));
}
