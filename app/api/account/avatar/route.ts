import { accounts, database, session } from "../../../../lib/server/auth-and-db";

export async function GET(request: Request) {
  try {
    const viewer = await session();
    const id = new URL(request.url).searchParams.get("id");
    if (!viewer || !id || !/^[a-f0-9-]{36}$/.test(id)) return new Response(null, { status: 404 });
    if (viewer !== id && !(await database().collection("messes").findOne({ accountIds: { $all: [viewer, id] } }, { projection: { _id: 1 } }))) {
      return new Response(null, { status: 404 });
    }
    const account = await accounts().findOne({ _id: id }, { projection: { avatar: 1 } });
    if (!account?.avatar) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(Buffer.from(account.avatar, "base64")), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
