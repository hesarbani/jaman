import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, Text, View } from "react-native";
import { Button, Choices, css, Field, green, type Screen } from "./kit";
import { date, fa, matchesList, money } from "../../Shared/stays";
export type Row = Record<string, unknown>;
export type Feed = {
  title: string;
  path: string;
  list: string;
  fields: string;
  gate?: string;
  page?: boolean;
  query?: boolean;
};
export function useRemote<T>(screen: Screen, path: string, body?: object) {
  const [attempt, reset] = useState(0);
  const json = JSON.stringify(body);
  const key = JSON.stringify([path, json, attempt]);
  const [result, set] = useState<{ key: string; data: Screen["data"]; value?: T; error?: string }>();
  const request = useRef(screen.request);
  useEffect(() => {
    request.current = screen.request;
  }, [screen.request]);
  const data = screen.data;
  useEffect(() => {
    if (!path) return;
    let alive = true;
    request.current<T>(path, json ? JSON.parse(json) : undefined, json ? "PUT" : "GET").then(
      (value) => {
        if (alive) set({ key, data, value });
      },
      (e) => {
        if (alive) set({ key, data, error: e.message });
      },
    );
    return () => {
      alive = false;
    };
  }, [key, data, path, json]);
  const current = result?.key === key && result.data === data ? result : undefined;
  const retry = () => reset((n) => n + 1);
  const pending = !current && !!path;
  return {
    value: current?.value,
    retry,
    pending,
    feedback: pending ? (
      <ActivityIndicator color={green} />
    ) : current?.error ? (
      <View style={css.card}>
        <Text style={css.text}>{current.error}</Text>
        <Button title="تلاش دوباره" light onPress={retry} />
      </View>
    ) : null,
  };
}
export function confirm(title: string, message: string, run: () => void) {
  Alert.alert(title, message, [
    { text: "بازگشت", style: "cancel" },
    { text: "تأیید", onPress: run },
  ]);
}
const states: Record<string, string> = {
  paused: "متوقف",
  waiting: "در انتظار تأیید مالک",
  stalled: "اتصال ناقص",
  partial: "استرداد جزئی",
  credit: "واریز",
  debit: "برداشت",
  active: "فعال",
  blocked: "مسدود",
  suspended: "معلق",
  pending: "در انتظار",
  requested: "درخواست شده",
  confirmed: "تأیید شده",
  cancelled: "لغو شده",
  published: "منتشر شده",
  approved: "تأیید شده",
  rejected: "رد شده",
  verified: "تأیید شده",
  paid: "پرداخت شده",
  failed: "ناموفق",
  success: "موفق",
  succeeded: "موفق",
  open: "باز",
  closed: "بسته",
  draft: "پیش‌نویس",
  guest: "مسافر",
  host: "مالک",
  admin: "مدیر",
  expired: "منقضی",
  refunded: "مسترد شده",
  processing: "در حال پردازش",
  none: "ثبت نشده",
  disabled: "غیرفعال",
  enabled: "فعال",
  settled: "تسویه شده",
  scheduled: "زمان‌بندی شده",
  inactive: "غیرفعال",
  submitted: "ارسال شده",
  ready: "آماده",
  review: "در حال بررسی",
  unverified: "تأیید نشده",
  resolved: "حل شده",
  pending_review: "در انتظار بررسی",
};
const names: Record<string, string> = {
  title: "عنوان",
  name: "نام",
  userId: "کاربر",
  displayName: "نام",
  businessName: "نام کسب‌وکار",
  status: "وضعیت",
  state: "وضعیت",
  subject: "موضوع",
  reason: "دلیل",
  body: "متن",
  action: "فعالیت",
  kind: "نوع",
  category: "دسته‌بندی",
  createdUtc: "تاریخ ثبت",
  atUtc: "تاریخ",
  day: "روز",
  startsUtc: "شروع",
  endsUtc: "پایان",
  arrival: "ورود",
  departure: "خروج",
  amountIrr: "مبلغ",
  totalIrr: "مبلغ کل",
  budgetIrr: "بودجه",
  spentIrr: "مصرف شده",
  balance: "موجودی",
  available: "قابل برداشت",
  reserved: "مسدود",
  incoming: "واریز",
  outgoing: "برداشت",
  pending: "در انتظار",
  code: "کد",
  provider: "درگاه",
  reference: "پیگیری",
  host: "مالک",
  guest: "مسافر",
  payer: "پرداخت‌کننده",
  verified: "تأیید شده",
  verification: "احراز هویت",
  rating: "امتیاز",
  reviewCount: "تعداد نظر",
  enabled: "فعال",
  members: "اعضا",
  permissions: "مجوزها",
  platform: "سیستم عامل",
  device: "دستگاه",
  lastSeenUtc: "آخرین فعالیت",
  expiresUtc: "انقضا",
  revokedUtc: "پایان نشست",
  current: "نشست جاری",
  role: "نقش",
  actorName: "مدیر",
  target: "موضوع",
  statusCode: "پاسخ",
  lastFour: "چهار رقم آخر",
  suffix: "انتهای شبا",
  bankName: "بانک",
  isDefault: "پیش‌فرض",
  frozen: "مسدود",
  hostReply: "پاسخ مالک",
  published: "منتشر شده",
  stays: "اقامتگاه‌ها",
  level: "سطح",
  children: "زیرمجموعه",
  service: "سرویس",
  mode: "حالت",
  result: "نتیجه",
  latencyMs: "تأخیر (میلی‌ثانیه)",
  failures: "خطاها",
  checkedUtc: "بررسی",
  feature: "قابلیت",
  model: "مدل",
  dailyLimit: "سقف روزانه",
  ready: "آماده",
  memoryMb: "حافظه (مگابایت)",
  now: "زمان",
  started: "شروع",
  encrypted: "رمزنگاری",
  intervalHours: "فاصله اجرا (ساعت)",
  email: "ایمیل",
  phone: "تلفن",
  firstName: "نام",
  lastName: "نام خانوادگی",
  bio: "معرفی",
  hostingSince: "شروع میزبانی",
  joinedUtc: "عضویت",
  verifiedUtc: "تاریخ تأیید",
  readUtc: "خوانده شده",
  guests: "نفرات",
  display: "نام",
  headcount: "حاضر",
  enteredUtc: "ورود",
  exitedUtc: "خروج",
  paid: "پرداخت شده",
  city: "شهر",
  arrivalTime: "ساعت ورود",
  departureTime: "ساعت خروج",
  priority: "اولویت",
  points: "امتیاز",
  valueIrr: "ارزش",
  minimumIrr: "حداقل خرید",
  activeSessions: "نشست‌های فعال",
  favorites: "علاقه‌مندی‌ها",
  reviews: "نظرات",
  payments: "پرداخت‌ها",
  identityVerified: "تأیید هویت",
  threshold: "حد آستانه",
  minutes: "دقیقه",
  label: "عنوان",
  count: "تعداد",
  errors: "خطاها",
  partner: "طرف گفتگو",
  preview: "آخرین پیام",
  unread: "خوانده نشده",
  slug: "نامک",
  message: "پیام",
  description: "توضیحات",
  version: "نسخه",
  style: "سبک",
  pace: "سرعت",
  budget: "بودجه",
  limit: "سقف",
  outcome: "نتیجه",
  currentIrr: "قیمت فعلی",
  targetIrr: "قیمت هدف",
  priceIrr: "قیمت",
  bookingId: "شناسه رزرو",
  owner: "مالک",
  text: "متن",
  publishedUtc: "انتشار",
  channel: "کانال",
  note: "یادداشت",
  location: "موقعیت",
  summary: "خلاصه",
  roleName: "نقش",
  postedUtc: "تاریخ",
  direction: "نوع گردش",
  visible: "قابل نمایش",
  id: "شناسه",
};
export function format(k: string, v: unknown) {
  if (v == null) return "";
  if (typeof v === "boolean") return v ? "بله" : "خیر";
  const currency = /Irr$|^(balance|reserved|available|incoming|outgoing)$/.test(k);
  if (typeof v === "number" || (typeof v === "string" && /^-?\d+$/.test(v) && currency))
    return currency ? money(Number(v)) : fa(Number(v));
  if (typeof v === "string") {
    if (/^\d{4}-\d\d-\d\d(T|$)/.test(v) && Number.isFinite(Date.parse(v)))
      return date(v) + (v.includes("T") ? " · " + v.slice(11, 16) + " UTC" : "");
    return states[v] || v;
  }
  return Array.isArray(v) ? fa(v.length) : "";
}
export function Details({ row, fields }: { row: Row; fields: string }) {
  const keys = fields.split(" ").filter((k) => names[k] && format(k, row[k]));
  return (
    <>
      {keys.map((k, i) => (
        <Text key={k} selectable style={i === 0 ? css.title : css.text}>
          {i ? names[k] + "  ·  " : ""}
          {format(k, row[k])}
        </Text>
      ))}
    </>
  );
}
function extract(value: unknown, list: string): Row[] {
  const raw = list
    ? list
        .split(".")
        .reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Row)[k] : undefined), value)
    : value;
  return (Array.isArray(raw) ? raw : [raw]).filter((r) => !!r && typeof r === "object");
}
export function Records({
  screen,
  feed,
  extra,
}: {
  screen: Screen;
  feed: Feed;
  extra?: (row: Row) => ReactNode;
}) {
  const [q, search] = useState(""),
    [term, apply] = useState(""),
    [page, move] = useState(1),
    [status, filter] = useState("");
  const args = [feed.query && term ? "q=" + encodeURIComponent(term) : "", feed.page ? "page=" + page : ""]
    .filter(Boolean)
    .join("&");
  const path = feed.path + (args ? (feed.path.includes("?") ? "&" : "?") + args : "");
  const { value, feedback } = useRemote<Row>(screen, path);
  const all = extract(value, feed.list);
  const state = (r: Row) => format("status", r.state ?? r.status ?? r.kind ?? r.category ?? r.role);
  const choices = [...new Set(all.map(state).filter(Boolean))].slice(0, 7);
  const rows = all.filter(
    (r) =>
      (!status || state(r) === status) &&
      (feed.query || matchesList(q, ...feed.fields.split(" ").map((k) => format(k, r[k])))),
  );
  const count = Number(value?.total ?? value?.matches ?? 0),
    size = Number(value?.size ?? all.length);
  const single = !feed.list && !!value && !Array.isArray(value);
  const start = feed.page ? 0 : (page - 1) * 15;
  const next = feed.page ? all.length > 0 && page * size < count : start + 15 < rows.length;
  function reset() {
    move(1);
    filter("");
  }
  return (
    <>
      {!single && (
        <>
          <Field
            placeholder={feed.page && !feed.query ? "جست‌وجو در این صفحه" : "جست‌وجو…"}
            value={q}
            onChangeText={(v) => {
              search(v);
              if (!feed.query || !v) {
                reset();
                apply("");
              }
            }}
            onSubmitEditing={() => {
              reset();
              apply(q.trim());
            }}
          />
          {feed.query && (
            <Button
              title="جست‌وجو"
              light
              onPress={() => {
                reset();
                apply(q.trim());
              }}
            />
          )}
          {choices.length > 1 && (
            <Choices
              items={["همه", ...choices]}
              value={choices.indexOf(status) + 1}
              set={(i) => {
                filter(choices[i - 1] || "");
                if (!feed.page) move(1);
              }}
            />
          )}
        </>
      )}
      {feedback}
      {value && rows.length === 0 && <Text style={css.text}>موردی پیدا نشد.</Text>}
      {rows.slice(start, feed.page ? undefined : start + 15).map((r, i) => (
        <View key={String(r.id ?? r.bookingId ?? i) + path} style={css.card}>
          <Details row={r} fields={feed.fields} />
          {extra?.(r)}
        </View>
      ))}
      {(page > 1 || next) && (
        <View style={css.row}>
          <Button
            title="قبلی"
            light
            disabled={page <= 1}
            onPress={() => {
              move(page - 1);
              if (feed.page) filter("");
            }}
          />
          <Text>{fa(page)}</Text>
          <Button
            title="بعدی"
            light
            disabled={!next}
            onPress={() => {
              move(page + 1);
              if (feed.page) filter("");
            }}
          />
        </View>
      )}
    </>
  );
}
export const inbox: Feed = {
  title: "اعلان‌ها",
  path: "notifications",
  list: "items",
  fields: "title body createdUtc readUtc",
  page: true,
  query: true,
};
export function Inbox({ screen }: { screen: Screen }) {
  return (
    <>
      <Button
        light
        title={"خواندن همه · " + fa(screen.data.unreadNotifications || 0)}
        onPress={() => screen.run("notifications", { action: "all" }, "PUT")}
      />
      <Records
        screen={screen}
        feed={inbox}
        extra={(r) =>
          !r.readUtc ? (
            <Button
              title="خواندم"
              onPress={() => screen.run("notifications", { action: "read", id: r.id }, "PUT")}
            />
          ) : null
        }
      />
    </>
  );
}
