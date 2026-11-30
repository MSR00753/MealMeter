export type Member = { id: string; name: string; email: string; role: "manager" | "member"; active: boolean; permissions: boolean; bazar: string; avatarUrl?: string };
export type Kind = "meal" | "deposit" | "meal-cost" | "individual" | "shared";
export type Entry = { id: string; kind: Kind; date: string; note: string; amount: number; members: string[]; meals: Record<string, [number, number, number]>; credit: boolean };
export type Period = { id: string; name: string; start: string; end?: string; entries: Entry[]; opening: Record<string, number>; memberIds: string[] };
export type MealRequest = { member: string; date: string; meals: [number, number, number]; auto: boolean };
export type Mess = { id: string; name: string; currency: string; cutoff: string; members: Member[]; periods: Period[]; requests: MealRequest[]; version: number };
export const kinds: Record<Kind, string> = { meal: "Meals", deposit: "Deposits", "meal-cost": "Market expenses", individual: "Individual costs", shared: "Shared costs" };

export function splitExpense(amount: number, members: string[]) {
  if (!members.length) return [];
  const base = Math.trunc(amount / members.length);
  const remainder = amount - base * members.length;
  return members.map((id, index) => ({ id, amount: base + (index < Math.abs(remainder) ? Math.sign(remainder) : 0) }));
}

export function summaries(period: Period) {
  const ids = new Set([...period.memberIds, ...Object.keys(period.opening)]);
  const people = Object.fromEntries([...ids].map(id => [id, { meals: 0, deposit: 0, mealCost: 0, individual: 0, shared: 0, opening: period.opening[id] ?? 0, cost: 0, balance: 0 }]));
  let market = 0;
  let shopperCredit = 0;
  for (const entry of period.entries) {
    if (entry.kind === "meal") for (const [id, values] of Object.entries(entry.meals)) people[id].meals += values.reduce((a, b) => a + b, 0);
    if (entry.kind === "deposit") people[entry.members[0]].deposit += entry.amount;
    if (entry.kind === "individual") people[entry.members[0]].individual += entry.amount;
    if (entry.kind === "shared") for (const share of splitExpense(entry.amount, entry.members)) people[share.id].shared += share.amount;
    if (entry.kind === "meal-cost") {
      market += entry.amount;
      if (entry.credit) for (const share of splitExpense(entry.amount, entry.members)) {
        people[share.id].deposit += share.amount;
        shopperCredit += share.amount;
      }
    }
  }
  const mealUnits = Object.values(people).reduce((sum, person) => sum + person.meals, 0);
  const meals = mealUnits / 100;
  const rate = meals ? market / meals : 0;
  if (mealUnits > 0) {
    const denominator = BigInt(mealUnits);
    const allocations = Object.entries(people).filter(([, person]) => person.meals > 0).map(([id, person]) => {
      const numerator = BigInt(market) * BigInt(person.meals);
      return { id, whole: Number(numerator / denominator), remainder: numerator % denominator };
    }).sort((a, b) => a.remainder === b.remainder ? a.id.localeCompare(b.id) : a.remainder > b.remainder ? -1 : 1);
    const remaining = market - allocations.reduce((sum, item) => sum + item.whole, 0);
    allocations.forEach((item, index) => { people[item.id].mealCost = item.whole + Number(index < remaining); });
  }
  for (const person of Object.values(people)) {
    person.cost = person.mealCost + person.shared + person.individual;
    person.balance = person.opening + person.deposit - person.cost;
  }
  const total = Object.values(people).reduce((a, p) => ({ deposit: a.deposit + p.deposit, cost: a.cost + p.cost, balance: a.balance + p.balance, shared: a.shared + p.shared, individual: a.individual + p.individual }), { deposit: 0, cost: 0, balance: 0, shared: 0, individual: 0 });
  const opening = Object.values(people).reduce((sum, person) => sum + person.opening, 0);
  const unallocatedMarket = mealUnits ? 0 : market;
  return { people, market, rate, meals, opening, shopperCredit, unallocatedMarket, ...total, balance: total.balance - unallocatedMarket };
}

export function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
export function requestDate(cutoff: string) {
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  const date = today();
  if (time < cutoff) return date;
  const tomorrow = new Date(date + "T00:00:00Z");
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  return tomorrow.toISOString().slice(0, 10);
}
