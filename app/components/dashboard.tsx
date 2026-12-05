"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import { Activity, ArrowDownLeft, ArrowLeft, Bell, CalendarDays, ChevronRight, CircleHelp, Copy, Download, History, House, LogIn, Menu, Plus, Settings, ShoppingBag, Soup, Trash2, UserCog, Users, UserRound, Wallet, X } from "lucide-react";
import { kinds, requestDate, splitExpense, summaries, today, type Entry, type Kind, type Mess, type Period } from "../../lib/accounting/model";
import { mergeNotificationFeeds, type NotificationFeed } from "../../lib/accounting/activity";

type Data = { account: { name: string; email: string; phone: string; avatarUrl?: string } | null; mess: Mess | null; memberId?: string; invites?: Record<string, string>; notifications?: NotificationFeed };
const nav = [
  { key: "Home", icon: House, tone: "violet" }, { key: "Meals", icon: Soup, tone: "coral" }, { key: "Deposits", icon: Wallet, tone: "blue" },
  { key: "Expenses", icon: ShoppingBag, tone: "sand" }, { key: "Reports", icon: CalendarDays, tone: "violet", label: "Active Month Details" },
  { key: "All Months", icon: History, tone: "violet", label: "All Month Details" }, { key: "Members", icon: Users, tone: "mint", label: "Mess Members" }, { key: "Settings", icon: Settings, tone: "blue", label: "Mess Settings" }, { key: "Notifications", icon: Bell, tone: "coral" }, { key: "Profile", icon: UserRound, tone: "violet" }
] as const;
type View = (typeof nav)[number]["key"];

function viewFromLocation() {
  return nav.find(page => "#" + page.key.toLowerCase().replaceAll(" ", "-") === window.location.hash)?.key ?? "Home";
}
const mealNames = ["Breakfast", "Lunch", "Dinner"];
const entryLabels: Record<Kind, string> = {
  meal: "meals", deposit: "deposit", "meal-cost": "market expense", individual: "individual expense", shared: "shared expense"
};
const expenseOptions = [
  { kind: "meal-cost", description: "Groceries and other food purchases that count toward the meal rate." },
  { kind: "individual", description: "Charge the full amount to one member." },
  { kind: "shared", description: "Split the amount among the members you select." }
] as const;
const fmt = (value: number) => new Intl.NumberFormat("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
const empty: Data = { account: null, mess: null };
const emptyFeed: NotificationFeed = { events: [], unread: 0, readThrough: 0 };
const activityIcons = { meal: Soup, deposit: Wallet, expense: ShoppingBag, workspace: Activity };
const activityTone = { meal: "violet", deposit: "mint", expense: "coral", workspace: "blue" };
const activityTime = new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
const emptyMess: Mess = { id: "", version: 0, name: "Your workspace", currency: "৳", cutoff: "10:00", members: [], requests: [], periods: [{ id: "", name: "", start: "", entries: [], opening: {}, memberIds: [] }] };
const titleDate = (value: string) => new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(value + "T00:00:00Z"));

function Field({ name, children }: { name: string; children: ReactNode }) {
  return <label className="field"><span>{name}</span>{children}</label>;
}

function Avatar({ name, url }: { name: string; url?: string }) {
  return <span className="avatar account-avatar">{url ? <Image src={url} width={192} height={192} unoptimized alt="" /> : name.split(/\s+/).slice(0, 2).map(word => word[0]?.toUpperCase()).join("")}</span>;
}

export default function Dashboard() {
  const [data, setData] = useState<Data>(empty);
  const notifications = data.notifications ?? emptyFeed;
  const [view, setView] = useState<View>("Home");
  const [historyDepth, setHistoryDepth] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [modal, setModal] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedInvite, setCopiedInvite] = useState<{ memberId: string }>();

  useEffect(() => {
    if (!copiedInvite) return;
    const timeout = window.setTimeout(() => setCopiedInvite(undefined), 2500);
    return () => window.clearTimeout(timeout);
  }, [copiedInvite]);
  const [pending, setPending] = useState(false);
  const [kind, setKind] = useState<Kind>("meal");
  const [filter, setFilter] = useState<Kind>("meal");
  const [reportLimit, setReportLimit] = useState(10);
  const [reportId, setReportId] = useState("");
  const [edit, setEdit] = useState<Entry>();
  const [mealDraft, setMealDraft] = useState<{ date: string; meals: Entry["meals"] }>();
  const dialog = useRef<HTMLElement>(null);
  const signedOut = !data.account;
  const mess = data.mess ?? emptyMess;
  const accountEmail = data.account?.email;
  const latestActivity = notifications.events[0]?.sequence ?? 0;
  const live = mess.periods[0];
  const actorId = data.memberId ?? "";
  const actor = mess.members.find(member => member.id === actorId);
  const manager = actor?.role === "manager";
  const active = mess.members.filter(member => member.active);
  const report = mess.periods.find(period => period.id === reportId) ?? live;
  const metrics = summaries(live);
  const mine = metrics.people[actorId];
  const money = (cents: number) => (cents < 0 ? "−" : "") + mess.currency + fmt(Math.abs(cents) / 100);
  const memberName = (id: string) => mess.members.find(person => person.id === id)?.name ?? "Former member";

  function memberCards() {
    return <section className="member-balances" aria-label="Member balances">
      <div className="section-head"><div><h2>All member balances</h2><p>{live.name} · {active.length} {active.length === 1 ? "member" : "members"}</p></div>{view === "Home" && <button className="secondary" onClick={() => go("Members")}>View members</button>}</div>
      <div className="balance-grid">{Object.entries(metrics.people).map(([id, person]) => <article className="balance-card panel" key={id}>
        <header><Avatar name={memberName(id)} url={mess.members.find(member => member.id === id)?.avatarUrl} /><div><h3>{memberName(id)}</h3><small>{id === actorId ? "Your account" : mess.members.find(member => member.id === id)?.active ? "Member" : "Former member"}</small></div><div className={person.balance < 0 ? "danger balance-amount" : "positive balance-amount"}><strong>{money(person.balance)}</strong><small>{person.balance < 0 ? "Owes" : person.balance > 0 ? "Credit" : "Settled"}</small></div></header>
        <dl className="balance-facts">
          <div><dt>Meals</dt><dd>{fmt(person.meals / 100)}</dd></div><div><dt>Deposits</dt><dd>{money(person.deposit)}</dd></div>
          <div><dt>Meal cost</dt><dd>{money(person.mealCost)}</dd></div><div><dt>Individual costs</dt><dd>{money(person.individual)}</dd></div>
          <div><dt>Shared costs</dt><dd>{money(person.shared)}</dd></div><div><dt>Opening balance</dt><dd>{money(person.opening)}</dd></div>
          <div className="balance-total"><dt>Total cost</dt><dd>{money(person.cost)}</dd></div>
        </dl>
      </article>)}</div>
    </section>;
  }
  const effectiveDate = requestDate(mess.cutoff);
  const [lookupDate, setLookupDate] = useState("");
  const [requestMember, setRequestMember] = useState("");
  const requestMemberId = manager ? requestMember || actorId : actorId;
  const requestDay = lookupDate || effectiveDate;
  const requestRows = active.map(member => {
    const rows = mess.requests.filter(row => row.member === member.id && row.date <= requestDay).sort((a, b) => b.date.localeCompare(a.date));
    const last = rows[0];
    return { member, request: last && (last.date === requestDay || last.auto) ? last : undefined };
  });
  const ownRequest = mess.requests.filter(row => row.member === requestMemberId && row.date <= effectiveDate).sort((a, b) => b.date.localeCompare(a.date))[0];

  async function load() {
    const response = await fetch("/api/mess", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    const next: Data = result;
    setData(current => {
      if (!next.notifications || !next.mess || current.mess?.id !== next.mess.id || current.account?.email !== next.account?.email) return next;
      return { ...next, notifications: mergeNotificationFeeds(current.notifications ?? emptyFeed, next.notifications) };
    });
  }
  useEffect(() => { void load().catch(error => setNotice(error.message)); }, []);
  useEffect(() => {
    const messId = data.mess?.id;
    if (!messId || !accountEmail) return;
    const activityPath = "/api/mess?activity=" + encodeURIComponent(messId);
    const controller = new AbortController();
    async function refresh() {
      if (document.visibilityState === "hidden") return;
      try {
        const response = await fetch(activityPath, { cache: "no-store", signal: controller.signal });
        if (response.status === 401 || response.status === 404) {
          if (!controller.signal.aborted) await load();
          return;
        }
        if (!response.ok) return;
        const next: NotificationFeed = await response.json();
        if (!Array.isArray(next.events) || controller.signal.aborted) return;
        setData(current => {
          if (current.mess?.id !== messId || current.account?.email !== accountEmail) return current;
          return { ...current, notifications: mergeNotificationFeeds(current.notifications ?? emptyFeed, next) };
        });
      } catch {
        // A later refresh will retry without interrupting the workspace.
      }
    }
    const timer = window.setInterval(() => void refresh(), 20000);
    document.addEventListener("visibilitychange", refresh);
    void refresh();
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [accountEmail, data.mess?.id]);
  useEffect(() => {
    const messId = data.mess?.id;
    if (view !== "Notifications" || !messId || !accountEmail || latestActivity <= notifications.readThrough) return;

    let saving = false;
    async function markVisibleActivityRead() {
      if (saving || document.visibilityState === "hidden") return;
      saving = true;
      try {
        const response = await fetch("/api/mess", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "read-activity", messId, through: latestActivity }),
          keepalive: true
        });
        if (!response.ok) return;
        const { through }: { through: number } = await response.json();
        setData(current => {
          const previous = current.notifications;
          if (!previous || current.mess?.id !== messId || current.account?.email !== accountEmail || through <= previous.readThrough) return current;
          return { ...current, notifications: mergeNotificationFeeds(previous, { ...previous, readThrough: through }) };
        });
      } catch {
        // Keep the unread badge and manual fallback when saving fails.
      } finally {
        saving = false;
      }
    }
    document.addEventListener("visibilitychange", markVisibleActivityRead);
    void markVisibleActivityRead();
    return () => document.removeEventListener("visibilitychange", markVisibleActivityRead);
  }, [accountEmail, data.mess?.id, latestActivity, notifications.readThrough, view]);
  useEffect(() => {
    function restore() {
      setView(viewFromLocation());
      setHistoryDepth(window.history.state?.mealMeterDepth ?? 0);
      setDrawer(false);
      setModal("");
      setFilter("meal");
      setReportLimit(10);
      setNotice("");
    }
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement;
    const element = dialog.current;
    element?.querySelector<HTMLInputElement>("input:not([type=checkbox]), select")?.focus();
    if (element && !element.contains(document.activeElement)) element.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, [modal]);

  function go(key: View, replace = false) {
    if (key !== view) {
      const depth = replace ? 0 : historyDepth + 1;
      const url = new URL(window.location.href);
      url.hash = key === "Home" ? "" : key.toLowerCase().replaceAll(" ", "-");
      window.history[replace ? "replaceState" : "pushState"]({ ...window.history.state, mealMeterDepth: depth }, "", url);
      setHistoryDepth(depth);
      window.scrollTo(0, 0);
    }
    setView(key);
    setDrawer(false);
    setFilter("meal");
    setReportLimit(10);
    setNotice("");
  }

  function goBack() {
    if (historyDepth > 0) window.history.back();
    else go("Home", true);
  }

  function open(name: string) {
    setDrawer(false);
    if (name === "Set meal request") setRequestMember("");
    setNotice("");
    setModal(signedOut && !["Sign in", "Create account", "Help"].includes(name) ? "Sign in" : name);
  }

  function entryForm(type: Kind, item?: Entry) {
    setKind(type);
    setEdit(item);
    setMealDraft(undefined);
    open("Record entry");
  }

  function prepareRequests() {
    const recorded = new Set(live.entries.filter(row => row.kind === "meal" && row.date === requestDay).flatMap(row => Object.keys(row.meals)));
    const meals = Object.fromEntries(requestRows.flatMap(({ member, request }) => request && !recorded.has(member.id) ? [[member.id, request.meals]] : []));
    if (!Object.keys(meals).length) {
      setNotice("No unrecorded meal requests for that date.");
      return;
    }
    entryForm("meal");
    setMealDraft({ date: requestDay, meals });
  }

  async function copyText(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(label + " copied.");
      return true;
    } catch {
      setNotice("Select the " + label.toLowerCase() + " and copy it manually.");
      return false;
    }
  }

  async function uploadAvatar(file: File) {
    if (file.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setNotice("Choose a JPG, PNG or WebP image under 5 MB.");
      return;
    }
    setPending(true);
    try {
      const image = await createImageBitmap(file);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 192;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Image processing is unavailable.");
        const size = Math.min(image.width, image.height);
        context.fillStyle = "#fff";
        context.fillRect(0, 0, 192, 192);
        context.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 192, 192);
        await mutate("account", { action: "avatar", avatar: canvas.toDataURL("image/jpeg", 0.82).split(",")[1] });
      } finally { image.close(); }
    } catch {
      setNotice("Could not read that image. Try another photo.");
    } finally { setPending(false); }
  }

  async function mutate(path: string, body: object) {
    setPending(true);
    setNotice("");
    try {
      const response = await fetch("/api/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await load();
      setModal("");
      setNotice("action" in body && body.action === "password" ? "Password updated." : path === "mess" || ("action" in body && body.action === "profile") ? "Changes saved." : "");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save changes.");
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>, build: (form: FormData) => object, path = "mess") {
    event.preventDefault();
    void mutate(path, build(new FormData(event.currentTarget)));
  }

  async function download(period: Period) {
    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF();
      const safe = (value: string) => value.replace(/[^\x20-\x7e]/g, "?");
      const totals = summaries(period);
      let y = 20;
      const line = (value: string) => {
        const wrapped: string[] = pdf.splitTextToSize(safe(value), 175);
        for (const row of wrapped) {
          if (y > 275) { pdf.addPage(); y = 20; }
          pdf.text(row, 17, y);
          y += 7;
        }
      };
      pdf.setFontSize(19);
      line("MealMeter | " + mess.name);
      pdf.setFontSize(11);
      line(period.name + " | " + period.start + " to " + (period.end ?? today()));
      line("Meals: " + fmt(totals.meals) + " | Meal rate: " + fmt(totals.rate / 100));
      line("Opening balance: " + fmt(totals.opening / 100) + " | Deposits: " + fmt(totals.deposit / 100));
      line("Market: " + fmt(totals.market / 100) + " | Individual: " + fmt(totals.individual / 100) + " | Shared: " + fmt(totals.shared / 100));
      line("Closing balance: " + fmt(totals.balance / 100));
      y += 4;
      for (const [id, person] of Object.entries(totals.people)) line(memberName(id) + " | Meals " + fmt(person.meals / 100) + " | Deposits " + fmt(person.deposit / 100) + " | Cost " + fmt(person.cost / 100) + " | Balance " + fmt(person.balance / 100));
      y += 4;
      for (const row of [...period.entries].sort((a, b) => b.date.localeCompare(a.date))) {
        const details = row.kind === "meal" ? Object.entries(row.meals).map(([id, units]) => memberName(id) + " " + units.map(unit => fmt(unit / 100)).join("/")).join(", ") : fmt(row.amount / 100) + " " + row.members.map(memberName).join(", ");
        line(row.date + " | " + kinds[row.kind] + " | " + details + " " + row.note);
      }
      pdf.save("mealmeter-" + period.start + ".pdf");
    } catch { setNotice("Could not generate the PDF."); }
  }

  function table(rows: Entry[], editable = false) {
    return <div className="table-wrap"><table><thead><tr><th>Entry</th><th>Date</th><th>Members</th><th>Amount</th>{editable && <th>Actions</th>}</tr></thead><tbody>
      {rows.map(row => <tr key={row.id}><td><strong>{row.note || kinds[row.kind]}</strong><small>{kinds[row.kind]}</small></td><td>{titleDate(row.date)}</td>
        <td>{row.kind === "meal" ? Object.entries(row.meals).map(([id, units]) => <small key={id}>{memberName(id)} · {units.map(unit => fmt(unit / 100)).join(" / ")}</small>) : row.members.map(memberName).join(", ") || "—"}</td>
        <td className="amount">{row.kind === "meal" ? fmt(Object.values(row.meals).flat().reduce((a, b) => a + b, 0) / 100) : money(row.amount)}
          {(row.kind === "shared" || (row.kind === "meal-cost" && row.credit)) && <div><button className="text-button" onClick={() => { setEdit(row); open("Expense breakdown"); }}>View split</button></div>}</td>
        {editable && <td><button className="text-button" onClick={() => entryForm(row.kind, row)}>Edit</button> <button className="text-button danger" onClick={() => { setEdit(row); open("Remove entry"); }}>Remove</button></td>}</tr>)}
      {!rows.length && <tr><td colSpan={editable ? 5 : 4} className="empty">No entries in this view yet.</td></tr>}
    </tbody></table></div>;
  }
  function dailyMeals(period: Period) {
    const byDate = new Map<string, Entry[]>();
    for (const row of sorted(period)) {
      if (row.kind !== "meal") continue;
      const rows = byDate.get(row.date) ?? [];
      rows.push(row);
      byDate.set(row.date, rows);
    }
    const members = period.memberIds;
    function mealCell(values: number[]) {
      return <><dl className="meal-cell">{values.map((value, index) => <div key={mealNames[index]}><dt>{mealNames[index]}</dt><dd>{fmt(value / 100)}</dd></div>)}</dl><strong>Total {fmt(values.reduce((sum, value) => sum + value, 0) / 100)}</strong></>;
    }
    return <><div className="table-wrap month-meal-table" tabIndex={0} aria-label="Daily meal table"><table><thead><tr><th scope="col">Date</th><th scope="col">Daily total</th>{members.map(id => <th scope="col" key={id}>{memberName(id)}</th>)}{period === live && manager && <th scope="col">Actions</th>}</tr></thead>
      <tbody>{[...byDate].slice(0, reportLimit).map(([date, rows]) => {
        const meals: Entry["meals"] = {};
        const daily = [0, 0, 0];
        for (const row of rows) for (const [id, units] of Object.entries(row.meals)) {
          const member = meals[id] ??= [0, 0, 0];
          units.forEach((value, index) => { member[index] += value; daily[index] += value; });
        }
        return <tr key={date}><th scope="row">{titleDate(date)}</th><td>{mealCell(daily)}</td>
          {members.map(id => <td key={id}>{meals[id] ? mealCell(meals[id]) : "—"}</td>)}
          {period === live && manager && <td>{rows.map((row, index) => <div key={row.id}><button className="text-button" onClick={() => entryForm("meal", row)}>Edit{rows.length > 1 ? " " + (index + 1) : ""}</button>{" "}<button className="text-button danger" onClick={() => { setEdit(row); open("Remove entry"); }}>Remove</button></div>)}</td>}
        </tr>;
      })}{!byDate.size && <tr><td colSpan={members.length + (period === live && manager ? 3 : 2)} className="empty">No meal entries yet.</td></tr>}</tbody></table></div>
    {byDate.size > reportLimit && <button className="secondary report-more" onClick={() => setReportLimit(limit => limit + 10)}>Load more days</button>}</>;
  }

  function reportEntries(period: Period, kind: Exclude<Kind, "meal">) {
    const rows = sorted(period).filter(row => row.kind === kind);
    return <div className="report-entry-list">
      {!rows.length && <p className="empty">No {kinds[kind].toLowerCase()} recorded for this period.</p>}
      {rows.slice(0, reportLimit).map(row => {
        const names = row.members.map(memberName).join(", ");
        return <article className="report-entry" data-kind={kind} key={row.id}>
          <span className="report-date" aria-hidden="true"><strong>{Number(row.date.slice(-2))}</strong><small>{new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(new Date(row.date + "T00:00:00Z"))}</small></span>
          <div className="report-entry-body"><div className="report-entry-heading"><h3>{kind === "deposit" || kind === "individual" ? names : kinds[kind]}</h3><strong>{money(row.amount)}</strong></div>
            <small><time dateTime={row.date}>{titleDate(row.date)}</time>{kind === "shared" ? " · Split among " + row.members.length + " members" : ""}</small>
            {kind === "meal-cost" && names && <p><strong>Shoppers</strong> {names}</p>}
            {row.note && <p>{row.note}</p>}
            <div className="actions">{(kind === "shared" || (kind === "meal-cost" && row.credit)) && <button className="text-button" onClick={() => { setEdit(row); open("Expense breakdown"); }}>{kind === "shared" ? "View member shares" : "View shopper credits"}</button>}
              {period === live && manager && <><button className="text-button" onClick={() => entryForm(kind, row)}>Edit</button><button className="text-button danger" onClick={() => { setEdit(row); open("Remove entry"); }}>Remove</button></>}
            </div>
          </div>
        </article>;
      })}
      {rows.length > reportLimit && <button className="secondary report-more" onClick={() => setReportLimit(limit => limit + 10)}>Load more entries</button>}
    </div>;
  }
  const sorted = (period: Period) => [...period.entries].sort((a, b) => b.date.localeCompare(a.date));
  const reportTotals = view === "Reports" ? summaries(report) : null;
  const isOnboarding = !!data.account && !data.mess;
  const stats = [
    { label: "Total deposits", value: money(metrics.deposit), icon: Wallet, note: "Money received", color: "blue" },
    { label: "Total expenses", value: money(metrics.market + metrics.shared + metrics.individual), icon: ShoppingBag, note: "Market and other costs", color: "sand" },
    { label: "Meal rate", value: money(metrics.rate), icon: Soup, note: "Average cost per meal", color: "coral" },
    { label: "Mess balance", value: money(metrics.balance), icon: Activity, note: "Including opening balances", color: "violet" }
  ];

  return <>
    {signedOut ? <main className="guest">
      <section className="panel guest-card">
        <Image src="/mealmeter-logo.png" alt="MealMeter" width={210} height={70} priority />
        <h1>Welcome to MealMeter</h1>
        <p>Sign in to view your mess meals, expenses, and reports.</p>
        {notice && !modal && <p role="status" className="notice">{notice}</p>}
        <div className="actions">
          <button className="primary" onClick={() => open("Sign in")}><LogIn size={16} /> Sign in</button>
          <button className="secondary" onClick={() => open("Create account")}>Create an account</button>
        </div>
      </section>
    </main> : <div className="shell" data-view={view.toLowerCase()}>
    {drawer && <button className="backdrop" aria-label="Close navigation" onClick={() => setDrawer(false)} />}
    <aside className={"sidebar " + (drawer ? "visible" : "")}>
      <button className="brand" onClick={() => go("Home")} aria-label="MealMeter Home"><Image src="/mealmeter-logo.png" alt="MealMeter" width={180} height={60} priority /></button>
      <div className="workspace"><span className="initial"><Soup size={20} /></span><div><strong>{mess.name}</strong><small>{isOnboarding ? "Get started" : manager ? "Manager workspace" : "Member workspace"}</small></div></div>
      {!isOnboarding && <nav className="workspace-nav" aria-label="Workspace navigation">
        {nav.map(page => <button key={page.key} aria-current={view === page.key ? "page" : undefined} className={view === page.key ? "selected" : ""} onClick={() => { if (page.key === "Reports") setReportId(live.id); go(page.key); }}><span className={"nav-icon " + page.tone}><page.icon size={17} aria-hidden="true" /></span>{"label" in page ? page.label : page.key}</button>)}
        {manager && <div className="nav-manager">
          <button onClick={() => entryForm("deposit")}><span className="nav-icon blue"><Wallet size={17} aria-hidden="true" /></span>Add Deposit</button>
          <button onClick={() => entryForm("meal")}><span className="nav-icon coral"><Soup size={17} aria-hidden="true" /></span>Add Meal</button>
          <button onClick={() => open("Add expense")}><span className="nav-icon sand"><ShoppingBag size={17} aria-hidden="true" /></span>Add Cost</button>
          <button onClick={() => open("Start new period")}><span className="nav-icon violet"><Plus size={17} aria-hidden="true" /></span>Start New Month</button>
          <button onClick={() => open("Change manager")}><span className="nav-icon mint"><UserCog size={17} aria-hidden="true" /></span>Change Manager</button>
          <button className="danger" onClick={() => open("Delete mess")}><span className="nav-icon coral"><Trash2 size={17} aria-hidden="true" /></span>Delete Mess</button>
        </div>}
      </nav>}
      <button className="help" onClick={() => open("Help")}><CircleHelp size={18} /> Help & information</button>
    </aside>

    <div className="main-shell">
      <header className="topbar">
        <div className="breadcrumb"><button className="icon-button mobile-menu" onClick={() => setDrawer(true)} aria-label="Open navigation" aria-expanded={drawer}><Menu size={22} /></button><button className="mobile-brand" onClick={() => go("Home")} aria-label="MealMeter Home"><Image src="/mealmeter-logo.png" alt="MealMeter" width={155} height={52} priority /></button><span>Workspace</span><ChevronRight size={14} /><strong>{isOnboarding ? "Setup" : view}</strong></div>
        {!isOnboarding && <nav className="top-shortcuts" aria-label="Top shortcuts">
          <button className={view === "Home" ? "selected" : ""} aria-current={view === "Home" ? "page" : undefined} onClick={() => go("Home")}><House size={18} aria-hidden="true" /> Home</button>
          <button className={view === "Meals" ? "selected" : ""} aria-current={view === "Meals" ? "page" : undefined} onClick={() => go("Meals")}><Soup size={18} aria-hidden="true" /> Meals</button>
          <button className={view === "Reports" || view === "All Months" ? "selected" : ""} onClick={() => go("All Months")}><History size={18} aria-hidden="true" /> Reports</button>
          <button onClick={() => open("Help")}><CircleHelp size={18} aria-hidden="true" /> Help</button>
        </nav>}
        <div className="top-actions">{!isOnboarding && <button className="bell-shortcut" aria-label={notifications.unread ? "Notifications, " + notifications.unread + " unread" : "Notifications"} aria-current={view === "Notifications" ? "page" : undefined} onClick={() => go("Notifications")}><Bell size={20} aria-hidden="true" />{notifications.unread > 0 && <span className="bell-badge" aria-hidden="true">{notifications.unread > 99 ? "99+" : notifications.unread}</span>}</button>}<button className="profile-shortcut" aria-label="Account profile" aria-current={view === "Profile" ? "page" : undefined} onClick={() => go("Profile")}><span>{data.account?.name}</span><Avatar name={data.account?.name ?? ""} url={data.account?.avatarUrl} /></button></div>
      </header>
      <main className="content">
        {notice && !modal && <div role="status" className="notice">{notice}<button aria-label="Dismiss message" onClick={() => setNotice("")}><X size={17} /></button></div>}
        {isOnboarding && view !== "Profile" ? <section className="panel onboarding"><h1>Set up your workspace</h1><p>Create your own mess or join one with an invitation code.</p><div className="actions"><button className="primary" onClick={() => open("Create mess")}>Create a mess</button><button className="secondary" onClick={() => open("Join mess")}>Join a mess</button></div></section> :
        <>
          {(view !== "Home" || historyDepth > 0) && <div className="page-navigation" role="navigation" aria-label="Page shortcuts">
            <button className="secondary" onClick={goBack}><ArrowLeft size={17} aria-hidden="true" /> Back</button>
            {view !== "Home" && <button className="secondary" onClick={() => go("Home")}><House size={17} aria-hidden="true" /> Home</button>}
          </div>}
          <div className="page-head"><div><h1>{view === "Reports" ? report.end ? report.name : "Active Month Details" : view === "All Months" ? "All Month Details" : view}</h1><p>{view === "Profile" ? "Manage your personal account and profile photo." : view === "Home" ? "Meals, expenses, and balances for your shared home." : mess.name + " · " + (view === "Reports" ? report.name : live.name)}</p></div>
            {view === "Home" && manager && <div className="actions" aria-label="Quick actions"><button className="primary" onClick={() => entryForm("meal")}><Soup size={17} aria-hidden="true" /> Add meals</button><button className="secondary" onClick={() => entryForm("deposit")}><Wallet size={17} aria-hidden="true" /> Add deposit</button><button className="secondary" onClick={() => open("Add expense")}><ShoppingBag size={17} aria-hidden="true" /> Add expense</button></div>}
            {view === "Meals" && <div className="actions"><button className="secondary" onClick={() => open("Set meal request")}>{manager ? "Set meal request" : "My meal request"}</button>{manager && <button className="primary" onClick={() => entryForm("meal")}><Plus size={18} /> Add meals</button>}</div>}
            {view === "Deposits" && manager && <button className="primary" onClick={() => entryForm("deposit")}><Plus size={18} /> Add deposit</button>}
            {view === "Expenses" && manager && <button className="primary" onClick={() => open("Add expense")}><Plus size={18} /> Add expense</button>}
            {view === "Members" && manager && <button className="primary" onClick={() => open("Add member")}><Plus size={18} /> Add member</button>}
            {(view === "Reports" || view === "All Months") && manager && <button className="primary" onClick={() => open("Start new period")}><Plus size={18} /> Start new month</button>}
          </div>

          {view === "Home" && <>
            <section className="hero"><div><span className="hero-period"><CalendarDays size={15} /> {live.name}</span><h2>{mess.name}</h2><p>{fmt(metrics.meals)} meals recorded across {active.length} members</p><button className="hero-button" onClick={() => { setReportId(live.id); go("Reports"); }}>View current report</button></div></section>
            <div className="stats">{stats.map(({ label, value, icon: Icon, note, color }) => <section className={"stat stat-" + color} key={label}><span className={"stat-icon " + color}><Icon size={21} /></span><div>{label}</div><strong>{value}</strong><small>{note}</small></section>)}</div>
            <div className="overview-grid">
              {memberCards()}
              <div className="side-panels"><section className="panel"><div className="section-head"><div><h2>My summary</h2><p>{actor?.name}</p></div><span className="stat-icon mint"><ArrowDownLeft size={21} /></span></div>
                {mine && <dl className="summary"><div><dt>Meals</dt><dd>{fmt(mine.meals / 100)}</dd></div><div><dt>Deposits</dt><dd>{money(mine.deposit)}</dd></div><div><dt>Expenses</dt><dd>{money(mine.cost)}</dd></div><div><dt>Balance</dt><dd>{money(mine.balance)}</dd></div></dl>}
              </section><section className="panel"><h2>Meal request</h2><p>Requests entered after {mess.cutoff} Dhaka time apply from the next day.</p><div className="actions"><button className="secondary" onClick={() => open("Set meal request")}>{manager ? "Set meal request" : "My meal request"}</button><button className="text-button" onClick={() => go("Meals")}>View requests</button></div></section>
              <section className="panel market-card"><div className="market-photo"><Image src="/market-produce.jpg" alt="Fresh vegetables and chilies at the market" fill sizes="(max-width: 760px) 90vw, 360px" /></div><div className="market-copy"><h2>My market date</h2><p>{actor?.bazar ? titleDate(actor.bazar) : "Unscheduled"}</p>{manager && <button className="text-button" onClick={() => open("My market date")}>{actor.bazar ? "Change market date" : "Set market date"}</button>}</div></section></div>
            </div>
          </>}

          {view === "Meals" && <section className="panel"><div className="section-head"><div><h2>Meal requests</h2><p>Daily requests by member</p></div><input aria-label="Request date" type="date" value={requestDay} onChange={event => setLookupDate(event.target.value)} /></div>
            <div className="table-wrap"><table><thead><tr><th>Member</th>{mealNames.map(name => <th key={name}>{name}</th>)}<th>Status</th></tr></thead><tbody>{requestRows.map(({ member, request }) => <tr key={member.id}><td>{member.name}</td>{mealNames.map((name, index) => <td key={name}>{request ? fmt(request.meals[index] / 100) : "—"}</td>)}<td>{request ? request.auto ? "Auto request" : "Requested" : "Pending"}</td></tr>)}</tbody></table></div>
            <p className="request-total">{mealNames.map((name, index) => name + " " + fmt(requestRows.reduce((sum, row) => sum + (row.request?.meals[index] ?? 0), 0) / 100)).join(" · ")}</p>
            {manager && requestDay >= live.start && requestDay <= today() && <button className="secondary" onClick={prepareRequests}>Use requests to fill meal entry</button>}
          </section>}

          {["Meals", "Deposits", "Expenses"].includes(view) && <section className="panel"><h2>{view === "Meals" ? "Meal records" : view === "Deposits" ? "Deposit history" : "Expense history"}</h2>{table(sorted(live).filter(row => view === "Meals" ? row.kind === "meal" : view === "Deposits" ? row.kind === "deposit" : !["meal", "deposit"].includes(row.kind)), manager)}</section>}

          {view === "All Months" && <section className="panel month-list"><h2>Accounting periods</h2>{mess.periods.map(period => <button className="expense-option month-option" key={period.id} onClick={() => { setReportId(period.id); go("Reports"); }}><span className="nav-icon violet"><CalendarDays size={17} aria-hidden="true" /></span><span><strong>{period.name}</strong><small>{titleDate(period.start)}{period.end ? " – " + titleDate(period.end) : " · Active"}</small></span><ChevronRight size={19} aria-hidden="true" /></button>)}</section>}
          {view === "Reports" && reportTotals && <section className="panel month-details"><div className="section-head"><div><h2>Period details</h2><p>{report.end ? "Closed · " + titleDate(report.end) : "Active since " + titleDate(report.start)}</p></div><div className="actions"><select aria-label="Select period" value={report.id} onChange={event => { setReportId(event.target.value); setReportLimit(10); }}>{mess.periods.map(period => <option key={period.id} value={period.id}>{period.name}</option>)}</select>{manager && report === live && <button className="secondary" onClick={() => open("Rename period")}>Rename</button>}<button className="primary" onClick={() => void download(report)}><Download size={17} /> Download PDF</button></div></div>
            {manager && mess.periods.indexOf(report) >= 2 && <button className="text-button danger" onClick={() => open("Remove archived period")}>Remove archived period</button>}
            <div className="tabs month-tabs" role="group" aria-label="Report category">{(Object.keys(kinds) as Kind[]).map(type => <button aria-pressed={filter === type} className={filter === type ? "selected" : ""} key={type} onClick={() => { setFilter(type); setReportLimit(10); }}>{kinds[type]}</button>)}</div>
            <div className="month-recap">
              <strong>{filter === "meal" ? fmt(reportTotals.meals) + " total meals" : filter === "deposit" ? money(reportTotals.deposit) + " total deposits" : money(filter === "meal-cost" ? reportTotals.market : reportTotals[filter]) + " total"}</strong>
              {filter === "meal" && <span>{reportTotals.meals > 0 ? money(reportTotals.rate) + " per meal · Market expenses ÷ total meals" : "Meal rate appears once meals are recorded."}</span>}
              {filter === "deposit" && reportTotals.shopperCredit > 0 && <span>Includes {money(reportTotals.shopperCredit)} in shopper credits. These credits are listed on the market expenses tab.</span>}
            </div>
            {filter === "meal" ? dailyMeals(report) : reportEntries(report, filter)}
            <h2 className="report-balances">Period balances</h2><div className="table-wrap"><table><thead><tr><th>Member</th><th>Opening</th><th>Deposits</th><th>Meal cost</th><th>Individual</th><th>Shared</th><th>Balance</th></tr></thead>
              <tbody>{Object.entries(reportTotals.people).map(([id, person]) => <tr key={id}><td>{memberName(id)}</td>{[person.opening, person.deposit, person.mealCost, person.individual, person.shared, person.balance].map((value, index) => <td key={index}>{money(value)}</td>)}</tr>)}</tbody></table></div>
            <p className="balance-equation"><strong>Mess balance {money(reportTotals.balance)}</strong><span>{money(reportTotals.opening)} opening + {money(reportTotals.deposit)} deposits − {money(reportTotals.market + reportTotals.individual + reportTotals.shared)} expenses</span></p>
            {reportTotals.unallocatedMarket > 0 && <p>{money(reportTotals.unallocatedMarket)} in market expenses is included in the mess balance. It will be assigned to members after meals are recorded.</p>}
          </section>}

          {view === "Members" && <>{memberCards()}<h2 className="member-directory-title">Member directory</h2><div className="member-grid">{active.map(member => <section className="panel" key={member.id}><div className="section-head"><div><h2>{member.name}</h2><p>{member.role} {member.email && "· " + member.email}</p></div></div><p>Market date · {member.bazar ? titleDate(member.bazar) : "Unscheduled"}</p>
            {manager && <><form className="inline-form" onSubmit={event => submit(event, fields => ({ action: "bazar", id: member.id, date: fields.get("date") }))}><input aria-label={"Market date for " + member.name} type="date" name="date" defaultValue={member.bazar} /><button className="secondary" disabled={pending}>Save date</button></form>
              {member.email && <button className="text-button copy-control" onClick={() => void copyText(member.email, "Email")}><Copy size={15} /> Copy email</button>}
              {data.invites?.[member.id] && <><Field name="Invitation code"><input readOnly value={data.invites[member.id]} onFocus={event => event.currentTarget.select()} /></Field><button className="text-button copy-control" onClick={async () => {
                const copied = await copyText(data.invites![member.id], "Invitation code");
                setCopiedInvite(copied ? { memberId: member.id } : undefined);
              }}><Copy size={15} aria-hidden="true" /> {copiedInvite?.memberId === member.id ? "Copied" : "Copy invite code"}</button></>}
              {member.id !== actorId && <div className="actions"><button className="text-button danger" onClick={() => open("Remove member:" + member.id)}>Remove</button></div>}</>}
          </section>)}</div></>}

          {view === "Notifications" && <section className="activity-feed" aria-label="Your activity">
            <div className="section-head"><div><h2>Your activity</h2><p>{notifications.unread ? notifications.unread + " unread" : "You're caught up"}</p></div>{notifications.unread > 0 && <button className="secondary" disabled={pending} onClick={() => void mutate("mess", { action: "read-activity", messId: mess.id, through: latestActivity })}>Mark all as read</button>}</div>
            {notifications.events.length === 0 && <div className="panel"><p>Updates about your meals, deposits and expenses will appear here.</p></div>}
            {notifications.events.map(event => {
              const Icon = activityIcons[event.category];
              const unread = event.sequence > notifications.readThrough;
              return <article className={"panel activity-card" + (unread ? " activity-unread" : "")} key={event.sequence}><span className={"stat-icon " + activityTone[event.category]}><Icon size={20} aria-hidden="true" /></span><div><h3>{event.title}{unread && <span className="activity-new">New</span>}</h3><p>{event.details}</p><small>{event.actor} · <time dateTime={event.at}>{activityTime.format(new Date(event.at))}</time></small></div></article>;
            })}
          </section>}
          {view === "Profile" && <section className="panel profile-panel"><header className="profile-cover"><Avatar name={data.account?.name ?? ""} url={data.account?.avatarUrl} /><div><h2>{data.account?.name}</h2><small>{isOnboarding ? "MealMeter account" : manager ? "Mess manager" : "Mess member"}</small></div></header><div className="profile-body"><div className="actions"><label className="secondary photo-upload">Choose profile photo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={pending} onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void uploadAvatar(file); }} /></label>{data.account?.avatarUrl && <button className="text-button danger" disabled={pending} onClick={() => void mutate("account", { action: "avatar", avatar: "" })}>Remove photo</button>}</div><h2>Account information</h2><form className="form" onSubmit={event => submit(event, fields => ({ action: "profile", name: fields.get("name"), phone: fields.get("phone") }), "account")}><Field name="Display name"><input name="name" defaultValue={data.account?.name} required maxLength={80} /></Field><Field name="Email"><input readOnly value={data.account?.email ?? ""} /></Field><Field name="Phone (optional)"><input name="phone" type="tel" autoComplete="tel" defaultValue={data.account?.phone} maxLength={30} /></Field><button className="primary" disabled={pending}>Save profile</button></form>
        <div className="actions profile-actions"><button className="secondary" onClick={() => open("Change password")}>Change password</button><button className="text-button" disabled={pending} onClick={() => { go("Home", true); void mutate("account", { action: "logout" }); }}>Sign out</button></div></div></section>}

          {view === "Settings" && <div className="settings-grid">
            <section className="panel"><h2>Mess settings</h2><form className="form" onSubmit={event => { submit(event, fields => ({ action: "settings", name: fields.get("name"), currency: fields.get("currency"), cutoff: fields.get("cutoff") })); }}><Field name="Mess name"><input name="name" defaultValue={mess.name} required maxLength={100} readOnly={!manager} /></Field><Field name="Currency symbol"><input name="currency" required defaultValue={mess.currency} maxLength={8} readOnly={!manager} /></Field><Field name="Meal request cutoff (Dhaka time)"><input name="cutoff" type="time" defaultValue={mess.cutoff} required readOnly={!manager} /></Field>{manager && <button className="primary" disabled={pending}>Save settings</button>}</form></section>
            {manager && <section className="panel"><h2>Workspace administration</h2><p>Transfer manager access or delete this mess and its records.</p><div className="actions"><button className="secondary" onClick={() => open("Change manager")}>Change manager</button><button className="secondary danger" onClick={() => open("Delete mess")}>Delete mess</button></div></section>}
          </div>}
        </>}
      </main>
      <footer><Image src="/mealmeter-logo.png" alt="MealMeter" width={113} height={38} /> <span>Shared meal accounting</span></footer>
    </div>
    </div>}

    {modal && <div className="dialog-overlay" onClick={() => { if (!pending) setModal(""); }}><section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="dialog-title" className="dialog" onClick={event => event.stopPropagation()} onKeyDown={event => {
      if (event.key === "Escape" && !pending) setModal("");
      if (event.key !== "Tab") return;
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]"));
      const edge = event.shiftKey ? controls[0] : controls.at(-1);
      if (event.target !== edge && event.target !== event.currentTarget) return;
      event.preventDefault();
      (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
    }}>
      <div className="section-head"><h2 id="dialog-title">{modal === "Record entry" ? (edit ? "Edit " : "Add ") + entryLabels[kind] : modal.startsWith("Remove member:") ? "Remove member" : modal === "Set meal request" && !manager ? "My meal request" : modal}</h2><button className="icon-button" aria-label="Close dialog" disabled={pending} onClick={() => setModal("")}><X size={22} /></button></div>
      {notice && <p role="status" className="notice">{notice}</p>}
      {modal === "Help" && <><p>Track deposits, meals and expenses in your mess. The average meal rate comes from market expenses divided by recorded meals.</p><p>Each member’s balance includes opening credit and deposits, minus meal, individual, and shared costs.</p>{signedOut && <button className="primary" onClick={() => open("Create account")}>Create an account</button>}</>}
      {["Sign in", "Create account"].includes(modal) && <form className="form" onSubmit={event => submit(event, fields => ({ action: modal === "Sign in" ? "login" : "signup", email: fields.get("email"), password: fields.get("password"), name: fields.get("name") ?? undefined }), "account")}>
        {modal === "Create account" && <Field name="Your name"><input name="name" autoComplete="name" required maxLength={80} /></Field>}
        <Field name="Email"><input name="email" type="email" autoComplete="email" maxLength={254} required /></Field><Field name="Password"><input name="password" type="password" autoComplete={modal === "Sign in" ? "current-password" : "new-password"} minLength={modal === "Create account" ? 8 : undefined} maxLength={128} required /></Field>
        {modal === "Create account" && <small>Use at least 8 characters for your password.</small>}
        <button className="primary" disabled={pending}>{pending ? "Please wait…" : modal}</button><button type="button" className="text-button" disabled={pending} onClick={() => open(modal === "Sign in" ? "Create account" : "Sign in")}>{modal === "Sign in" ? "New here? Create an account" : "Already registered? Sign in"}</button>
      </form>}

      {modal === "Change password" && <form className="form" onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        if (fields.get("newPassword") !== fields.get("confirm")) {
          setNotice("The new passwords do not match.");
          return;
        }
        void mutate("account", { action: "password", password: fields.get("password"), newPassword: fields.get("newPassword") });
      }}>
        <Field name="Current password"><input name="password" type="password" autoComplete="current-password" required maxLength={128} /></Field>
        <Field name="New password"><input name="newPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></Field>
        <Field name="Confirm new password"><input name="confirm" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></Field>
        <button className="primary" disabled={pending}>{pending ? "Saving…" : "Update password"}</button>
      </form>}

      {["Create mess", "Join mess", "Start new period", "Rename period", "Delete mess"].includes(modal) && <form className="form" onSubmit={event => submit(event, fields => ({
        action: ({ "Create mess": "create", "Join mess": "join", "Start new period": "period", "Rename period": "rename-period", "Delete mess": "delete" } as Record<string, string>)[modal],
        name: fields.get("name") ?? undefined, start: fields.get("start") ?? undefined, code: fields.get("code") ?? undefined, carry: fields.has("carry")
      }))}>
        {modal === "Join mess" ? <Field name="Invitation code"><input name="code" required pattern="[a-f0-9]{40}" /></Field> : <Field name={modal === "Delete mess" ? "Type the mess name to confirm" : modal.endsWith("period") ? "Period name" : "Mess name"}><input name="name" required maxLength={100} defaultValue={modal === "Rename period" ? live.name : undefined} /></Field>}
        {modal === "Start new period" && <><p>Starting a new period locks the current period’s records.</p><label className="check"><input type="checkbox" name="carry" /> Carry member balances forward</label></>}
        {modal === "Create mess" && <Field name="First accounting date"><input type="date" name="start" defaultValue={today().slice(0, 8) + "01"} max={today()} required /></Field>}
        {modal === "Delete mess" && <p className="danger">This permanently removes the mess and all period records.</p>}
        <button className={"primary " + (modal === "Delete mess" ? "destructive" : "")} disabled={pending}>{modal}</button>
      </form>}

      {modal === "Add member" && <form className="form" onSubmit={event => submit(event, fields => ({ action: "member", name: fields.get("name"), email: fields.get("email") }))}><Field name="Name"><input name="name" required maxLength={100} /></Field><Field name="Email"><input name="email" type="email" required /></Field><p>Members can view the mess. Only the manager can make changes.</p><button className="primary" disabled={pending}>Add member</button></form>}
      {modal === "Change manager" && <form className="form" onSubmit={event => submit(event, fields => ({ action: "manager", id: fields.get("id") }))}><Field name="New manager"><select name="id" required><option value="">Select a member</option>{active.filter(member => member.id !== actorId && !data.invites?.[member.id]).map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></Field>{active.some(member => member.id !== actorId && !data.invites?.[member.id]) ? <button className="primary" disabled={pending}>Transfer manager access</button> : <p>A member must accept their invitation before they can become the manager.</p>}</form>}
      {modal.startsWith("Remove member:") && <><p>Remove access for {memberName(modal.split(":")[1])}? Their existing accounting records stay in the period.</p><button className="primary destructive" disabled={pending} onClick={() => void mutate("mess", { action: "remove-member", id: modal.split(":")[1] })}>Remove member</button></>}
      {modal === "Remove entry" && edit && <><p>Remove this entry from the active period? Related totals will be recalculated.</p><button className="primary destructive" disabled={pending} onClick={() => void mutate("mess", { action: "remove-entry", id: edit.id })}>Remove entry</button></>}
      {modal === "Remove archived period" && <><p>Permanently remove {report.name} and its entries? Balances already carried into later periods stay in those periods.</p><button className="primary destructive" disabled={pending} onClick={() => void mutate("mess", { action: "remove-period", id: report.id })}>Remove period</button></>}
      {modal === "Expense breakdown" && edit && <><p>{edit.note || kinds[edit.kind]} · {money(edit.amount)}</p><dl className="summary">{splitExpense(edit.amount, edit.members).map(share => <div key={share.id}><dt>{memberName(share.id)}</dt><dd>{money(share.amount)}</dd></div>)}</dl></>}
      {modal === "My market date" && <form className="form" onSubmit={event => submit(event, fields => ({ action: "bazar", id: actorId, date: fields.get("date") }))}><Field name="Market date"><input name="date" type="date" defaultValue={actor?.bazar} /></Field><button className="primary" disabled={pending}>Save date</button></form>}
      {modal === "Set meal request" && <form className="form" onSubmit={event => submit(event, fields => ({ action: "request", member: requestMemberId, meals: mealNames.map(name => Math.round(Number(fields.get(name)) * 100)), auto: fields.has("auto") }))}>{manager && <Field name="Member"><select value={requestMemberId} onChange={event => setRequestMember(event.target.value)}>{active.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></Field>}<p>Applies from {titleDate(effectiveDate)}.</p><div className="meal-fields" key={requestMemberId}>{mealNames.map((name, index) => <Field name={name} key={name}><input name={name} type="number" min="0" max="100" step=".01" defaultValue={ownRequest && (ownRequest.auto || ownRequest.date === effectiveDate) ? ownRequest.meals[index] / 100 : 0} required /></Field>)}</div><label className="check"><input type="checkbox" name="auto" key={requestMemberId} defaultChecked={ownRequest?.auto} /> Repeat this request daily</label><button className="primary" disabled={pending}>Save request</button></form>}

      {modal === "Add expense" && <div className="expense-options">{expenseOptions.map(option => <button className="expense-option" key={option.kind} onClick={() => entryForm(option.kind)}><span><strong>{kinds[option.kind]}</strong><small>{option.description}</small></span><ChevronRight size={19} aria-hidden="true" /></button>)}</div>}

      {modal === "Record entry" && <form className="form" key={kind} onSubmit={event => submit(event, fields => {
        const chosen = fields.getAll("members").map(String);
        const meals = kind === "meal" ? Object.fromEntries(chosen.map(id => [id, mealNames.map(name => Math.round(Number(fields.get(id + name)) * 100))])) : {};
        return { action: "entry", entry: { id: edit?.id, kind, meals, members: kind === "meal" ? [] : chosen, date: fields.get("date"), note: fields.get("note") ?? "", amount: Math.round(Number(fields.get("amount")) * 100), credit: fields.has("credit") } };
      })}>
        <Field name="Date"><input type="date" name="date" required min={live.start} max={today()} defaultValue={edit?.date ?? mealDraft?.date ?? today()} /></Field>
        {kind !== "meal" && <Field name="Amount"><input type="number" required name="amount" min={kind === "deposit" ? -10000000 : .01} max={10000000} step=".01" defaultValue={edit ? edit.amount / 100 : undefined} /></Field>}
        <Field name="Note"><input name="note" maxLength={500} defaultValue={edit?.note} placeholder={kind === "meal-cost" ? "e.g. Rice, vegetables and fish" : "Optional entry details"} /></Field>
        {kind === "deposit" || kind === "individual" ? <Field name="Member"><select name="members" defaultValue={edit?.members[0] ?? ""} required><option value="">Select a member</option>{mess.members.filter(member => member.active || edit?.members.includes(member.id)).map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></Field> :
        <fieldset><legend>{kind === "meal-cost" ? "Shoppers" : "Members"}</legend>{mess.members.filter(member => member.active || edit?.members.includes(member.id) || (edit && member.id in edit.meals)).map(member => <div className="member-choice" key={member.id}><label className="check"><input type="checkbox" name="members" value={member.id} defaultChecked={edit ? kind === "meal" ? member.id in edit.meals : edit.members.includes(member.id) : kind === "meal" && mealDraft ? member.id in mealDraft.meals : kind !== "meal-cost"} />{member.name}</label>
          {kind === "meal" && <div className="meal-fields">{mealNames.map((name, index) => <Field name={name} key={name}><input aria-label={member.name + " " + name} type="number" name={member.id + name} min="0" max="100" step=".01" defaultValue={(edit?.meals[member.id]?.[index] ?? mealDraft?.meals[member.id]?.[index] ?? 0) / 100} /></Field>)}</div>}</div>)}</fieldset>}
        {kind === "meal-cost" && <label className="check"><input type="checkbox" name="credit" defaultChecked={edit?.credit} /> Credit the cost to shoppers as deposits</label>}
        <button className="primary" disabled={pending}>{pending ? "Saving…" : (edit ? "Save " : "Add ") + entryLabels[kind]}</button>
      </form>}
    </section></div>}
  </>;
}
