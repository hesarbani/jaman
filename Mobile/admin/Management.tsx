import React, { useState } from "react";
import SmsSettings from "./SmsSettings";
import { Text, View } from "react-native";
import { Button, Choices, css, Field, type Screen } from "../common/kit";
import { confirm, Details, Inbox, Records, useRemote, type Feed, type Row } from "../common/Records";
import { digits, fa, roles, type Person } from "../../Shared/stays";
const feed = (
  title: string,
  path: string,
  fields: string,
  list = "items",
  page = false,
  query = false,
  gate = path + ".read",
): Feed => ({ title, path: "admin/" + path, fields, list, page, query, gate });
export const sections = [
  feed("مدیریت مالکان", "hosts", "name businessName verification suspended rating reviewCount"),
  feed(
    "درخواست‌های احراز هویت",
    "verification",
    "name displayName role status createdUtc id",
    "items",
    true,
    true,
  ),
  feed("نقش‌ها و مجوزها", "roles", "name members permissions", "roles"),
  feed(
    "نشست‌ها و دستگاه‌ها",
    "sessions",
    "name role platform device lastSeenUtc expiresUtc revokedUtc current",
    "items",
    true,
    true,
  ),
  feed(
    "گزارش فعالیت مدیران",
    "activity",
    "actorName action target reason atUtc statusCode",
    "items",
    true,
    false,
    "audit.read",
  ),
  feed(
    "پرداخت‌ها",
    "payments",
    "title host payer provider amountIrr status reference atUtc",
    "items",
    true,
    true,
  ),
  feed("کیف پول‌ها", "wallets", "name code kind balance available reserved frozen", "items", true, true),
  feed("تسویه مالکان", "payouts", "name amountIrr lastFour state createdUtc", "items", true, true),
  feed("استرداد وجه", "refunds", "title payer provider state amountIrr createdUtc", "items", true, true),
  feed("مغایرت بانکی", "reconciliation", "provider day state count errors pending", "items", true),
  feed(
    "گزارش مالی",
    "financial-reports",
    "name kind provider amountIrr atUtc reference",
    "items",
    true,
    false,
    "financialreports.read",
  ),
  feed("استان، شهر و منطقه", "locations", "name level children stays visible published", "rows"),
  feed("امکانات", "amenities", "name category stays published", "rows"),
  feed("نظرات و امتیازات", "reviews", "title rating status body hostReply createdUtc", "rows", true, true),
  feed("کمپین‌ها", "campaigns", "name startsUtc endsUtc budgetIrr spentIrr state", "rows"),
  feed(
    "اختلافات",
    "disputes",
    "title subject category priority state amountIrr createdUtc",
    "rows",
    true,
    true,
  ),
  feed("محتوای سایت", "content", "title kind state status startsUtc endsUtc", "rows"),
  feed(
    "وبلاگ و برگه‌ها",
    "blog",
    "title kind slug status publishedUtc",
    "rows",
    false,
    false,
    "content.read",
  ),
  feed("اعلان‌های گروهی", "notifications", "title body state channel createdUtc", "rows"),
  feed(
    "سرویس‌های خارجی",
    "integrations",
    "service mode result enabled failures latencyMs checkedUtc",
    "rows",
  ),
  feed("سلامت سامانه", "monitoring", "started now memoryMb", ""),
  feed("پشتیبان‌گیری", "backup", "enabled encrypted intervalHours", ""),
  feed("قابلیت‌های هوش مصنوعی", "ai", "feature model enabled dailyLimit ready", "rows"),
  feed("قواعد تشخیص تقلب", "fraud", "label threshold minutes priority", "rules"),
];
export const managementGroups: [string, ...number[]][] = [
  ["کاربران و امنیت", 1, 8, 9, 10, 11, 12, 31],
  ["اقامتگاه و رزرو", 2, 3, 19, 20],
  ["امور مالی", 13, 14, 15, 16, 17, 18],
  ["محتوا و بازاریابی", 24, 25, 22, 26],
  ["ارتباط و پشتیبانی", 6, 21, 23, 32],
  ["گزارش‌ها و سامانه", 5, 27, 33, 28, 29, 30, 7],
];
export function canOpen(screen: Screen, i: number) {
  const gate =
    i === 33
      ? "integrations.read"
      : i >= 8
        ? sections[i - 8]?.gate
        : ["", "users.read", "stays.review", "bookings.read", "", "bookings.read", "tickets.reply", ""][i];
  return !gate || screen.data.me.permissions?.includes(gate) === true;
}
export function UserFile({ screen, person }: { screen: Screen; person: Person }) {
  const id = encodeURIComponent(person.id);
  const info = useRemote<Row>(screen, "admin/users/" + id);
  const status = useRemote<(Row & { revision: number; canChange: boolean; status: string })[]>(
    screen,
    "admin/accounts?id=" + id,
  );
  const current = status.value?.find((v) => v.id === person.id);
  const [action, choose] = useState(0),
    [reason, explain] = useState(""),
    [hours, set] = useState("24");
  const options = ["فعال", "تعلیق", "مسدود"];
  const next = ["active", "suspended", "blocked"][action];
  return (
    <>
      <View style={css.card}>
        <Text style={css.title}>
          {person.name} · {roles[person.role]}
        </Text>
        {info.feedback}
        {info.value && (
          <Details
            row={info.value}
            fields="businessName email phone createdUtc identityVerified activeSessions reviews payments"
          />
        )}
        {status.feedback}
        {current && <Details row={current} fields="status" />}
      </View>
      {current?.canChange && (
        <View style={css.card}>
          <Text style={css.title}>تغییر وضعیت حساب</Text>
          <Choices items={options} value={action} set={choose} />
          {action === 1 && (
            <Field
              value={hours}
              onChangeText={(x) => set(digits(x))}
              placeholder="مدت تعلیق به ساعت"
              keyboardType="number-pad"
            />
          )}
          <Field multiline maxLength={500} placeholder="دلیل تصمیم" value={reason} onChangeText={explain} />
          <Button
            title="ثبت تغییر وضعیت"
            disabled={
              reason.trim().length < 5 ||
              current.status === next ||
              (action === 1 && (!Number.isInteger(+hours) || +hours < 1 || +hours > 8760))
            }
            onPress={() =>
              confirm(person.name, options[action] + " · " + reason, async () => {
                if (
                  await screen.run(
                    "admin/users/" + id + "/status",
                    { revision: current.revision, status: next, reason, hours: action === 1 ? +hours : null },
                    "PUT",
                  )
                )
                  explain("");
              })
            }
          />
        </View>
      )}
    </>
  );
}
function Decision({ screen, record, kind }: { screen: Screen; record: Row; kind: string }) {
  const [text, change] = useState("");
  const review = kind === "admin/reviews";
  const options = review
    ? record.replyStatus === "pending"
      ? [
          ["انتشار پاسخ", "publishReply"],
          ["رد پاسخ", "rejectReply"],
        ]
      : [
          ["انتشار نظر", "publish"],
          ["رد نظر", "reject"],
        ]
    : [["پایان نشست", "session"]];
  return (
    <>
      <Field placeholder="دلیل اقدام" value={text} onChangeText={change} maxLength={500} />
      <View style={css.grid}>
        {options.map(([title, action]) => (
          <Button
            key={action}
            disabled={text.trim().length < 5}
            title={title}
            light
            onPress={() =>
              confirm(title, text, async () => {
                if (
                  await screen.run(
                    review ? kind : "admin/sessions/revoke",
                    review
                      ? { id: record.id, revision: record.revision, text, action, rating: null }
                      : { id: record.id, reason: text, scope: action },
                    "PUT",
                  )
                )
                  change("");
              })
            }
          />
        ))}
      </View>
    </>
  );
}
export function Management({ screen, index }: { screen: Screen; index: number }) {
  if (index === 32) return <Inbox screen={screen} />;
  if (index === 33) return <SmsSettings screen={screen} />;
  const f = sections[index - 8];
  const permissions = screen.data.me.permissions || [];
  return (
    <Records
      screen={screen}
      feed={f}
      extra={(row) => {
        if (index === 10 && Array.isArray(row.permissions))
          return <Text style={css.text}>{row.permissions.join(" · ")}</Text>;
        if (
          (index === 11 && row.canEnd && permissions.includes("sessions.manage")) ||
          (index === 21 &&
            permissions.includes("reviews.manage") &&
            (row.status === "pending" || row.replyStatus === "pending"))
        )
          return <Decision screen={screen} kind={f.path} record={row} />;
        if (index === 8)
          return (
            <Text style={css.text}>
              {fa(screen.data.stays.filter((x) => x.owner === row.id).length)} اقامتگاه در دسترس
            </Text>
          );
        return null;
      }}
    />
  );
}
