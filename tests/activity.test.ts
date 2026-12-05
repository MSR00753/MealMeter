import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeNotificationFeeds, type NotificationFeed } from "../lib/accounting/activity.ts";

function feed(sequences: number[], readThrough: number): NotificationFeed {
  return {
    events: sequences.map(sequence => ({
      sequence,
      at: "2026-12-05T00:00:00.000Z",
      actor: "Manager",
      category: "meal",
      title: "Meals recorded",
      details: "Lunch"
    })),
    readThrough,
    unread: sequences.filter(sequence => sequence > readThrough).length
  };
}

test("a stale refresh cannot restore the unread badge after viewing activity", () => {
  const seen = feed([7, 4], 7);
  assert.deepEqual(mergeNotificationFeeds(seen, feed([7, 4], 4)), seen);
});

test("a read confirmation leaves newer notifications unread", () => {
  const current = feed([9, 7, 4], 4);
  const confirmation = feed([7, 4], 7);
  assert.deepEqual(mergeNotificationFeeds(current, confirmation), feed([9, 7, 4], 7));
});
