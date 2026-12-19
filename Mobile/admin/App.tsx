import { canOpen, Management, managementGroups, sections, UserFile } from "./Management";
import Album, { Cover } from "../common/Album";
import { Help } from "../common/Support";
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  Button,
  Choices,
  css,
  Field,
  Frame,
  green,
  I,
  Reservations,
  Session,
  Stats,
  TagText,
  Trend,
  type Screen,
  MenuSections,
  type Tab,
} from "../common/kit";
import { fa, roles, results, money, type Stay, type Person } from "../../Shared/stays";

const tabs: Tab[] = [
  ["داشبورد", I.LayoutGrid],
  ["کاربران", I.Users],
  ["اقامتگاه‌ها", I.House],
  ["رزروها", I.CalendarDays],
  ["بیشتر", I.Ellipsis],
];
const titles = [
  "داشبورد مدیریت",
  "مدیریت کاربران",
  "مدیریت اقامتگاه‌ها",
  "مدیریت رزروها",
  "بیشتر",
  "گزارش‌ها و آمار",
  "تیکت‌های پشتیبانی",
  "تنظیمات سامانه",
  ...sections.map((x) => x.title),
  "اعلان‌ها",
  "الگوهای پیامک",
];
function Admin(screen: Screen) {
  const { data, run } = screen;
  const [tab, set] = useState(0),
    [q, search] = useState(""),
    [filter, change] = useState(0);
  const [person, inspect] = useState<Person>();
  const [item, select] = useState<Stay>(),
    [reason, why] = useState("");
  function go(i: number) {
    if (!canOpen(screen, i)) return;
    inspect(undefined);
    set(i);
    select(undefined);
    change(0);
    search("");
    why("");
  }
  const status = (
    tab === 2 ? ["", "published", "pending", "rejected"] : ["", "confirmed", "requested", "cancelled"]
  )[filter];
  const view = results(data, q, status);
  const total = data.bookings.filter((b) => b.status === "confirmed").reduce((n, b) => n + b.totalIrr, 0);
  async function review(s: string) {
    if (item && (await run("stays/" + item.id + "/review", { status: s, reason, version: item.version })))
      go(2);
  }
  return (
    <Frame
      {...screen}
      title={person ? "پرونده کاربر" : item ? "بررسی اقامتگاه" : titles[tab]}
      tabs={tabs}
      visible={(i) => canOpen(screen, i)}
      index={Math.min(4, tab)}
      go={go}
      back={person ? () => go(1) : item ? () => go(2) : tab > 4 ? () => go(4) : undefined}
    >
      {person && <UserFile screen={screen} person={person} />}
      {tab >= 8 && canOpen(screen, tab) && <Management key={tab} index={tab} screen={screen} />}
      {(tab === 0 || tab === 5) && (
        <>
          <Text style={css.text}>از {fa(data.bookings.length)} رزرو ثبت‌شده</Text>
          <Stats
            items={(
              [
                ["اقامتگاه‌ها", fa(data.stays.length), I.House, () => go(2)],
                ["مجموع کاربران", fa(data.people.length), I.Users, () => go(1)],
                ["ارزش تأییدشده", money(total), I.Wallet, () => go(5)],
                ["رزروها", fa(data.bookings.length), I.CalendarDays, () => go(3)],
              ] as React.ComponentProps<typeof Stats>["items"]
            ).filter((_, i) => canOpen(screen, [2, 1, 5, 3][i]))}
          />
          {canOpen(screen, 5) && <Trend data={data} />}
          {tab === 0 && (
            <Button light title={"اعلان‌ها · " + fa(data.unreadNotifications || 0)} onPress={() => go(32)} />
          )}
          {tab === 0 && canOpen(screen, 2) && (
            <Button
              light
              title={"در انتظار تأیید · " + fa(data.stays.filter((s) => s.status === "pending").length)}
              onPress={() => {
                go(2);
                change(2);
              }}
            />
          )}
          {tab === 5 &&
            data.stays.map((s) => (
              <View key={s.id} style={[css.card, css.row]}>
                <Text style={css.text}>{s.title}</Text>
                <Text>{fa(data.bookings.filter((b) => b.stayId === s.id).length)} رزرو</Text>
              </View>
            ))}
        </>
      )}
      {tab >= 1 && tab <= 3 && !person && !item && (
        <>
          <Field placeholder="جست‌وجو…" value={q} onChangeText={search} />
          <Choices
            items={
              tab === 1
                ? ["همه", "مسافران", "میزبانان"]
                : tab === 2
                  ? ["همه", "فعال", "در انتظار", "رد شده"]
                  : ["همه", "تأیید شده", "در انتظار", "لغو شده"]
            }
            value={filter}
            set={change}
          />
        </>
      )}
      {tab === 1 &&
        !person &&
        view.people
          .filter((p) => !filter || p.role === (filter === 1 ? "guest" : "host"))
          .map((p) => (
            <Pressable onPress={() => inspect(p)} style={[css.card, css.row]} key={p.id}>
              <I.UserRound color={green} />
              <Text style={css.title}>{p.name}</Text>
              <TagText status={roles[p.role]} />
            </Pressable>
          ))}
      {tab === 2 &&
        !item &&
        view.stays.map((s) => (
          <Pressable style={[css.card, css.row]} key={s.id} onPress={() => select(s)}>
            <View style={{ width: 87 }}>
              <Cover screen={screen} stay={s} height={72} />
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={css.title}>{s.title}</Text>
              <Text style={css.text}>{s.city}</Text>
            </View>
            <TagText status={s.status} />
          </Pressable>
        ))}
      {item && (
        <View style={css.card}>
          <Album screen={screen} stay={item} />
          <Text style={css.title}>{item.title}</Text>
          <Text style={css.text}>
            {item.city} · {fa(item.capacity)} نفر · {money(item.rateIrr)}
          </Text>
          <Text style={css.text}>{item.description}</Text>
          <Field value={reason} onChangeText={why} placeholder="دلیل تصمیم" />
          {item.status !== "published" && (
            <Button title="تأیید و انتشار" disabled={!reason.trim()} onPress={() => review("published")} />
          )}
          {item.status !== "rejected" && (
            <Button
              title="رد و توقف انتشار"
              red
              disabled={!reason.trim()}
              onPress={() => review("rejected")}
            />
          )}
        </View>
      )}
      {tab === 3 && <Reservations screen={screen} items={view.bookings} />}
      {tab === 4 && (
        <MenuSections
          go={go}
          titles={titles}
          groups={managementGroups.map(([label, ...ids]) => [
            label,
            ...ids.filter((i) => canOpen(screen, i)),
          ])}
        />
      )}
      {tab === 6 && <Help screen={screen} />}
      {tab === 7 && (
        <>
          <Text style={css.title}>{data.me.name}</Text>
          <Button title="تازه‌سازی" icon={I.RefreshCw} light onPress={screen.reload} />
          <Button title="خروج از حساب" red onPress={screen.logout} />
        </>
      )}
    </Frame>
  );
}
export default function App() {
  return <Session role="admin">{(p) => <Admin {...p} />}</Session>;
}
