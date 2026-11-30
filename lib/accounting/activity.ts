export type MessActivity = {
  sequence: number;
  at: string;
  actor: string;
  category: "meal" | "deposit" | "expense" | "workspace";
  title: string;
  details: string;
};

export type NotificationFeed = { events: MessActivity[]; unread: number; readThrough: number };
