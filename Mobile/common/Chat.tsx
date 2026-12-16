import React, { useEffect, useRef, useState } from "react";
import { Alert, Text, View } from "react-native";
import { Button, css, Field, green, type Screen } from "./kit";
import { format, Records, useRemote } from "./Records";
import { date } from "../../Shared/stays";
// A retry key, never an authentication token.
export const requestId = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16);
    return (c === "x" ? n : (n & 3) | 8).toString(16);
  });
type Message = { id: string; body: string; sentUtc: string; mine: boolean; seen: boolean };
type Thread = { items: Message[]; more: boolean };
function Room({ screen, id, close }: { screen: Screen; id: string; close: () => void }) {
  const path = "chats/" + id;
  const { value, feedback, retry } = useRemote<Thread>(screen, path);
  const [body, edit] = useState(""),
    [busy, wait] = useState(false),
    [older, prepend] = useState<Thread>();
  const key = useRef(""),
    last = useRef("");
  useEffect(() => {
    const incoming = value?.items.filter((x) => !x.mine && !x.seen).pop();
    if (!incoming || last.current === incoming.id) return;
    last.current = incoming.id;
    screen.request(path + "/read", { messageId: incoming.id }, "PUT").catch(() => {
      last.current = "";
    });
  }, [value]);
  const messages = [...(older?.items || []), ...(value?.items || [])];
  async function change(previous: boolean) {
    if (busy) return;
    wait(true);
    try {
      if (previous) {
        const old = await screen.request<Thread>(path + "?before=" + messages[0].id);
        prepend({ items: [...old.items, ...(older?.items || [])], more: old.more });
      } else {
        key.current ||= requestId();
        await screen.request(path, { requestId: key.current, body: body.trim() }, "PUT");
        key.current = "";
        edit("");
        prepend(undefined);
        retry();
      }
    } catch (e) {
      Alert.alert("گفتگو", (e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <View style={css.row}>
        <Button light title="گفتگوها" onPress={close} />
        <Button
          title="تازه‌سازی"
          light
          onPress={() => {
            prepend(undefined);
            retry();
          }}
        />
      </View>
      {feedback}
      {(older?.more ?? value?.more) && <Button title="پیام‌های قبلی" light onPress={() => change(true)} />}
      {messages.map((m) => (
        <View
          key={m.id}
          style={[
            css.card,
            {
              maxWidth: "92%",
              backgroundColor: m.mine ? "#dcf7ed" : "white",
              alignSelf: m.mine ? "flex-end" : "flex-start",
            },
          ]}
        >
          <Text style={css.text} selectable>
            {m.body}
          </Text>
          <Text style={{ color: green, fontSize: 11 }}>
            {format("sentUtc", m.sentUtc)} {m.mine && m.seen ? "· خوانده شد" : ""}
          </Text>
        </View>
      ))}
      {value && (
        <>
          <Field
            multiline
            maxLength={1000}
            placeholder="پیام شما"
            editable={!busy}
            value={body}
            onChangeText={(v) => {
              edit(v);
              key.current = "";
            }}
          />
          <Button disabled={busy || !body.trim()} title="ارسال پیام" onPress={() => change(false)} />
        </>
      )}
    </>
  );
}
export function Chat({ screen }: { screen: Screen }) {
  const [id, open] = useState("");
  if (id) return <Room screen={screen} id={id} close={() => open("")} />;
  return (
    <>
      <Text style={css.text}>گفتگو فقط برای رزروهای تأییدشده و پرداخت‌شده در دسترس است.</Text>
      <Records
        screen={screen}
        feed={{
          title: "گفتگو",
          path: "chats",
          list: "",
          fields: "title partner arrival departure preview unread",
        }}
        extra={(r) => <Button title="ورود به گفتگو" onPress={() => open(String(r.bookingId))} />}
      />
    </>
  );
}
