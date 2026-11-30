import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { MongoClient } from "mongodb";
import { cookies } from "next/headers";

let client: MongoClient | undefined;
export function database() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI must be configured.");
  client ??= new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  return client.db(process.env.MONGODB_DB || "mealmeter");
}

const deriveKey = promisify(scrypt);
export async function passwordHash(password: string, salt = randomBytes(16).toString("hex")) {
  return salt + ":" + ((await deriveKey(password, salt, 64)) as Buffer).toString("hex");
}
export async function verifyPassword(password: string, hash: string) {
  if (!/^[0-9a-f]{32}:[0-9a-f]{128}$/.test(hash)) return false;
  return timingSafeEqual(Buffer.from(hash), Buffer.from(await passwordHash(password, hash.split(":")[0])));
}
export function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must contain at least 32 characters.");
  return secret;
}
function signature(value: string) {
  return createHmac("sha256", sessionSecret()).update(value).digest("hex");
}
export async function signIn(id: string, version = 0) {
  const maxAge = 60 * 60 * 24 * 7;
  const value = id + "." + (Date.now() + maxAge * 1000) + "." + version;
  (await cookies()).set("mealmeter", value + "." + signature(value), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge });
}
export async function session() {
  const token = ((await cookies()).get("mealmeter")?.value ?? "").split(".");
  const [id, expires] = token;
  const hash = token.at(-1) ?? "";
  const version = token.length === 3 ? "0" : token[2];
  if (!/^[a-f0-9-]{36}$/.test(id) || !/^\d+$/.test(expires) || Number(expires) <= Date.now() || !/^[a-f0-9]{64}$/.test(hash)) return null;
  if (![3, 4].includes(token.length) || !/^\d+$/.test(version)) return null;
  if (!timingSafeEqual(Buffer.from(hash), Buffer.from(signature(token.slice(0, -1).join("."))))) return null;
  const account = await accounts().findOne({ _id: id }, { projection: { sessionVersion: 1 } });
  return account && String(account.sessionVersion ?? 0) === version ? id : null;
}
export type Account = { _id: string; email: string; name: string; hash: string; language: "en" | "bn"; sessionVersion?: number; phone?: string; avatar?: string; avatarVersion?: string; activityRead?: Record<string, number> };
export const accounts = () => database().collection<Account>("accounts");
