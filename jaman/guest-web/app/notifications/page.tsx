"use client";
import { Inbox, Session } from "../../../../Web/ui";
export default function NotificationsPage() {
  return <Session role="guest">{p => <Inbox {...p} />}</Session>;
}
