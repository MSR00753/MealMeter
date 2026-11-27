import { today, type Member, type Entry, type Mess } from "./model";

const members: Member[] = ["Sami Rahman", "Nabila Karim", "Ari Hasan", "Maya Islam", "Rafi Ahmed"].map((name, index) => ({
  id: String(index), name, email: "", role: index ? "member" : "manager", active: true, permissions: false, bazar: ""
}));
const date = today();
const base = { date, note: "", members: [], meals: {}, credit: false };
const entries: Entry[] = [
  { ...base, id: "1", kind: "meal-cost", amount: 960000, note: "Weekly market", members: ["1", "3"] },
  { ...base, id: "2", kind: "shared", amount: 145000, note: "Electricity and internet", members: members.map(m => m.id) },
  { ...base, id: "3", kind: "meal", amount: 0, meals: { "0": [0, 1400, 1100], "1": [1000, 1250, 1300], "2": [0, 800, 1000], "3": [700, 1200, 1100], "4": [300, 950, 1450] } },
  ...members.map((m, i): Entry => ({ ...base, id: "d" + i, kind: "deposit", amount: [287000, 255000, 150000, 208000, 225000][i], members: [m.id] }))
];
export const demo: Mess = { id: "demo", version: 0, name: "Greenwood House", currency: "৳", cutoff: "10:00", members, requests: [], periods: [{ id: "demo-period", name: new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "Asia/Dhaka" }).format(new Date()), start: date.slice(0, 8) + "01", entries, opening: {}, memberIds: members.map(m => m.id) }] };
