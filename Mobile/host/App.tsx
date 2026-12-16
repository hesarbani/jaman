import { Owner, ownerFeeds } from "./Owner";
import { Rules, Profile } from "./Preferences";
import Calendar from "./Calendar";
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
  Picture,
  Reservations,
  Session,
  Stats,
  TagText,
  Trend,
  type Screen,
  MenuSections,
  type Tab,
} from "../common/kit";
import { fa, results, money, date, shift, kinds, digits, type Stay } from "../../Shared/stays";

const tabs: Tab[] = [
  ["داشبورد", I.LayoutGrid],
  ["اقامتگاه‌ها", I.House],
  ["رزروها", I.CalendarDays],
  ["تقویم", I.CalendarCheck],
  ["پروفایل", I.UserRound],
];
function Form({ screen, s, done }: { screen: Screen; s?: Stay; done: () => void }) {
  const [title, name] = useState(s?.title || ""),
    [city, locate] = useState(s?.city || ""),
    [description, describe] = useState(s?.description || "");
  const [capacity, cap] = useState(String(s?.capacity || 2)),
    [price, set] = useState(s ? String(s.rateIrr / 10) : "");
  const [picture, pic] = useState(s?.picture || 0),
    [kind, type] = useState(s ? Math.max(0, kinds.indexOf(s.kind)) : 0);
  const [amenities, pick] = useState(s?.amenityIds || []);
  async function submit() {
    const body = {
      title,
      city,
      description,
      kind: kinds[kind],
      picture,
      capacity: Number(digits(capacity)),
      rateIrr: Number(digits(price)) * 10,
      version: s?.version,
      cityId: city === s?.city ? s.cityId : null,
      districtId: city === s?.city ? s.districtId : null,
      amenityIds: amenities,
    };
    if (await screen.run("stays" + (s ? "/" + s.id : ""), body, s ? "PUT" : "POST")) done();
  }
  return (
    <View style={css.card}>
      <Field placeholder="نام اقامتگاه" value={title} onChangeText={name} />
      <Field placeholder="شهر" value={city} onChangeText={locate} />
      <Choices items={kinds} value={kind} set={type} />
      <Text style={css.text}>ظرفیت به نفر</Text>
      <Field keyboardType="number-pad" value={capacity} onChangeText={cap} />
      <Text style={css.text}>قیمت هر شب به تومان</Text>
      <Field keyboardType="number-pad" value={price} onChangeText={set} />
      <Field placeholder="توضیحات" value={description} onChangeText={describe} multiline />
      <Text style={css.title}>امکانات</Text>
      <View style={css.grid}>
        {screen.data.amenities?.map((a) => (
          <Button
            key={a.id}
            title={a.name}
            light={!amenities.includes(a.id)}
            onPress={() =>
              pick(amenities.includes(a.id) ? amenities.filter((x) => x !== a.id) : [...amenities, a.id])
            }
          />
        ))}
      </View>
      {s && <Album screen={screen} stay={s} />}
      {screen.demo && !s?.details?.photoCount && (
        <>
          <Text style={css.text}>انتخاب تصویر نمونه</Text>
          <View style={css.grid}>
            {[0, 1, 2, 3].map((i) => (
              <Pressable
                key={i}
                style={{
                  width: "48%",
                  borderWidth: 3,
                  borderRadius: 16,
                  borderColor: i === picture ? green : "white",
                }}
                onPress={() => pic(i)}
              >
                <Picture i={i} height={73} />
              </Pressable>
            ))}
          </View>
        </>
      )}
      <Text style={css.text}>پس از ویرایش، انتشار مجدد به تأیید مدیر نیاز دارد.</Text>
      <Button
        title="ارسال برای بررسی"
        disabled={!title.trim() || !city.trim() || !price || !description.trim()}
        onPress={submit}
      />
    </View>
  );
}
function Host(screen: Screen) {
  const { data } = screen;
  const [tab, set] = useState(0),
    [q, search] = useState(""),
    [filter, change] = useState(0);
  const [item, select] = useState<Stay>(),
    [unit, choose] = useState(0);
  function go(i: number) {
    set(i);
    select(undefined);
    change(0);
    search("");
  }
  const titles = [
    "سلام " + data.me.name,
    "اقامتگاه‌های من",
    "رزروها",
    "تقویم و ظرفیت",
    "پروفایل",
    item ? "ویرایش اقامتگاه" : "ثبت اقامتگاه جدید",
    "پشتیبانی",
    "گزارش درآمد",
    ...ownerFeeds.map((f) => f.title),
    "کیف پول و درخواست تسویه",
    "حساب‌های بانکی",
    "گفتگو با مسافر",
    "اعلان‌ها",
    "امکانات و قوانین",
  ];
  const status = (
    tab === 1 ? ["", "published", "pending", "rejected"] : ["", "confirmed", "requested", "cancelled"]
  )[filter];
  const view = results(data, q, status);
  const confirmed = data.bookings.filter((b) => b.status === "confirmed");
  const total = confirmed.reduce((n, b) => n + b.totalIrr, 0);
  const upcoming = confirmed
    .filter((b) => b.arrival >= data.today)
    .sort((a, b) => a.arrival.localeCompare(b.arrival));
  const current = data.stays[unit] || data.stays[0];
  return (
    <Frame
      {...screen}
      title={titles[tab]}
      tabs={tabs}
      index={tab === 5 ? 1 : Math.min(tab, 4)}
      go={go}
      back={tab === 5 ? () => go(1) : tab > 5 ? () => go(4) : undefined}
    >
      {tab === 0 && (
        <>
          <Picture i={-3} height={86} />
          <Stats
            items={[
              ["ارزش رزروها", money(total), I.Wallet, () => go(7)],
              [
                "رزروهای این ماه",
                fa(
                  data.bookings.filter(
                    (b) =>
                      date(b.arrival).split("/").slice(0, 2).join("/") ===
                      date(data.today).split("/").slice(0, 2).join("/"),
                  ).length,
                ),
                I.CalendarDays,
                () => go(2),
              ],
              ["اقامتگاه‌ها", fa(data.stays.length), I.House, () => go(1)],
              [
                "در انتظار",
                fa(data.bookings.filter((b) => b.status === "requested").length),
                I.CalendarCheck,
                () => {
                  go(2);
                  change(2);
                },
              ],
            ]}
          />
          <View style={css.card}>
            <Text style={css.title}>رزروهای نزدیک</Text>
            {upcoming.slice(0, 2).map((b) => (
              <Pressable
                style={css.row}
                key={b.id}
                onPress={() => {
                  go(2);
                  search(b.id);
                }}
              >
                <View style={{ width: 64 }}>
                  {data.stays
                    .filter((s) => s.id === b.stayId)
                    .map((stay) => (
                      <Cover key={stay.id} screen={screen} stay={stay} height={45} />
                    ))}
                </View>
                <Text style={[css.text, { flex: 1 }]}>{b.title}</Text>
                <Text>{date(b.arrival)}</Text>
              </Pressable>
            ))}
            {!upcoming.length && <Text style={css.text}>رزرو پیش‌رو ندارید.</Text>}
          </View>
          <Text style={css.title}>دسترسی سریع</Text>
          <View style={css.row}>
            {[I.House, I.Plus, I.Tag, I.CalendarDays].map((Icon, i) => (
              <Pressable
                key={i}
                style={{
                  flex: 1,
                  borderRadius: 12,
                  paddingVertical: 10,
                  alignItems: "center",
                  gap: 6,
                  backgroundColor: "#edf6f2",
                }}
                onPress={() => go([1, 5, 3, 3][i])}
              >
                <Icon color={green} />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{ fontWeight: "bold", fontSize: 11, color: "#14332c" }}
                >
                  {["اقامتگاه‌ها", "ثبت اقامتگاه", "قیمت‌گذاری", "تقویم"][i]}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      {[1, 2].includes(tab) && (
        <>
          <Field placeholder="جست‌وجو…" value={q} onChangeText={search} />
          <Choices
            items={
              tab === 1
                ? ["همه", "فعال", "در انتظار", "رد شده"]
                : ["همه", "تأیید شده", "در انتظار", "لغو شده"]
            }
            value={filter}
            set={change}
          />
        </>
      )}
      {tab === 1 && (
        <>
          {view.stays.map((s) => (
            <View key={s.id} style={css.card}>
              <View style={css.row}>
                <View style={{ width: 88 }}>
                  <Cover screen={screen} stay={s} height={71} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={css.title}>{s.title}</Text>
                  <Text style={css.text}>
                    {s.city} · {fa(s.capacity)} نفر
                  </Text>
                </View>
                <TagText status={s.status} />
              </View>
              <Text style={css.text}>
                هر شب {money(s.rateIrr)} {s.reason}
              </Text>
              <View style={css.row}>
                <Button
                  title="ویرایش"
                  light
                  onPress={() => {
                    go(5);
                    select(s);
                  }}
                />
                <Button
                  icon={I.CalendarDays}
                  title="تقویم"
                  light
                  onPress={() => {
                    choose(data.stays.indexOf(s));
                    go(3);
                  }}
                />
              </View>
            </View>
          ))}
          <Button icon={I.Plus} title="ثبت اقامتگاه جدید" onPress={() => go(5)} />
        </>
      )}
      {tab === 2 && <Reservations screen={screen} items={view.bookings} />}
      {tab === 3 &&
        (current ? (
          <>
            <Choices items={data.stays.map((s) => s.title)} value={unit} set={choose} />
            <Calendar
              key={current.id + current.version}
              screen={screen}
              stay={current}
              viewBooking={(id) => {
                go(2);
                search(id);
              }}
            />
          </>
        ) : (
          <Button title="ثبت اقامتگاه" onPress={() => go(5)} />
        ))}
      {tab === 4 && (
        <>
          <Text style={css.title}>{data.me.name}</Text>
          <MenuSections
            go={go}
            titles={titles}
            groups={[
              ["اطلاعات مالک و تیم", 8, 9, 13],
              ["مدیریت اقامتگاه", 1, 5, 3, 21, 14],
              ["رزرو و مسافران", 2, 10, 19, 11, 12],
              ["امور مالی و گزارش‌ها", 17, 18, 15, 16, 7],
              ["ارتباط و پشتیبانی", 20, 6],
            ]}
          />
          <Button red title="خروج" onPress={screen.logout} />
        </>
      )}
      {tab === 8 && <Profile screen={screen} />}
      {tab === 21 &&
        (current ? (
          <>
            <Choices items={data.stays.map((s) => s.title)} value={unit} set={choose} />
            <Rules key={current.id} screen={screen} stay={current} />
          </>
        ) : (
          <Button title="ثبت اقامتگاه" onPress={() => go(5)} />
        ))}
      {tab >= 9 && tab <= 20 && <Owner key={tab} index={tab} screen={screen} />}
      {tab === 5 && <Form screen={screen} s={item} done={() => go(1)} />}
      {tab === 6 && <Help screen={screen} />}
      {tab === 7 && (
        <>
          <Text style={css.title}>ارزش رزروهای تأییدشده {money(total)}</Text>
          <Trend data={data} />
          {data.stays.map((s) => (
            <View key={s.id} style={[css.card, css.row]}>
              <Text style={css.text}>{s.title}</Text>
              <Text>
                {money(confirmed.filter((b) => b.stayId === s.id).reduce((n, b) => n + b.totalIrr, 0))}
              </Text>
            </View>
          ))}
        </>
      )}
    </Frame>
  );
}
export default function App() {
  return <Session role="host">{(p) => <Host {...p} />}</Session>;
}
