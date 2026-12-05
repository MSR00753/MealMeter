import { randomBytes, randomUUID } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { summaries, splitExpense, requestDate, today, type Entry, type Mess } from "../../../lib/accounting/model";
import { accounts, database, session } from "../../../lib/server/auth-and-db";
import type { MessActivity, NotificationFeed } from "../../../lib/accounting/activity";
import { notifyDevices } from "../../../lib/server/device-push";

type StoredActivity = Omit<MessActivity, "details"> & { personal?: Record<string, string> };
type Stored = Omit<Mess, "id"> & { _id: string; accountIds: string[]; links: Record<string, string>; invites: Record<string, string>; managerId?: string; activity?: StoredActivity[] };
const collection = () => database().collection<Stored>("messes");
const label = z.string().trim().min(1).max(100);
const id = z.uuid();
const date = z.iso.date();
const units = z.number().int().min(0).max(10000);
const meal = z.tuple([units, units, units]);
const entry = z.object({
  id: id.optional(), kind: z.enum(["meal", "deposit", "meal-cost", "individual", "shared"]),
  date, note: z.string().trim().max(500), amount: z.number().int().min(-1000000000).max(1000000000),
  members: z.array(id).max(100), meals: z.record(id, meal), credit: z.boolean()
});
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: label, start: date.optional() }),
  z.object({ action: z.literal("join"), code: z.string().regex(/^[a-f0-9]{40}$/) }),
  z.object({ action: z.literal("entry"), entry }),
  z.object({ action: z.literal("remove-entry"), id }),
  z.object({ action: z.literal("period"), name: label, carry: z.boolean() }),
  z.object({ action: z.literal("rename-period"), name: label }),
  z.object({ action: z.literal("remove-period"), id }),
  z.object({ action: z.literal("member"), name: label, email: z.email().max(254).transform(v => v.toLowerCase()), role: z.enum(["manager", "member"]).optional() }),
  z.object({ action: z.literal("remove-member"), id }),
  z.object({ action: z.literal("bazar"), id, date: z.union([date, z.literal("")]) }),
  z.object({ action: z.literal("manager"), id }),
  z.object({ action: z.literal("settings"), name: label, currency: z.string().trim().min(1).max(8), cutoff: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }),
  z.object({ action: z.literal("request"), member: id.optional(), meals: meal, auto: z.boolean() }),
  z.object({ action: z.literal("read-activity"), through: z.number().int().nonnegative(), messId: id.optional() }),
  z.object({ action: z.literal("delete"), name: label })
]);
const fail = (error: string, status = 400) => Response.json({ error }, { status });
const workspace = (accountId: string) => collection().findOne({ accountIds: accountId });
function currentManager(mess: Stored) {
  return mess.managerId ?? mess.members.find(member => member.active && member.role === "manager")?.id;
}
async function present(mess: Stored, accountId: string) {
  const { _id, accountIds, links, invites, managerId, activity, ...data } = mess;
  const memberId = links[accountId];
  const owner = currentManager(mess);
  const manager = !!memberId && memberId === owner;
  const profiles = await accounts().find({ _id: { $in: accountIds } }, { projection: { name: 1, avatarVersion: 1 } }).toArray();
  const byMember = new Map(profiles.map(profile => [links[profile._id], profile]));
  return {
    mess: { ...data, id: _id, members: data.members.map(member => {
      const profile = byMember.get(member.id);
      return { ...member, name: profile?.name ?? member.name, avatarUrl: profile?.avatarVersion ? "/api/account/avatar?id=" + profile._id + "&v=" + profile.avatarVersion : undefined, role: member.id === owner ? "manager" : "member", email: manager || member.id === memberId ? member.email : "" };
    }) },
    memberId, invites: manager ? invites : {}
  };
}
function feed(mess: Stored, accountId: string, readThrough: number): NotificationFeed {
  const memberId = mess.links?.[accountId];
  const events: MessActivity[] = [];
  for (const event of mess.activity ?? []) {
    const details = memberId ? event.personal?.[memberId] : undefined;
    if (details === undefined) continue;
    const { sequence, at, actor, category, title } = event;
    events.push({ sequence, at, actor, category, title, details });
  }
  return { events, readThrough, unread: events.filter(event => event.sequence > readThrough).length };
}

function logEvent(mess: Stored, actor: string, title: string, personal: Record<string, string>, category: MessActivity["category"] = "workspace"): StoredActivity {
  return { sequence: mess.version + 1, at: new Date().toISOString(), actor, title, personal, category };
}

function mealBreakdown(meals: number[]) {
  return "Breakfast / lunch / dinner: " + meals.map(value => (value / 100).toFixed(2)).join(" / ");
}

function describeEntry(mess: Stored, item: Entry) {
  const money = (value: number) => mess.currency + (value / 100).toFixed(2);
  if (item.kind === "meal") {
    return Object.fromEntries(Object.entries(item.meals).map(([member, meals]) => [member, item.date + " · " + mealBreakdown(meals)]));
  }
  if (item.kind === "shared") {
    return Object.fromEntries(splitExpense(item.amount, item.members).map(share => [share.id, item.date + " · Your share: " + money(share.amount)]));
  }
  if (item.kind === "meal-cost") {
    // Market costs affect the period's meal rate even without a listed shopper.
    const details = Object.fromEntries(mess.periods[0].memberIds.map(member => [member, item.date + " · Market cost: " + money(item.amount)]));
    for (const shopper of splitExpense(item.amount, item.members)) {
      details[shopper.id] = item.date + (item.credit ? " · Your deposit credit: " + money(shopper.amount) : " · You were listed as a shopper.");
    }
    return details;
  }
  return Object.fromEntries(item.members.map(member => [member, item.date + " · " + money(item.amount)]));
}

const activityLabels: Record<Entry["kind"], string> = { meal: "Meal entry", deposit: "Deposit", "meal-cost": "Market expense", individual: "Individual expense", shared: "Shared expense" };
export async function GET(request: Request) {
  try {
    const activityId = new URL(request.url).searchParams.get("activity");
    const accountId = await session();
    if (activityId && !accountId) return fail("Please sign in.", 401);
    if (!accountId) return Response.json({ account: null, mess: null });
    if (activityId) {
      const mess = await collection().findOne({ _id: activityId, accountIds: accountId }, { projection: { activity: 1, ["links." + accountId]: 1 } });
      if (!mess) return fail("You no longer have access to this mess.", 404);
      const reading = await accounts().findOne({ _id: accountId }, { projection: { ["activityRead." + mess._id]: 1 } });
      return Response.json(feed(mess, accountId, reading?.activityRead?.[mess._id] ?? 0));
    }
    const account = await accounts().findOne({ _id: accountId }, { projection: { email: 1, name: 1, phone: 1, avatarVersion: 1, activityRead: 1 } });
    if (!account) return Response.json({ account: null, mess: null });
    const mess = await workspace(accountId);
    return Response.json({ account: { email: account.email, name: account.name, phone: account.phone ?? "", avatarUrl: account.avatarVersion ? "/api/account/avatar?id=" + accountId + "&v=" + account.avatarVersion : undefined }, ...(mess ? { ...await present(mess, accountId), notifications: feed(mess, accountId, account.activityRead?.[mess._id] ?? 0) } : { mess: null }) });
  } catch {
    return fail("Could not connect to the account or database service.", 503);
  }
}
export async function POST(request: Request) {
  try {
    const accountId = await session();
    if (!accountId) return fail("Please sign in.", 401);
    const body = command.parse(await request.json());
    const mess = await workspace(accountId);
    if (body.action === "create" || body.action === "join") {
      if (mess) return fail("Your account already belongs to a mess.", 409);
      await collection().createIndex({ accountIds: 1 }, { unique: true });
      const account = await accounts().findOne({ _id: accountId });
      if (!account) return fail("Please sign in again.", 401);
      if (body.action === "join") {
        const pending = await collection().findOne({ members: { $elemMatch: { email: account.email, active: true } }, $expr: { $in: [body.code, { $map: { input: { $objectToArray: "$invites" }, in: "$$this.v" } }] } });
        const member = pending?.members.find(person => person.active && person.email === account.email && pending.invites[person.id] === body.code);
        if (!pending || !member) return fail("Invitation code or account email does not match.");
        const joined = logEvent(pending, account.name, "You joined the mess", { [member.id]: pending.name });
        const updated = await collection().updateOne({ _id: pending._id, version: pending.version, ["invites." + member.id]: body.code }, { $set: { ["links." + accountId]: member.id, activity: [joined, ...(pending.activity ?? [])].slice(0, 100) }, $unset: { ["invites." + member.id]: "" }, $addToSet: { accountIds: accountId }, $inc: { version: 1 } });
        if (!updated.modifiedCount) return fail("The invitation or workspace changed. Try again.", 409);
        after(() => notifyDevices([accountId], joined.title, pending._id + ":" + joined.sequence));
        return Response.json({ ok: true });
      }
      const now = today();
      if (body.start && body.start > now) return fail("Choose today or an earlier date for your first period.");
      await collection().insertOne({
        _id: randomUUID(), managerId: accountId, name: body.name, currency: "৳", cutoff: "10:00", version: 0,
        members: [{ id: accountId, name: account.name, email: account.email, role: "manager", active: true, bazar: "", permissions: false }],
        accountIds: [accountId], links: { [accountId]: accountId }, invites: {}, requests: [],
        periods: [{ id: randomUUID(), name: new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date((body.start ?? now) + "T00:00:00Z")), start: body.start ?? now, entries: [], opening: {}, memberIds: [accountId] }]
      });
      return Response.json({ ok: true });
    }
    if (!mess) return fail("Create or join a mess first.", 404);
    const actor = mess.members.find(member => member.id === mess.links[accountId] && member.active);
    if (!actor) return fail("You do not have access to this mess.", 403);
    if (body.action === "read-activity") {
      if (body.messId && body.messId !== mess._id) return fail("Your workspace changed. Open Notifications again.", 409);
      const through = Math.min(body.through, feed(mess, accountId, 0).events[0]?.sequence ?? 0);
      await accounts().updateOne({ _id: accountId }, { $max: { ["activityRead." + mess._id]: through } });
      return Response.json({ ok: true, through });
    }
    const manager = actor.id === currentManager(mess);
    const ownRequest = body.action === "request" && (body.member ?? actor.id) === actor.id;
    if (!manager && !ownRequest) return fail("Only the mess manager can make this change.", 403);
    const live = mess.periods[0];
    const active = mess.members.filter(member => member.active);
    const author = (await accounts().findOne({ _id: accountId }, { projection: { name: 1 } }))?.name ?? actor.name;
    let event: StoredActivity | undefined;
    const log = (title: string, details: string | Record<string, string>, category?: MessActivity["category"]) => {
      event = logEvent(mess, author, title, typeof details === "string" ? { [actor.id]: details } : details, category);
    };
    if (body.action === "entry") {
      const item: Entry = { ...body.entry, id: body.entry.id ?? randomUUID() };
      const previous = live.entries.find(row => row.id === body.entry.id);
      if (body.entry.id && (!previous || previous.kind !== item.kind)) return fail("The original entry could not be found.");
      if (item.date < live.start || item.date > today()) return fail("Choose a date within the active period.");
      item.members = [...new Set(item.members)];
      const participants = item.kind === "meal" ? Object.keys(item.meals) : item.members;
      const historical = previous ? new Set([...previous.members, ...Object.keys(previous.meals)]) : new Set<string>();
      if (participants.some(member => !active.some(person => person.id === member) && !historical.has(member))) return fail("Select valid members.");
      if ((item.kind === "deposit" || item.kind === "individual") && participants.length !== 1) return fail("Choose one member.");
      if ((item.kind !== "meal-cost" || item.credit) && !participants.length) return fail("Select at least one member.");
      if (item.kind !== "meal" && (item.kind === "deposit" ? item.amount === 0 : item.amount <= 0)) return fail("Enter a valid amount.");
      if (item.kind === "meal" && live.entries.some(row => row.id !== item.id && row.kind === "meal" && row.date === item.date && participants.some(member => member in row.meals))) return fail("A meal entry already exists for a selected member on that date.");
      live.entries = previous ? live.entries.map(row => row.id === item.id ? item : row) : [item, ...live.entries];
      const personal = describeEntry(mess, item);
      if (previous) {
        for (const [member, details] of Object.entries(describeEntry(mess, previous))) {
          if (!(member in personal)) personal[member] = details + " · You were removed from this entry.";
        }
      }
      log(activityLabels[item.kind] + (previous ? " updated" : " added"), personal, item.kind === "meal" || item.kind === "deposit" ? item.kind : "expense");
    }
    if (body.action === "remove-entry") {
      const removed = live.entries.find(row => row.id === body.id);
      if (!removed) return fail("That entry is no longer in the active period.", 404);
      live.entries = live.entries.filter(row => row.id !== body.id);
      log(activityLabels[removed.kind] + " removed", describeEntry(mess, removed), removed.kind === "meal" || removed.kind === "deposit" ? removed.kind : "expense");
    }
    if (body.action === "rename-period") {
      log("Accounting period renamed", live.name + " → " + body.name);
      live.name = body.name;
    }
    if (body.action === "remove-period") {
      const index = mess.periods.findIndex(period => period.id === body.id);
      if (index < 2) return fail("Only archived periods older than the most recent closed period can be removed.");
      log("Archived period removed", mess.periods[index].name);
      mess.periods.splice(index, 1);
    }
    if (body.action === "period") {
      const totals = summaries(live);
      if (live.entries.length && totals.market && !totals.meals) return fail("Record meals before closing a period with market expenses.");
      live.end = today();
      const opening = body.carry ? Object.fromEntries(Object.entries(totals.people).map(([key, value]) => [key, value.balance])) : {};
      mess.periods.unshift({ id: randomUUID(), name: body.name, start: today(), memberIds: active.map(member => member.id), opening, entries: [] });
      log("New accounting period started", body.name + (body.carry ? " · Balances carried forward" : ""));
    }
    if (body.action === "member") {
      if (body.role === "manager") return fail("Add them as a member, then use Change manager after they join.");
      if (active.some(person => person.email === body.email)) return fail("That email is already in this mess.");
      if (active.length >= 100) return fail("This mess already has 100 active members.");
      const memberId = randomUUID();
      mess.members.push({ id: memberId, name: body.name, email: body.email, active: true, role: "member", permissions: false, bazar: "" });
      mess.invites[memberId] = randomBytes(20).toString("hex");
      live.memberIds.push(memberId);
      log("Mess invitation created", { [memberId]: mess.name });
    }
    if (body.action === "manager" || body.action === "remove-member" || body.action === "bazar") {
      const target = active.find(person => person.id === body.id);
      if (!target) return fail("That member was not found.");
      if (body.action === "manager" && target.id !== actor.id) {
        if (!Object.values(mess.links).includes(target.id)) return fail("The new manager must accept their invitation first.");
        mess.managerId = target.id;
        for (const member of mess.members) member.role = member.id === target.id ? "manager" : "member";
        log("Mess manager changed", { [actor.id]: "You transferred manager access.", [target.id]: "You are now the mess manager." });
      }
      if (body.action === "remove-member") {
        if (target.id === actor.id) return fail("Transfer manager access before removing yourself.");
        target.active = false;
        delete mess.invites[target.id];
        mess.links = Object.fromEntries(Object.entries(mess.links).filter(([, memberId]) => memberId !== target.id));
        mess.accountIds = Object.keys(mess.links);
      }
      if (body.action === "bazar") {
        target.bazar = body.date;
        log("Market duty updated", { [target.id]: body.date || "Your market duty date was cleared." });
      }
    }
    if (body.action === "settings") {
      Object.assign(mess, { name: body.name, currency: body.currency, cutoff: body.cutoff });
      log("Mess settings updated", body.name + " · Currency " + body.currency + " · Meal cutoff " + body.cutoff);
    }
    if (body.action === "request") {
      const date = requestDate(mess.cutoff);
      const member = body.member ?? actor.id;
      if (!active.some(person => person.id === member)) return fail("Select an active member.");
      mess.requests = mess.requests.filter(item => item.member !== member || item.date < date);
      mess.requests.push({ member, date, meals: body.meals, auto: body.auto });
      log("Meal request updated", { [member]: date + " · " + mealBreakdown(body.meals) + (body.auto ? " · Repeats daily" : "") }, "meal");
    }
    if (body.action === "delete") {
      if (body.name !== mess.name) return fail("Enter the exact mess name.");
      const result = await collection().deleteOne({ _id: mess._id, version: mess.version });
      return result.deletedCount ? Response.json({ ok: true }) : fail("The mess changed. Refresh and retry.", 409);
    }
    if (event) mess.activity = [event, ...(mess.activity ?? [])].slice(0, 100);
    const { _id, version, ...changes } = mess;
    const result = await collection().updateOne({ _id, version }, { $set: changes, $inc: { version: 1 } });
    if (!result.modifiedCount) return fail("Another update was saved first. Refresh and retry.", 409);
    if (event?.personal) {
      const { personal, title, sequence } = event;
      const recipients = mess.accountIds.filter(account => Object.hasOwn(personal, mess.links[account]));
      if (recipients.length) after(() => notifyDevices(recipients, title, _id + ":" + sequence));
    }
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) return fail("Check the form values and try again.");
    if ((error as { code?: number }).code === 11000) return fail("Your mess already exists.", 409);
    console.error(error instanceof Error ? error.name : "Workspace error");
    return fail("The database service is unavailable.", 503);
  }
}

