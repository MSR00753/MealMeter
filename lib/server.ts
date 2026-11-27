import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { MongoClient } from "mongodb";
import { cookies } from "next/headers";

let client: MongoClient | undefined;
export function database() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI must be configured.");
  client ??= new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  return client.db(process.env.MONGODB_DB || "mealmeter");
}

export function passwordHash(password: string, salt = randomBytes(16).toString("hex")) {
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}
export function verifyPassword(password: string, hash: string) {
  return timingSafeEqual(Buffer.from(hash), Buffer.from(passwordHash(password, hash.split(":")[0])));
}
function signature(value: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must contain at least 32 characters.");
  return createHmac("sha256", secret).update(value).digest("hex");
}
export async function signIn(id: string) {
  const maxAge = 60 * 60 * 24 * 7;
  const value = id + "." + (Date.now() + maxAge * 1000);
  (await cookies()).set("mealmeter", value + "." + signature(value), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge });
}
export async function session() {
  const [id, expires, hash] = ((await cookies()).get("mealmeter")?.value ?? "").split(".");
  if (!/^[a-f0-9-]{36}$/.test(id) || !/^\d+$/.test(expires) || Number(expires) <= Date.now() || !/^[a-f0-9]{64}$/.test(hash)) return null;
  return timingSafeEqual(Buffer.from(hash), Buffer.from(signature(id + "." + expires))) ? id : null;
}
export type Account = { _id: string; email: string; name: string; hash: string; language: "en" | "bn" };
export const accounts = () => database().collection<Account>("accounts");
