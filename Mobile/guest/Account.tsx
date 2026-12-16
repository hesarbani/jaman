import React, { useState } from "react";
import { Text, View } from "react-native";
import { Button, Choices, css, Field, type Screen } from "../common/kit";
import { confirm, Inbox, Records, useRemote, type Feed } from "../common/Records";
import { Chat, requestId } from "../common/Chat";
import { date, digits, fa, money, nights, shift, type Stay } from "../../Shared/stays";
const feeds: Feed[] = [
  {
    title: "احراز هویت",
    path: "guest/verification",
    list: "",
    fields: "firstName lastName phone verifiedUtc ready",
  },
  {
    title: "نظرات و امتیازات من",
    path: "reviews",
    list: "rows",
    fields: "title rating body status hostReply createdUtc",
    page: true,
    query: true,
  },
  {
    title: "هشدارهای کاهش قیمت",
    path: "guest/price-alerts",
    list: "",
    fields: "title arrival departure currentIrr targetIrr status",
  },
  {
    title: "اختلافات من",
    path: "disputes",
    list: "rows",
    fields: "title subject state createdUtc outcome",
    page: true,
    query: true,
  },
  { title: "مجله سفر", path: "blog", list: "rows", fields: "title summary description publishedUtc" },
];
export const accountTitles = [
  ...feeds.map((f) => f.title),
  "اطلاعات شخصی",
  "تنظیمات سفر",
  "باشگاه مسافران",
  "گفتگو با میزبان",
  "اعلان‌ها",
  "برنامه‌ریز سفر",
  "نشست‌های من",
];
type Profile = {
  revision: number;
  displayName: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  birth?: string;
  phone?: string;
  gender?: string;
  cityId?: string;
  preferences?: string;
};
function Edit({ screen, p }: { screen: Screen; p: Profile }) {
  const [form, set] = useState({ ...p });
  return (
    <View style={css.card}>
      <Text style={css.title}>{p.phone || p.displayName}</Text>
      {(
        [
          ["displayName", "نام نمایشی"],
          ["firstName", "نام"],
          ["lastName", "نام خانوادگی"],
          ["birth", "تولد شمسی · ۱۳۷۵/۰۱/۰۱"],
          ["email", "ایمیل"],
          ["preferences", "ترجیحات سفر"],
        ] as const
      ).map(([k, label]) => (
        <View key={k}>
          <Text style={css.text}>{label}</Text>
          <Field
            value={form[k] || ""}
            autoCapitalize="none"
            onChangeText={(v) => set({ ...form, [k]: k === "birth" ? digits(v) : v })}
          />
        </View>
      ))}
      <Button
        title="ذخیره پروفایل"
        onPress={() =>
          confirm("اطلاعات شخصی", "تغییرات ذخیره شود؟", () =>
            screen.run(
              "guest/profile",
              {
                displayName: form.displayName,
                firstName: form.firstName,
                lastName: form.lastName,
                email: form.email,
                birth: form.birth || null,
                preferences: form.preferences,
                gender: p.gender,
                cityId: p.cityId,
                revision: p.revision,
                photoAction: "keep",
                confirm: true,
              },
              "PUT",
            ),
          )
        }
      />
    </View>
  );
}
const styles = ["nature", "culture", "family"],
  paces = ["slow", "full"];
function Defaults({ screen }: { screen: Screen }) {
  const d = screen.data.travel;
  const [guests, set] = useState(String(d?.guests || 2)),
    [style, select] = useState(styles.indexOf(d?.style || "nature")),
    [pace, choose] = useState(paces.indexOf(d?.pace || "slow")),
    [personalize, allow] = useState(d?.personalize ?? false);
  return (
    <View style={css.card}>
      <Text style={css.text}>تعداد پیش‌فرض مسافر</Text>
      <Field keyboardType="number-pad" value={guests} onChangeText={(x) => set(digits(x))} />
      <Choices items={["طبیعت", "فرهنگ", "خانوادگی"]} value={style} set={select} />
      <Choices items={["آرام", "پربرنامه"]} value={pace} set={choose} />
      <Choices items={["بدون شخصی‌سازی", "شخصی‌سازی"]} value={+personalize} set={(i) => allow(!!i)} />
      <Button
        title="ذخیره تنظیمات"
        disabled={!Number.isInteger(+guests) || +guests < 1 || +guests > 100}
        onPress={() =>
          screen.run(
            "guest/settings",
            {
              action: "travel",
              travel: {
                guests: +guests,
                style: styles[style],
                pace: paces[pace],
                personalize,
                revision: d?.revision ?? 0,
              },
            },
            "PUT",
          )
        }
      />
    </View>
  );
}
type Club = {
  enabled: boolean;
  balance: { balance: number; vouchers: { id: string; code: string; status: string; expiresUtc: string }[] };
  offers: { points: number; valueIrr: number; minimumIrr: number }[];
};
function Loyalty({ screen }: { screen: Screen }) {
  const { value: v, feedback } = useRemote<Club>(screen, "guest/loyalty");
  if (!v) return feedback;
  if (!v.enabled) return <Text style={css.text}>باشگاه در حال حاضر فعال نیست.</Text>;
  return (
    <>
      <Text style={css.title}>{fa(v.balance.balance)} امتیاز قابل استفاده</Text>
      {v.offers.map((o) => (
        <View key={o.points} style={css.card}>
          <Text style={css.text}>
            {money(o.valueIrr)} تخفیف برای خرید از {money(o.minimumIrr)}
          </Text>
          <Button
            disabled={o.points > v.balance.balance}
            title={"دریافت با " + fa(o.points) + " امتیاز"}
            onPress={() =>
              confirm("دریافت کد", fa(o.points) + " امتیاز برای این کد نگهداری شود؟", () =>
                screen.run("guest/loyalty", { id: requestId(), action: "issue", points: o.points }, "PUT"),
              )
            }
          />
        </View>
      ))}
      {v.balance.vouchers.map((x) => (
        <View key={x.id} style={css.card}>
          <Text selectable style={css.text}>
            {x.code || "کد مصرف شده"} · {date(x.expiresUtc)}
          </Text>
          {x.status === "ready" && (
            <Button
              light
              title="آزادسازی امتیاز"
              onPress={() =>
                confirm("آزادسازی", "کد باطل شود؟", () =>
                  screen.run("guest/loyalty", { action: "release", id: x.id }, "PUT"),
                )
              }
            />
          )}
        </View>
      ))}
    </>
  );
}
type Option = {
  stayId: string;
  title: string;
  version: string;
  priceIrr: number;
  reasons: string[];
  days: { day: string; activities: string[] }[];
};
type PlannerProps = {
  screen: Screen;
  arrival: string;
  departure: string;
  guests: number;
  visit: (s: Stay, a: string, b: string, g: number) => void;
};
function Planner({ screen, arrival, departure, guests, visit }: PlannerProps) {
  const [city, set] = useState(""),
    [budget, limit] = useState(""),
    [key, plan] = useState("");
  const travel = screen.data.travel;
  const a = arrival || shift(screen.data.today, 7),
    b = departure || shift(a, 2);
  const input = {
    city: city.trim() || null,
    arrival: a,
    departure: b,
    guests,
    budgetIrr: budget ? Number(budget) * 10 : null,
    amenities: [],
    style: travel?.style || "nature",
    pace: travel?.pace || "slow",
  };
  const signature = JSON.stringify(input);
  const { value, feedback, retry } = useRemote<{ options: Option[] }>(
    screen,
    key === signature ? "guest/trip-planner" : "",
    { action: "plan", input },
  );
  const saved = useRemote<{ id: string; plan: { option: Option; input: typeof input } }[]>(
    screen,
    "guest/trip-planner",
  );
  function card(o: Option, i: typeof input, id?: string) {
    const stay = screen.data.stays.find((s) => s.id === o.stayId);
    return (
      <View style={css.card} key={id || o.stayId}>
        <Text style={css.title}>
          {o.title} · {money(o.priceIrr)}
        </Text>
        <Text style={css.text}>{o.reasons.join(" · ")}</Text>
        {o.days.map((d) => (
          <Text key={d.day} style={css.text}>
            {date(d.day)} · {d.activities.join("، ")}
          </Text>
        ))}
        {stay && (
          <Button
            title="مشاهده و استعلام قیمت"
            onPress={() => visit(stay, i.arrival, i.departure, i.guests)}
          />
        )}
        {id ? (
          <Button
            red
            title="حذف برنامه"
            onPress={() =>
              confirm("حذف برنامه", o.title, () =>
                screen.run("guest/trip-planner", { action: "delete", id }, "PUT"),
              )
            }
          />
        ) : (
          <Button
            light
            title="ذخیره برنامه"
            onPress={() =>
              screen.run(
                "guest/trip-planner",
                {
                  action: "save",
                  input: i,
                  id: requestId(),
                  stayId: o.stayId,
                  expectedIrr: o.priceIrr,
                  version: o.version,
                },
                "PUT",
              )
            }
          />
        )}
      </View>
    );
  }
  return (
    <>
      <Text style={css.text}>
        {date(a)} تا {date(b)} · {fa(guests)} نفر · برای تغییر تاریخ و نفرات به جستجو بروید. حداکثر ۱۴ شب
      </Text>
      <Field placeholder="شهر مقصد (اختیاری)" value={city} onChangeText={set} />
      <Field
        placeholder="بودجه کل به تومان"
        value={budget}
        keyboardType="number-pad"
        onChangeText={(x) => limit(digits(x))}
      />
      <Button
        title="پیشنهاد برنامه سفر"
        disabled={nights(a, b) < 1 || nights(a, b) > 14}
        onPress={() => {
          plan(signature);
          retry();
        }}
      />
      {feedback}
      {value?.options.map((o) => card(o, input))}
      {value && !value.options.length && <Text style={css.text}>اقامتگاه متناسب پیدا نشد.</Text>}
      <Text style={css.title}>برنامه‌های ذخیره‌شده</Text>
      {saved.feedback}
      {saved.value?.map((x) => card(x.plan.option, x.plan.input, x.id))}
    </>
  );
}
export function Account(props: PlannerProps & { index: number }) {
  const { screen, index } = props;
  const profile = useRemote<Profile>(screen, index === 14 ? "guest/profile" : "");
  if (index === 14) return profile.value ? <Edit screen={screen} p={profile.value} /> : profile.feedback;
  if (index === 15) return <Defaults screen={screen} />;
  if (index === 16) return <Loyalty screen={screen} />;
  if (index === 17) return <Chat screen={screen} />;
  if (index === 18) return <Inbox screen={screen} />;
  if (index === 19) return <Planner {...props} />;
  if (index === 20)
    return (
      <Records
        screen={screen}
        feed={{
          title: "نشست‌ها",
          path: "guest/settings",
          list: "sessions",
          fields: "platform current lastSeenUtc expiresUtc",
        }}
        extra={(r) =>
          !r.current ? (
            <Button
              red
              title="پایان نشست"
              onPress={() =>
                confirm("پایان نشست", String(r.platform), () =>
                  screen.run("guest/settings", { action: "revoke", sessionId: r.id }, "PUT"),
                )
              }
            />
          ) : null
        }
      />
    );
  return (
    <Records
      screen={screen}
      feed={feeds[index - 9]}
      extra={(r) =>
        index === 11 ? (
          <View style={css.row}>
            {r.status !== "expired" && (
              <Button
                light
                title={r.status === "active" ? "توقف" : "فعال‌سازی"}
                onPress={() =>
                  screen.run(
                    "guest/price-alerts",
                    { action: r.status === "active" ? "pause" : "resume", id: r.id, revision: r.revision },
                    "PUT",
                  )
                }
              />
            )}
            <Button
              red
              title="حذف"
              onPress={() =>
                confirm("حذف هشدار", String(r.title), () =>
                  screen.run(
                    "guest/price-alerts",
                    { action: "delete", id: r.id, revision: r.revision },
                    "PUT",
                  ),
                )
              }
            />
          </View>
        ) : null
      }
    />
  );
}
