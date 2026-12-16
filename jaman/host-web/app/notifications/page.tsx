"use client";
import { Inbox, Session } from "../../../../Web/ui";
export default function NotificationsPage() {
  return <Session role="host">{p => <Inbox {...p} />}</Session>;
}
