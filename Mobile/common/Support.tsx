import React, { useState } from "react";
import { Text, View } from "react-native";
import { fa, matchesList, type Ticket } from "../../Shared/stays";
import { Button, Choices, css, Field, type Screen } from "./kit";
import { format, useRemote } from "./Records";
const labels: Record<string, string> = {
  claim: "پذیرش تیکت",
  reply: "پاسخ",
  open: "ثبت تیکت",
  follow: "پیگیری",
  close: "بستن",
  reopen: "بازگشایی",
  priority: "تغییر اولویت",
  note: "یادداشت داخلی",
  transfer: "ارجاع",
};
const departments = ["support", "finance", "booking", "technical", "listing"];
type Thread = {
  ticket: Ticket;
  entries: { id: string; action: string; body: string; sentUtc: string }[];
  actions: string[];
};
function Conversation({ screen, id, close }: { screen: Screen; id: string; close: () => void }) {
  const path = id === "new" ? "tickets" : "tickets/" + id;
  const { value: v, feedback } = useRemote<Thread>(screen, id === "new" ? "" : path);
  const [selected, select] = useState(""),
    [body, write] = useState(""),
    [subject, name] = useState(""),
    [dep, set] = useState(0),
    [priority, rank] = useState(0);
  const actions = v?.actions || ["open"];
  const action = actions.includes(selected) ? selected : actions.includes("reply") ? "reply" : actions[0];
  return (
    <>
      <Button light title="بازگشت به تیکت‌ها" onPress={close} />
      {feedback}
      {v?.entries.map((m, i) => (
        <View key={m.id + i} style={css.card}>
          <Text style={css.title}>{labels[m.action] || m.action}</Text>
          <Text selectable style={css.text}>
            {m.body}
          </Text>
          <Text style={css.text}>{format("sentUtc", m.sentUtc)}</Text>
        </View>
      ))}
      {(v || id === "new") && (
        <View style={css.card}>
          {id === "new" ? (
            <Field value={subject} placeholder="عنوان درخواست" onChangeText={name} maxLength={140} />
          ) : (
            <Choices
              items={actions.map((x) => labels[x])}
              value={actions.indexOf(action)}
              set={(i) => select(actions[i])}
            />
          )}
          {["open", "transfer"].includes(action) && (
            <Choices items={["پشتیبانی", "مالی", "رزرو", "فنی", "اقامتگاه"]} value={dep} set={set} />
          )}
          {action === "priority" && (
            <Choices items={["معمولی", "بالا", "فوری"]} value={priority} set={rank} />
          )}
          <Field
            multiline
            maxLength={["open", "reply", "follow", "note"].includes(action) ? 2000 : 500}
            value={body}
            placeholder="متن پیام یا دلیل اقدام"
            onChangeText={write}
          />
          <Button
            title={labels[action]}
            disabled={!body.trim() || (action === "open" && !subject.trim())}
            onPress={async () => {
              if (
                await screen.run(path, {
                  action,
                  text: body,
                  revision: v?.ticket.revision,
                  subject: id === "new" ? subject : undefined,
                  department: ["open", "transfer"].includes(action) ? departments[dep] : undefined,
                  priority: action === "priority" ? ["normal", "high", "urgent"][priority] : undefined,
                })
              ) {
                write("");
                select("");
                if (id === "new") close();
              }
            }}
          />
        </View>
      )}
    </>
  );
}
export function Help({ screen }: { screen: Screen }) {
  const [id, open] = useState(""),
    [q, search] = useState(""),
    [status, choose] = useState(0);
  const items = screen.data.tickets.filter(
    (t) =>
      matchesList(q, t.subject, t.message, t.department, t.id, t.sender) &&
      (!status || t.state === ["", "open", "active", "waiting", "closed"][status]),
  );
  if (id) return <Conversation screen={screen} id={id} close={() => open("")} />;
  return (
    <>
      {screen.data.me.role !== "admin" && <Button title="درخواست پشتیبانی" onPress={() => open("new")} />}
      <Field placeholder="جست‌وجو در تیکت‌ها" value={q} onChangeText={search} />
      <Choices items={["همه", "باز", "فعال", "در انتظار", "بسته"]} value={status} set={choose} />
      <Text style={css.text}>{fa(items.length)} تیکت</Text>
      {items.map((t) => (
        <View key={t.id} style={css.card}>
          <Text style={css.title}>{t.subject}</Text>
          <Text numberOfLines={2} style={css.text}>
            {t.message}
          </Text>
          <Button light title={"مشاهده · " + format("state", t.state)} onPress={() => open(t.id)} />
        </View>
      ))}
    </>
  );
}
