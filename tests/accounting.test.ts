import assert from "node:assert/strict";
import { test } from "node:test";
import { summaries, type Entry, type Period } from "../lib/accounting/model.ts";

const base = { date: "2026-11-28", note: "", members: [], meals: {}, credit: false };
const period = (entries: Entry[]): Period => ({ id: "period", name: "November", start: base.date, memberIds: ["a", "b", "c"], opening: { a: -125, b: 240 }, entries });

test("fractional meals and remainder cents allocate exactly once", () => {
  const result = summaries(period([
    { ...base, id: "meal", kind: "meal", amount: 0, meals: { a: [0, 120, 80], b: [0, 80, 0], c: [25, 20, 0] } },
    { ...base, id: "market", kind: "meal-cost", amount: 10001, members: ["a", "b"], credit: true },
    { ...base, id: "shared", kind: "shared", amount: 101, members: ["a", "b", "c"] },
    { ...base, id: "rent", kind: "individual", amount: 830, members: ["c"] },
    { ...base, id: "refund", kind: "deposit", amount: -501, members: ["b"] }
  ]));
  assert.equal(result.meals, 3.25);
  assert.equal(result.rate, 10001 / 3.25);
  assert.equal(result.deposit, 9500);
  assert.equal(result.cost, 10932);
  assert.equal(result.balance, -1317);
  assert.equal(result.people.a.deposit, 5001);
  assert.equal(result.people.b.deposit, 4499);
  assert.equal(result.people.c.shared, 33);
  assert.equal(Object.values(result.people).reduce((sum, row) => sum + row.mealCost, 0), 10001);
});

test("a market expense reduces cash balance before any meals are recorded", () => {
  const result = summaries(period([{ ...base, id: "market", kind: "meal-cost", amount: 1000 }]));
  assert.equal(result.rate, 0);
  assert.equal(result.balance, -885);
  assert.equal(result.people.a.balance, -125);
});

test("previous balances can be used as the opening balance", () => {
  const previous = period([{ ...base, id: "deposit", kind: "deposit", amount: 1600, members: ["a"] }]);
  const before = summaries(previous);
  const opening = Object.fromEntries(Object.entries(before.people).map(([id, row]) => [id, row.balance]));
  assert.equal(summaries({ ...period([]), opening }).balance, before.balance);
});
