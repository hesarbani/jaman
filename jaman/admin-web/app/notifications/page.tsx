"use client";
import { Inbox, Session } from "../../../../Web/ui";
export default function NotificationsPage() {
  return <Session role="admin">{p => <Inbox {...p} />}</Session>;
}
