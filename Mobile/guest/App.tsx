import { Account, accountTitles } from "./Account";
import { PropertyInfo, Quote, Receipt } from "./Booking";
import Album, { Cover } from "../common/Album";
import { useRemote } from "../common/Records";
import { Help } from "../common/Support";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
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
  TagText,
  type Screen,
  MenuSections,
  type Tab,
} from "../common/kit";
import { quote, date, fa, results, money, nights, shift, digits, type Stay } from "../../Shared/stays";

const tabs: Tab[] = [
  ["خانه", I.House],
  ["جست‌وجو", I.Search],
  ["علاقه‌مندی‌ها", I.Heart],
  ["سفرهای من", I.CalendarDays],
  ["حساب کاربری", I.UserRound],
];
const titles = [
  "جامان",
  "نتایج جست‌وجو",
  "علاقه‌مندی‌ها",
  "سفرهای من",
  "حساب کاربری",
  "جزئیات اقامتگاه",
  "تأیید و ثبت درخواست",
  "ثبت درخواست",
  "پشتیبانی",
  ...accountTitles,
];
function Guest(screen: Screen) {
  const { data, run } = screen;
  const [tab, set] = useState(0),
    [q, search] = useState(""),
    [category, choose] = useState(0);
  const [picked, select] = useState<Stay>(),
    [arrival, arrive] = useState(""),
    [departure, leave] = useState(""),
    [guests, count] = useState(data.travel?.guests || 2);
  const item = picked && data.stays.find((s) => s.id === picked.id);
  const [sort, order] = useState(0),
    [amenities, filter] = useState<string[]>([]),
    [more, expand] = useState(false),
    [shown, show] = useState(12),
    [trip, find] = useState("");
  useEffect(() => show(12), [q, category, sort, amenities, tab]);
  const [field, pick] = useState(""),
    [offset, move] = useState(0),
    [limit, price] = useState(""),
    saved = data.favorites;
  const [blocked, block] = useState<string[]>([]),
    [checking, wait] = useState(false),
    [error, warn] = useState("");
  const [comparison, compare] = useState<string[]>([]);
  const selected = data.stays.filter((s) => comparison.includes(s.id));
  function toggle(id: string) {
    compare(
      selected.some((s) => s.id === id)
        ? selected.filter((s) => s.id !== id).map((s) => s.id)
        : [...selected.map((s) => s.id), id].slice(0, 4),
    );
  }
  function go(i: number) {
    if (screen.authenticate && (i === 3 || i === 4 || i >= 6)) {
      screen.authenticate(() => navigate(i));
      return;
    }
    navigate(i);
  }
  function navigate(i: number) {
    set(i);
    pick("");
    if (i <= 4) select(undefined);
  }
  function reset() {
    arrive("");
    leave("");
    count(2);
    search("");
    choose(0);
    price("");
    order(0);
    filter([]);
  }
  function favorite(s: Stay) {
    void run("favorites/" + s.id + "?saved=" + !saved.includes(s.id), {}, "PUT");
  }
  const duration = arrival && departure ? nights(arrival, departure) : 0;
  useEffect(() => {
    let active = true;
    wait(false);
    warn("");
    block([]);
    if (duration > 0) {
      wait(true);
      screen
        .availability(arrival, departure, guests)
        .then((b) => {
          if (active) block(b);
        })
        .catch((e) => {
          if (active) warn(e.message);
        })
        .finally(() => {
          if (active) wait(false);
        });
    }
    return () => {
      active = false;
    };
  }, [arrival, departure, data, duration, guests]);
  const categories = ["همه", "ویلا", "کلبه", "آپارتمان", "خانه روستایی", "بوم‌گردی", "سوئیت"];
  const list =
    tab === 2
      ? data.stays.filter((s) => saved.includes(s.id))
      : results(data, q, "").stays.filter(
          (s) =>
            s.capacity >= guests &&
            !blocked.includes(s.id) &&
            (!limit ||
              (duration > 0 && duration <= 90 ? quote(data, s, arrival, departure) / duration : s.rateIrr) <=
                Number(digits(limit)) * 10) &&
            amenities.every((id) => s.amenityIds?.includes(id)) &&
            (!category || s.kind === categories[category]),
        );
  if (sort && tab === 1) {
    const priceOf = (s: Stay) =>
      duration > 0 && duration <= 90 ? quote(data, s, arrival, departure) : s.rateIrr;
    list.sort((a, b) =>
      sort === 3 ? (b.rating || 0) - (a.rating || 0) : (sort === 1 ? 1 : -1) * (priceOf(a) - priceOf(b)),
    );
  }
  const dates = (
    <>
      <View style={css.row}>
        {["ورود", "خروج"].map((l, i) => (
          <Pressable
            style={{ flex: 1, borderRadius: 12, borderColor: "#dfe6ea", borderWidth: 1, padding: 12 }}
            key={l}
            onPress={() => {
              move(0);
              pick(l);
            }}
          >
            <Text style={{ textAlign: "right", color: green, fontWeight: "bold" }}>تاریخ {l}</Text>
            <Text style={css.text}>
              {(i ? departure : arrival) ? date(i ? departure : arrival) : "انتخاب تاریخ"}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={css.row}>
        <Text style={css.text}>تعداد مسافر</Text>
        <Button title="+" light disabled={guests === 100} onPress={() => count(guests + 1)} />
        <Text style={css.title}>{fa(guests)}</Text>
        <Button title="−" light disabled={guests === 1} onPress={() => count(guests - 1)} />
      </View>
    </>
  );
  const min = field === "ورود" ? data.today : shift(arrival || data.today, 1);
  const calendar = useRemote<string[]>(
    screen,
    field && item
      ? "stay-calendar?stayId=" + item.id + "&start=" + shift(min, offset) + "&guests=" + guests
      : "",
  );
  const back = field
    ? () => pick("")
    : tab === 5
      ? () => go(1)
      : tab === 6
        ? () => go(5)
        : tab === 7
          ? () => go(3)
          : tab >= 8
            ? () => go(4)
            : undefined;
  const unavailable = item && blocked.includes(item.id);
  return (
    <Frame
      {...screen}
      cover={!tab && !field}
      title={field ? "انتخاب تاریخ " + field : titles[tab]}
      tabs={tabs}
      index={tab >= 8 ? 4 : tab === 7 ? 3 : tab > 4 ? 1 : tab}
      go={go}
      back={back}
    >
      {field ? (
        <View style={css.card}>
          <View style={css.row}>
            <Button light disabled={!offset} title="قبلی" onPress={() => move(offset - 28)} />
            <Text>{date(shift(min, offset))}</Text>
            <Button light title="بعدی" disabled={offset >= 700} onPress={() => move(offset + 28)} />
          </View>
          {calendar.feedback}
          <View style={css.grid}>
            {Array.from({ length: 28 }, (_, i) => {
              const d = shift(min, offset + i);
              const closed =
                field === "ورود" ? calendar.value?.includes(d) : calendar.value?.some((n) => n < d);
              const invalid =
                closed || calendar.pending || (field === "خروج" && nights(arrival || data.today, d) > 90);
              return (
                <Pressable
                  disabled={invalid}
                  key={d}
                  style={{
                    width: "22%",
                    paddingVertical: 12,
                    backgroundColor: invalid ? "#e4e6e9" : "#edf8f4",
                    opacity: invalid ? 0.5 : 1,
                    borderRadius: 9,
                  }}
                  onPress={() => {
                    if (field === "ورود") {
                      arrive(d);
                      if (d >= departure) leave("");
                      if (tab === 0) {
                        move(0);
                        pick("خروج");
                        return;
                      }
                    } else {
                      leave(d);
                      if (!arrival) arrive(data.today);
                    }
                    pick("");
                  }}
                >
                  <Text style={{ textAlign: "center", color: green }}>
                    {date(d).split("/").slice(-2).join("/")}
                  </Text>
                  {item && field === "ورود" && !invalid && (
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={{ textAlign: "center", fontSize: 11 }}
                    >
                      {fa(quote(data, item, d, shift(d, 1)) / 10)}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : (
        <>
          {tab === 0 && (
            <View>
              <Picture i={-2} height={214} />
              <View
                style={{
                  position: "absolute",
                  top: 0,
                  right: 0,
                  left: 0,
                  height: 214,
                  padding: 18,
                  borderRadius: 13,
                  backgroundColor: "#00213760",
                }}
              >
                <View style={[css.row, { marginBottom: 15 }]}>
                  <Pressable
                    onPress={() => go(4)}
                    style={{ backgroundColor: "white", padding: 7, borderRadius: 20 }}
                  >
                    <I.UserRound size={19} color={green} />
                  </Pressable>
                  {screen.authenticate ? (
                    <Pressable accessibilityRole="button" onPress={() => go(4)} hitSlop={10}>
                      <Text style={{ color: "white", fontWeight: "bold" }}>ورود یا ثبت‌نام</Text>
                    </Pressable>
                  ) : (
                    <Text style={{ color: "white" }}>{screen.demo ? "آزمایشی" : ""}</Text>
                  )}
                  <Pressable
                    style={{ backgroundColor: "white", padding: 7, borderRadius: 20 }}
                    onPress={() => go(2)}
                  >
                    <I.Heart size={19} color={green} />
                  </Pressable>
                </View>
                <Text style={[css.title, { color: "white", fontSize: 23 }]}>رزرو اقامتگاه و ویلا</Text>
                <Text style={[css.title, { color: "white" }]}>در بهترین مقاصد ایران</Text>
              </View>
            </View>
          )}
          {tab <= 1 && (
            <>
              <View
                style={[css.card, { marginTop: tab === 0 ? -49 : 0, marginHorizontal: tab === 0 ? 8 : 0 }]}
              >
                <Field placeholder="مقصد یا منطقه" value={q} onChangeText={search} />
                {tab === 0 ? (
                  <View style={css.row}>
                    <Pressable
                      onPress={() => {
                        move(0);
                        pick("ورود");
                      }}
                      style={{ flex: 1, padding: 6 }}
                    >
                      <Text style={css.text}>تاریخ ورود و خروج</Text>
                      <Text style={{ fontSize: 12, textAlign: "right", color: green }}>
                        {arrival
                          ? date(arrival) + (departure ? " تا " + date(departure) : "")
                          : "انتخاب تاریخ"}
                      </Text>
                    </Pressable>
                    <Pressable onPress={() => count(Math.min(guests + 1, 100))} hitSlop={6}>
                      <I.Plus size={19} color={green} />
                    </Pressable>
                    <Text style={css.text}>{fa(guests)} مهمان</Text>
                    <Pressable hitSlop={8} onPress={() => count(Math.max(1, guests - 1))}>
                      <Text style={css.title}>−</Text>
                    </Pressable>
                  </View>
                ) : (
                  dates
                )}
                {tab === 1 && (
                  <Field
                    value={limit}
                    onChangeText={price}
                    placeholder="حداکثر قیمت هر شب به تومان"
                    keyboardType="number-pad"
                  />
                )}
                <Button
                  title={tab === 0 ? "جست‌وجوی اقامتگاه" : "پاک کردن فیلترها"}
                  icon={I.Search}
                  onPress={() => (tab === 0 ? go(1) : reset())}
                />
              </View>
              {tab === 0 ? (
                <View style={css.row}>
                  {[I.Building2, I.House, I.Trees, I.Mountain, I.Tag].map((Icon, i) => (
                    <Pressable
                      key={i}
                      style={{
                        flex: 1,
                        alignItems: "center",
                        paddingVertical: 8,
                        backgroundColor: "white",
                        borderRadius: 13,
                        gap: 5,
                      }}
                      onPress={() => {
                        choose([3, 1, 2, 4, 5][i]);
                        go(1);
                      }}
                    >
                      <Icon size={23} color={["#3687cd", "#9b5729", green, "#c78412", "#0094a2"][i]} />
                      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 11, color: "#26373d" }}>
                        {["آپارتمان", "ویلا", "کلبه جنگلی", "خانه روستایی", "بوم‌گردی"][i]}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <>
                  <Choices items={categories} value={category} set={choose} />
                  <Choices
                    items={["پیش‌فرض", "ارزان‌ترین", "گران‌ترین", "بالاترین امتیاز"]}
                    value={sort}
                    set={order}
                  />
                  <Button light title={"امکانات · " + fa(amenities.length)} onPress={() => expand(!more)} />
                  {more && (
                    <View style={css.grid}>
                      {data.amenities?.map((a) => (
                        <Button
                          key={a.id}
                          light={!amenities.includes(a.id)}
                          title={a.name}
                          onPress={() =>
                            filter(
                              amenities.includes(a.id)
                                ? amenities.filter((id) => id !== a.id)
                                : [...amenities, a.id],
                            )
                          }
                        />
                      ))}
                    </View>
                  )}
                </>
              )}
              <Text style={css.title}>{tab === 0 ? "پیشنهادهای ویژه" : fa(list.length) + " اقامتگاه"}</Text>
            </>
          )}
          {(tab === 1 || tab === 2) && selected.length > 0 && (
            <>
              <View style={css.row}>
                <Text style={css.title}>مقایسه اقامتگاه‌ها · {fa(selected.length)} از ۴</Text>
                <Button light title="پاک کردن مقایسه" onPress={() => compare([])} />
              </View>
              <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
                {selected.map((s) => (
                  <View key={s.id} style={[css.card, { width: 186 }]}>
                    <Cover screen={screen} stay={s} height={95} />
                    <Text style={[css.title, { height: 54 }]} numberOfLines={2}>
                      {s.title}
                    </Text>
                    <Text style={css.text} numberOfLines={1}>
                      {s.kind} · {s.city}
                    </Text>
                    <Text style={css.text}>هر شب از {money(s.rateIrr)}</Text>
                    <Text style={css.text}>ظرفیت {fa(s.capacity)} نفر</Text>
                    <Text style={css.text}>{s.rating ? "امتیاز " + fa(s.rating) : "بدون امتیاز"}</Text>
                    <Button
                      title="مشاهده جزئیات"
                      onPress={() => {
                        select(s);
                        set(5);
                      }}
                    />
                    <Button light title="حذف از مقایسه" onPress={() => toggle(s.id)} />
                    <Text style={css.text}>
                      {data.amenities
                        ?.filter((a) => s.amenityIds?.includes(a.id))
                        .map((a) => a.name)
                        .join("، ") || "امکانات ثبت نشده"}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            </>
          )}
          {tab <= 2 &&
            (checking ? (
              <Text style={css.text}>در حال بررسی ظرفیت…</Text>
            ) : error ? (
              <Text style={css.text}>{error}</Text>
            ) : (
              <View style={css.grid}>
                {!list.length && (
                  <Text style={css.text}>
                    {tab === 2
                      ? "اقامتگاهی به علاقه‌مندی‌ها اضافه نکرده‌اید."
                      : "اقامتگاهی با این شرایط پیدا نشد."}
                  </Text>
                )}
                {list.slice(0, shown).map((s) => (
                  <View
                    key={s.id}
                    style={[css.card, { width: tab === 0 ? "48%" : "100%", padding: 7, gap: 5 }]}
                  >
                    <Pressable
                      onPress={() => {
                        select(s);
                        set(5);
                      }}
                    >
                      <Cover screen={screen} stay={s} height={tab === 0 ? 94 : 147} />
                    </Pressable>
                    <Pressable
                      accessibilityLabel="علاقه‌مندی"
                      hitSlop={8}
                      onPress={() => favorite(s)}
                      style={{
                        position: "absolute",
                        left: 17,
                        top: 17,
                        padding: 6,
                        backgroundColor: "white",
                        borderRadius: 16,
                      }}
                    >
                      <I.Heart
                        size={17}
                        color={saved.includes(s.id) ? "#ec414b" : green}
                        fill={saved.includes(s.id) ? "#ec414b" : "transparent"}
                      />
                    </Pressable>
                    <Text numberOfLines={1} style={[css.title, { fontSize: 15 }]}>
                      {s.title}
                    </Text>
                    <Text style={css.text}>
                      {s.city} · {fa(s.capacity)} نفر
                    </Text>
                    <Text style={{ color: green, textAlign: "right", fontWeight: "bold" }}>
                      {money(s.rateIrr)}
                    </Text>
                    {tab !== 0 && (
                      <Button
                        light
                        disabled={selected.length >= 4 && !comparison.includes(s.id)}
                        title={comparison.includes(s.id) ? "لغو انتخاب" : "افزودن به مقایسه"}
                        onPress={() => toggle(s.id)}
                      />
                    )}
                    <Button
                      title="رزرو مستقیم"
                      onPress={() => {
                        select(s);
                        set(5);
                      }}
                    />
                  </View>
                ))}
                {list.length > shown && <Button title="نمایش بیشتر" light onPress={() => show(shown + 12)} />}
                {!list.length && <Text style={css.text}>اقامتگاهی برای نمایش وجود ندارد.</Text>}
              </View>
            ))}
          {tab === 3 && (
            <>
              <Button title="رزرو اقامتگاه دیگر" onPress={() => go(1)} />
              <Field placeholder="جست‌وجوی عنوان یا کد رزرو" value={trip} onChangeText={find} />
              <Reservations
                screen={screen}
                items={results(data, trip, "").bookings}
                extra={(b) => <Receipt screen={screen} booking={b} />}
              />
            </>
          )}
          {tab === 4 && (
            <>
              <Text style={css.title}>سلام {data.me.name}</Text>
              <MenuSections
                go={go}
                titles={titles}
                groups={[
                  ["اطلاعات و امنیت حساب", 14, 9, 15, 20],
                  ["جستجو و برنامه سفر", 1, 2, 19, 13],
                  ["سفرهای من و امتیازها", 3, 10, 11, 16],
                  ["پیام‌ها و پشتیبانی", 17, 18, 8, 12],
                ]}
              />
              <Button red title="خروج از حساب" onPress={screen.logout} />
            </>
          )}
          {tab === 8 && <Help screen={screen} />}
          {tab >= 9 && (
            <Account
              key={tab}
              index={tab}
              {...{ screen, arrival, departure, guests }}
              visit={(s, a, b, g) => {
                arrive(a);
                leave(b);
                count(g);
                select(s);
                set(5);
              }}
            />
          )}
          {!item && tab >= 5 && tab <= 7 && (
            <View style={css.card}>
              <Text style={css.text}>این اقامتگاه دیگر در فهرست موجود نیست.</Text>
              <Button title="بازگشت به جست‌وجو" onPress={() => go(1)} />
            </View>
          )}
          {item && tab >= 5 && tab <= 7 && (
            <>
              {tab === 7 && (
                <View style={css.card}>
                  <I.Check size={46} color={green} />
                  <Text style={css.title}>درخواست رزرو ثبت شد</Text>
                  <TagText status="requested" />
                </View>
              )}
              <Album key={item.id} stay={item} screen={screen} />
              <Text style={css.title}>{item.title}</Text>
              <Text style={css.text}>
                {item.city} · ظرفیت {fa(item.capacity)} نفر · هر شب {money(item.rateIrr)}
              </Text>
              {tab === 5 ? (
                <View style={css.card}>
                  <PropertyInfo screen={screen} stay={item} arrival={arrival} />
                  {dates}
                </View>
              ) : (
                <Text style={css.text}>
                  {date(arrival)} تا {date(departure)} · {fa(guests)} نفر
                </Text>
              )}
              {tab === 7 ? (
                <>
                  <Button title="رزرو جای دیگر در همین بازه" onPress={() => go(1)} />
                  <Button title="مشاهده سفرهای من" light onPress={() => go(3)} />
                </>
              ) : (
                <>
                  {!!(error || unavailable || guests > item.capacity) && (
                    <Text style={css.text}>
                      {error || (unavailable ? "این بازه دیگر آزاد نیست" : "تعداد مسافر بیش از ظرفیت است")}
                    </Text>
                  )}
                  {tab === 6 && (
                    <Text style={css.text}>
                      درخواست برای تأیید مالک ارسال می‌شود. در این مرحله وجهی دریافت نمی‌شود.
                    </Text>
                  )}
                  <Quote
                    key={item.id + arrival + departure + guests}
                    {...{ screen, arrival, departure, guests }}
                    stay={item}
                    disabled={checking || !!error || !!unavailable}
                    checkout={tab === 6}
                    next={() => go(6)}
                    done={() => set(7)}
                  />
                </>
              )}
            </>
          )}
        </>
      )}
    </Frame>
  );
}
export default function App() {
  return (
    <Session role="guest" browseGuest>
      {(p) => <Guest {...p} />}
    </Session>
  );
}
