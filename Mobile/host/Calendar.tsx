import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Button, Choices, css, Field, green, type Screen } from "../common/kit";
import { confirm, useRemote } from "../common/Records";
import { date, digits, fa, money, quote, shift, type Stay } from "../../Shared/stays";
type Preview = {
  stamp: string;
  rows: { night: string; stayId?: string; before: number; after: number; result: string }[];
};
export default function Calendar({
  screen,
  stay,
  viewBooking,
}: {
  screen: Screen;
  stay: Stay;
  viewBooking: (id: string) => void;
}) {
  const { data } = screen;
  const [offset, move] = useState(0),
    [days, pick] = useState<string[]>([]),
    [action, choose] = useState(0),
    [text, write] = useState("");
  const [other, include] = useState<string[]>([]),
    [strategy, change] = useState(0);
  const [min, floor] = useState(String(Math.round(stay.rateIrr * 0.07))),
    [max, cap] = useState(String(Math.round(stay.rateIrr * 0.15)));
  const [requested, preview] = useState("");
  const smart = action === 5,
    pricing = action >= 4;
  const range = [...days].sort();
  const contiguous = range.every((d, i) => shift(range[0], i) === d);
  const input = smart
    ? {
        stayId: stay.id,
        start: range[0],
        nights: range.length,
        minToman: +min,
        maxToman: +max,
        strategy: ["balanced", "occupancy", "premium"][strategy],
        keepDaily: true,
      }
    : { stayIds: [stay.id, ...other], nights: range, mode: "fixed", value: +text, keepDaily: false };
  const valid =
    days.length > 0 &&
    (smart
      ? contiguous && days.length <= 30 && +max >= +min && +min >= 1
      : action === 4
        ? Number.isInteger(+text) && +text > 0
        : action === 2
          ? Number.isInteger(+text) && +text > 0 && +text <= stay.capacity
          : action !== 0 || !!text.trim());
  const key = JSON.stringify(input);
  const { value, feedback } = useRemote<Preview>(
    screen,
    pricing && requested === key ? "host/pricing/" + (smart ? "suggest" : "preview") : "",
    input,
  );
  const actionName = [
    "مسدود کردن",
    "باز کردن",
    "تغییر ظرفیت",
    "ظرفیت پیش‌فرض",
    "قیمت گروهی",
    "پیشنهاد هوشمند",
  ];
  const limits = data.nightLimits?.filter((l) => l.stayId === stay.id) ?? [];
  const changes = value?.rows.filter((x) => x.result === "change") || [];
  function save() {
    const command = pricing
      ? {
          ...input,
          stamp: value?.stamp,
          ...(smart ? { selected: changes.map((x) => x.night), confirm: true } : {}),
        }
      : {
          stayId: stay.id,
          version: stay.version,
          days: range.map((night) => ({
            night,
            revision: limits.find((l) => l.night === night)?.revision ?? null,
          })),
          action: ["block", "open", "capacity", "default"][action],
          capacity: action === 2 ? +text : null,
          reason: action === 0 ? text : null,
        };
    confirm(
      actionName[action],
      stay.title +
        " · " +
        fa(days.length) +
        " شب" +
        (action === 4 ? " · " + fa(other.length + 1) + " اقامتگاه" : ""),
      async () => {
        if (
          await screen.run(
            pricing ? (smart ? "host/pricing/confirm" : "host/pricing") : "host/calendar",
            command,
            "PUT",
          )
        ) {
          pick([]);
          preview("");
          write("");
          include([]);
        }
      },
    );
  }
  return (
    <>
      <View style={css.row}>
        <Button light title="قبلی" disabled={!offset} onPress={() => move(offset - 28)} />
        <Text>{date(shift(data.today, offset))}</Text>
        <Button light title="بعدی" disabled={offset >= 700} onPress={() => move(offset + 28)} />
      </View>
      <View style={[css.grid, { gap: 5 }]}>
        {Array.from({ length: 28 }, (_, i) => {
          const day = shift(data.today, offset + i);
          const limit = limits.find((x) => x.night === day);
          const b = data.bookings.find(
            (x) => x.stayId === stay.id && x.status !== "cancelled" && x.arrival <= day && day < x.departure,
          );
          const active = days.includes(day);
          return (
            <Pressable
              key={day}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: active }}
              style={{
                width: "23%",
                padding: 6,
                borderRadius: 9,
                backgroundColor: active ? green : b ? "#ffe2e2" : limit?.blockReason ? "#dce0e5" : "#e4f9ef",
              }}
              onPress={() => {
                if (b) return viewBooking(b.id);
                preview("");
                pick(active ? days.filter((x) => x !== day) : [...days, day]);
              }}
            >
              <Text style={{ textAlign: "center", fontWeight: "700", color: active ? "white" : "#0e3836" }}>
                {date(day).split("/").slice(-2).join("/")}
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{ textAlign: "center", fontSize: 12, color: active ? "white" : "#254637" }}
              >
                {b ? "رزرو" : limit?.blockReason ? "مسدود" : fa(limit?.capacity ?? stay.capacity) + " نفر"}
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{ textAlign: "center", fontSize: 11, color: active ? "white" : "#264938" }}
              >
                {fa(quote(data, stay, day, shift(day, 1)) / 10)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={css.text}>
        مبلغ هر شب به تومان است. برای تغییر چند شب را انتخاب کنید. روز قرمز جزئیات رزرو را باز می‌کند.
      </Text>
      {!!days.length && (
        <View style={css.card}>
          <Button title={"پاک کردن انتخاب‌ها · " + fa(days.length) + " شب"} light onPress={() => pick([])} />
          <Text style={css.text}>{range.map(date).join("، ")}</Text>
          <Choices
            items={actionName}
            value={action}
            set={(i) => {
              choose(i);
              write("");
              preview("");
            }}
          />
          {(action === 0 || action === 2 || action === 4) && (
            <Field
              placeholder={
                action === 0 ? "علت مسدودی" : action === 2 ? "ظرفیت به نفر" : "قیمت هر شب به تومان"
              }
              keyboardType={action === 0 ? "default" : "number-pad"}
              value={text}
              onChangeText={(v) => write(digits(v))}
            />
          )}
          {action === 4 && (
            <>
              <Text style={css.text}>اقامتگاه‌های دیگر برای اعمال همین نرخ</Text>
              {data.stays
                .filter((s) => s.id !== stay.id && s.status === "published")
                .map((s) => (
                  <Button
                    key={s.id}
                    light={!other.includes(s.id)}
                    title={s.title}
                    onPress={() =>
                      include(other.includes(s.id) ? other.filter((id) => id !== s.id) : [...other, s.id])
                    }
                  />
                ))}
            </>
          )}
          {smart && (
            <>
              <Text style={css.text}>یک تا ۳۰ شب پیوسته انتخاب کنید. قیمت‌های اختصاصی حفظ می‌شوند.</Text>
              <Choices items={["متعادل", "اشغال بیشتر", "درآمد بیشتر"]} value={strategy} set={change} />
              <Text style={css.text}>حداقل و حداکثر نرخ به تومان</Text>
              <Field keyboardType="number-pad" value={min} onChangeText={(v) => floor(digits(v))} />
              <Field keyboardType="number-pad" value={max} onChangeText={(v) => cap(digits(v))} />
            </>
          )}
          {pricing && (
            <>
              <Button title="پیش‌نمایش قیمت‌ها" disabled={!valid} onPress={() => preview(key)} />
              {feedback}
              {value?.rows.map((r) => (
                <Text key={r.night + (r.stayId || "")} style={css.text}>
                  {data.stays.find((s) => s.id === r.stayId)?.title} {date(r.night)} · {money(r.before)} ←{" "}
                  {money(r.after)} {r.result !== "change" ? "(بدون تغییر)" : ""}
                </Text>
              ))}
            </>
          )}
          <Button
            title="تأیید و ذخیره تغییرات"
            disabled={!valid || (pricing && (!value || !changes.length))}
            onPress={save}
          />
        </View>
      )}
    </>
  );
}
