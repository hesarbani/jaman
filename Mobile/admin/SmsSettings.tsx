import React, { useRef, useState } from "react";
import { Text, View } from "react-native";
import { fa, matchesList } from "../../Shared/stays";
import { Button, Choices, css, Field, type Screen } from "../common/kit";
import { confirm, useRemote } from "../common/Records";

type Template = {
  code: string;
  name: string;
  audience: string;
  text: string;
  enabled: boolean;
  live: boolean;
};
type Settings = {
  revision: number;
  operatorId: string | null;
  canSubscribe: boolean;
  emergency: boolean;
  provider: boolean;
  hasOverride: boolean;
  largePayout: boolean;
  items: Template[];
};
const login = "VerificationSms";
const standard = (code: string) => (code === login ? login : "jaman" + code);

export default function SmsSettings({ screen }: { screen: Screen }) {
  const { value, feedback } = useRemote<Settings>(screen, "admin/sms");
  return value ? <Editor key={value.revision} initial={value} screen={screen} /> : feedback;
}
function Editor({ initial, screen }: { initial: Settings; screen: Screen }) {
  const [settings, set] = useState(initial);
  const [query, search] = useState("");
  const [status, filter] = useState(0);
  const [key, replace] = useState("");
  const [reset, restore] = useState(false);
  const [message, tell] = useState("");
  const [busy, saving] = useState(false);
  const pending = useRef(false);
  const can = (action: string) => screen.data.me.permissions?.includes("integrations." + action);
  const locked = busy || screen.demo || !can("manage") || settings.emergency || !settings.provider;
  const rows = settings.items.filter(
    (row) =>
      matchesList(query, row.text, row.audience, row.name, row.code) &&
      (!status || status === (!row.live ? 3 : row.enabled ? 1 : 2)),
  );
  function edit(row: Template, patch: Partial<Template>) {
    tell("");
    set({ ...settings, items: settings.items.map((item) => (item === row ? { ...row, ...patch } : item)) });
  }
  function save() {
    if (locked || pending.current) return;
    const names = Object.fromEntries(settings.items.map((i) => [i.code, i.name]));
    const invalid = settings.items.find(
      (i) =>
        !(i.code === login && i.name === login) &&
        (!/^jaman[A-Za-z0-9]{1,75}$/.test(i.name) || (i.code === login && i.name === "jamanVerificationSms")),
    );
    if (invalid) return tell("نام الگو را بررسی کنید · " + invalid.code);
    if (new Set(settings.items.map((i) => i.name.toLowerCase())).size !== settings.items.length)
      return tell("نام الگوها باید یکتا باشد.");
    confirm(
      "ذخیره تنظیمات پیامک",
      "نام الگو و کلید را در کاوه‌نگار بررسی کرده‌اید؟ تغییر اشتباه می‌تواند ورود هر سه نقش را متوقف کند.",
      async () => {
        if (pending.current) return;
        pending.current = true;
        saving(true);
        try {
          const updated = await screen.request<Settings>(
            "admin/sms",
            {
              names,
              revision: settings.revision,
              operatorId: settings.operatorId,
              enabled: settings.items
                .filter((i) => i.live && i.enabled && i.code !== login)
                .map((i) => i.code),
              key: key.trim() || null,
              resetKey: reset,
            },
            "PUT",
          );
          set(updated);
          restore(false);
          tell("تنظیمات ذخیره شد.");
        } catch (e) {
          tell((e as Error).message);
        } finally {
          replace("");
          saving(false);
          pending.current = false;
        }
      },
    );
  }
  return (
    <>
      <View style={css.card}>
        <Text style={css.title}>کاوه‌نگار</Text>
        <Text style={css.text}>
          {!settings.provider
            ? "سرویس تنظیم نشده است"
            : settings.emergency
              ? "حالت بازیابی فعال است"
              : settings.hasOverride
                ? "کلید پنل فعال است"
                : "کلید سرور فعال است"}
        </Text>
        {!locked && can("rotate") && (
          <>
            <Field
              placeholder="کلید جدید، فقط برای تغییر"
              secureTextEntry
              autoCorrect={false}
              autoCapitalize="none"
              autoComplete="off"
              maxLength={512}
              value={key}
              editable={!reset}
              onChangeText={replace}
            />
            {settings.hasOverride && (
              <Button
                light
                title={reset ? "انصراف از بازگشت" : "بازگشت به کلید سرور"}
                onPress={() => {
                  restore(!reset);
                  replace("");
                }}
              />
            )}
          </>
        )}
        {settings.canSubscribe && (
          <Button
            light
            disabled={locked}
            title={
              settings.operatorId === screen.data.me.id
                ? "لغو دریافت هشدارهای مدیریتی"
                : "دریافت هشدارها روی شماره من"
            }
            onPress={() =>
              set({
                ...settings,
                operatorId: settings.operatorId === screen.data.me.id ? null : screen.data.me.id,
              })
            }
          />
        )}
        <Field placeholder="جست‌وجوی نام، مخاطب یا متن" value={query} onChangeText={search} />
        <Choices items={["همه", "فعال", "غیرفعال", "آماده ثبت"]} value={status} set={filter} />
        <Text style={css.text}>{fa(rows.length)} الگو · فقط نام ورود می‌تواند بدون پیشوند jaman باشد.</Text>
        {!!message && (
          <Text accessibilityRole="alert" style={css.text}>
            {message}
          </Text>
        )}
        {!locked && <Button title="ذخیره تغییرات" onPress={save} />}
      </View>
      {rows.map((row) => (
        <View key={row.code} style={css.card}>
          <Text style={css.text}>
            {row.audience} · {row.text}
          </Text>
          <Field
            value={row.name}
            accessibilityLabel={row.code}
            editable={!locked}
            maxLength={80}
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={(name) => edit(row, { name })}
          />
          {!locked && row.name !== standard(row.code) && (
            <Button light title="نام پیش‌فرض" onPress={() => edit(row, { name: standard(row.code) })} />
          )}
          {row.code === login || !row.live ? (
            <Text style={css.text}>{row.live ? "ورود هر سه نقش · الزامی" : "آماده ثبت"}</Text>
          ) : (
            <Button
              light={!row.enabled}
              disabled={locked || (!row.enabled && row.code === "LargePayout" && !settings.largePayout)}
              title={row.enabled ? "فعال · غیرفعال کردن" : "غیرفعال · فعال کردن"}
              onPress={() => edit(row, { enabled: !row.enabled })}
            />
          )}
        </View>
      ))}
    </>
  );
}
