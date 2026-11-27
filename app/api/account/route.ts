import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { accounts, passwordHash, session, signIn, verifyPassword } from "../../../lib/server";

const input = z.object({ action: z.enum(["signup", "login", "logout", "profile"]), email: z.email().max(254).transform(v => v.toLowerCase()).optional(), name: z.string().trim().min(1).max(80).optional(), password: z.string().min(8).max(128).optional(), language: z.enum(["en", "bn"]).optional() });
export async function POST(request: Request) {
  try {
    const body = input.parse(await request.json());
    if (body.action === "logout") {
      (await cookies()).delete("mealmeter");
      return Response.json({ ok: true });
    }
    if (body.action === "profile") {
      const id = await session();
      if (!id) return Response.json({ error: "Please sign in." }, { status: 401 });
      if (body.name && body.language) await accounts().updateOne({ _id: id }, { $set: { name: body.name, language: body.language } });
      return Response.json({ ok: true });
    }
    if (!body.email || !body.password) return Response.json({ error: "Enter a valid email and password." }, { status: 400 });
    if (body.action === "signup") {
      if (!body.name) return Response.json({ error: "Enter your name." }, { status: 400 });
      await accounts().createIndex({ email: 1 }, { unique: true });
      const id = randomUUID();
      await accounts().insertOne({ _id: id, email: body.email, name: body.name, hash: passwordHash(body.password), language: "en" });
      await signIn(id);
    } else {
      const account = await accounts().findOne({ email: body.email });
      if (!account || !verifyPassword(body.password, account.hash)) return Response.json({ error: "Email or password is incorrect." }, { status: 401 });
      await signIn(account._id);
    }
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) return Response.json({ error: "Check the form fields and try again." }, { status: 400 });
    if ((error as { code?: number }).code === 11000) return Response.json({ error: "That email already has an account." }, { status: 409 });
    console.error(error instanceof Error ? error.name : "Account error");
    return Response.json({ error: "Account service is unavailable. Check the server configuration." }, { status: 503 });
  }
}
