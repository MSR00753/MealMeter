import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { accounts, passwordHash, session, sessionSecret, signIn, verifyPassword } from "../../../lib/server/auth-and-db";
import { removeDevice } from "../../../lib/server/device-push";

const input = z.object({ action: z.enum(["signup", "login", "logout", "profile", "password", "avatar"]), email: z.string().trim().toLowerCase().pipe(z.email().max(254)).optional(), name: z.string().trim().min(1).max(80).optional(), password: z.string().min(1).max(128).optional(), newPassword: z.string().min(8).max(128).optional(), phone: z.string().trim().max(30).regex(/^[+0-9 ().-]*$/).optional(), avatar: z.string().max(65000).regex(/^[A-Za-z0-9+/]*={0,2}$/).optional() });
export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const body = input.parse(payload);
    if (body.action === "logout") {
      const endpoint = z.string().max(2048).safeParse(payload.pushEndpoint);
      if (endpoint.success) {
        const id = await session();
        if (id) await removeDevice(id, endpoint.data);
      }
      (await cookies()).delete("mealmeter");
      return Response.json({ ok: true });
    }
    if (body.action === "avatar") {
      const id = await session();
      if (!id) return Response.json({ error: "Please sign in." }, { status: 401 });
      if (!body.avatar) {
        await accounts().updateOne({ _id: id }, { $unset: { avatar: "", avatarVersion: "" } });
      } else {
        const image = Buffer.from(body.avatar, "base64");
        if (image.length < 4 || image[0] !== 255 || image[1] !== 216 || image.at(-2) !== 255 || image.at(-1) !== 217) return Response.json({ error: "Choose a supported profile image." }, { status: 400 });
        await accounts().updateOne({ _id: id }, { $set: { avatar: body.avatar, avatarVersion: randomUUID() } });
      }
      return Response.json({ ok: true });
    }
    if (body.action === "profile") {
      const id = await session();
      if (!id) return Response.json({ error: "Please sign in." }, { status: 401 });
      if (!body.name) return Response.json({ error: "Enter your name." }, { status: 400 });
      await accounts().updateOne({ _id: id }, { $set: { name: body.name, phone: body.phone ?? "" } });
      return Response.json({ ok: true });
    }
    if (body.action === "password") {
      const id = await session();
      if (!id) return Response.json({ error: "Please sign in." }, { status: 401 });
      if (!body.password || !body.newPassword) return Response.json({ error: "Enter both passwords." }, { status: 400 });
      const account = await accounts().findOne({ _id: id });
      if (!account || !(await verifyPassword(body.password, account.hash))) return Response.json({ error: "Current password is incorrect." }, { status: 400 });
      const version = (account.sessionVersion ?? 0) + 1;
      const result = await accounts().updateOne({ _id: id, hash: account.hash }, { $set: { hash: await passwordHash(body.newPassword), sessionVersion: version } });
      if (!result.modifiedCount) return Response.json({ error: "Password changed in another session. Sign in again." }, { status: 409 });
      await signIn(id, version);
      return Response.json({ ok: true });
    }
    if (!body.email || !body.password) return Response.json({ error: "Enter a valid email and password." }, { status: 400 });
    sessionSecret();
    if (body.action === "signup") {
      if (body.password.length < 8) return Response.json({ error: "Use at least 8 characters for your password." }, { status: 400 });
      if (!body.name) return Response.json({ error: "Enter your name." }, { status: 400 });
      await accounts().createIndex({ email: 1 }, { unique: true });
      const id = randomUUID();
      await accounts().insertOne({ _id: id, email: body.email, name: body.name, hash: await passwordHash(body.password), language: "en" });
      await signIn(id);
    } else {
      const account = await accounts().findOne({ email: body.email });
      const hash = account?.hash ?? "0".repeat(32) + ":" + "0".repeat(128);
      if (!(await verifyPassword(body.password, hash)) || !account) return Response.json({ error: "Email or password is incorrect. New users should create an account first." }, { status: 401 });
      await signIn(account._id, account.sessionVersion);
    }
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) return Response.json({ error: "Check the form fields and try again." }, { status: 400 });
    if ((error as { code?: number }).code === 11000) return Response.json({ error: "That email already has an account." }, { status: 409 });
    console.error(error instanceof Error ? error.name : "Account error");
    return Response.json({ error: "Account service is unavailable. Check the server configuration." }, { status: 503 });
  }
}
