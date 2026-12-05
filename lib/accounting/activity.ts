export type MessActivity = {
  sequence: number;
  at: string;
  actor: string;
  category: "meal" | "deposit" | "expense" | "workspace";
  title: string;
  details: string;
};

export type NotificationFeed = { events: MessActivity[]; unread: number; readThrough: number };

export function mergeNotificationFeeds(previous: NotificationFeed, next: NotificationFeed): NotificationFeed {
  const events = (previous.events[0]?.sequence ?? 0) > (next.events[0]?.sequence ?? 0) ? previous.events : next.events;
  const readThrough = Math.max(previous.readThrough, next.readThrough);
  return { events, readThrough, unread: events.filter(event => event.sequence > readThrough).length };
}
