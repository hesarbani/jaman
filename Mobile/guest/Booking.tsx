import React, { useEffect, useRef, useState } from "react";
import { Alert, AppState, Linking, Share, Text, View } from "react-native";
import { Button, Choices, css, Field, type Screen } from "../common/kit";
import { confirm, format, Records, useRemote } from "../common/Records";
import { requestId } from "../common/Chat";
import { date, digits, fa, money, nights, type Booking, type Stay } from "../../Shared/stays";
type Options = {
  screen: Screen;
  stay: Stay;
  arrival: string;
  departure: string;
  guests: number;
  disabled: boolean;
  next: () => void;
  done: () => void;
  checkout: boolean;
};
type Bill = {
  totalIrr: number;
  grossIrr: number;
  discountIrr: number;
  guestFeeIrr: number;
  taxIrr: number;
  charges: { night: string; rateIrr: number }[];
};
export function Quote({ screen, stay, arrival, departure, guests, disabled, next, done, checkout }: Options) {
  const [code, type] = useState(""),
    [discountCode, apply] = useState(""),
    [saved, watch] = useState(false);
  const duration = nights(arrival, departure);
  const valid = duration >= 1 && duration <= 90 && arrival >= screen.data.today && guests <= stay.capacity;
  const input = {
    stayId: stay.id,
    version: stay.version,
    arrival,
    departure,
    guests,
    discountCode: discountCode || null,
  };
  const visitor = !!screen.authenticate;
  const estimate =
    "estimate?stayId=" +
    encodeURIComponent(stay.id) +
    "&arrival=" +
    arrival +
    "&departure=" +
    departure +
    "&guests=" +
    guests;
  const {
    value: b,
    feedback,
    retry,
  } = useRemote<Bill>(
    screen,
    valid ? (visitor ? estimate : "bookings/quote") : "",
    visitor ? undefined : input,
  );
  const trip = { ...input, expectedIrr: b?.totalIrr, expectedGrossIrr: b?.grossIrr };
  const changed = code.trim() !== discountCode;
  return (
    <View style={css.card}>
      <Text style={css.title}>خلاصه هزینه</Text>
      {!valid ? (
        <Text style={css.text}>تاریخ ورود و خروج را برای یک تا ۹۰ شب و تعداد مهمان مجاز انتخاب کنید.</Text>
      ) : (
        <>
          {visitor ? (
            <Text style={css.text}>پس از ورود می‌توانید کد تخفیف را اعمال کنید و مبلغ نهایی را ببینید.</Text>
          ) : (
            <>
              <Field
                placeholder="کد تخفیف"
                autoCapitalize="characters"
                value={code}
                onChangeText={(v) => type(digits(v).toUpperCase())}
                maxLength={60}
              />
              <View style={css.row}>
                <Button
                  title="اعمال کد"
                  disabled={!code.trim()}
                  light
                  onPress={() => {
                    apply(code.trim());
                    watch(false);
                    retry();
                  }}
                />
                <Button
                  title="حذف کد"
                  light
                  onPress={() => {
                    type("");
                    apply("");
                    watch(false);
                  }}
                />
              </View>
            </>
          )}
          {feedback}
          {b && (
            <>
              <Text style={css.text}>
                {fa(duration)} شب · {money(b.grossIrr)}
              </Text>
              {checkout &&
                b.charges.map((c) => (
                  <Text key={c.night} style={css.text}>
                    {date(c.night)} · {money(c.rateIrr)}
                  </Text>
                ))}
              {!visitor && (
                <Text style={css.text}>
                  تخفیف {money(b.discountIrr)} · کارمزد {money(b.guestFeeIrr)} · مالیات {money(b.taxIrr)}
                </Text>
              )}
              <Text style={css.title}>
                {visitor ? "برآورد هزینه" : "مبلغ نهایی"} {money(b.totalIrr)}
              </Text>
              {!visitor && !checkout && (
                <Button
                  title={saved ? "هشدار فعال شد" : "هشدار کاهش قیمت"}
                  light
                  disabled={changed || saved}
                  onPress={async () => {
                    if (await screen.run("guest/price-alerts", { action: "create", trip }, "PUT"))
                      watch(true);
                  }}
                />
              )}
            </>
          )}
          {changed && <Text style={css.text}>کد تخفیف را اعمال یا حذف کنید.</Text>}
        </>
      )}
      <Button
        title={visitor ? "ورود و ادامه رزرو" : checkout ? "ثبت درخواست رزرو" : "ادامه رزرو"}
        disabled={!valid || !b || disabled || changed}
        onPress={async () => {
          if (!checkout) return next();
          if (await screen.run("bookings", trip)) done();
          else retry();
        }}
      />
    </View>
  );
}
export function PropertyInfo({ screen, stay, arrival }: { screen: Screen; stay: Stay; arrival: string }) {
  const r = stay.houseRules,
    d = stay.details;
  const conditions = useRemote<{
    policy?: { name: string; terms: string; bands: { hoursBefore: number; refundBps: number }[] };
  }>(screen, "guest/conditions?stayId=" + stay.id + (arrival ? "&arrival=" + arrival : ""));
  const policy = conditions.value?.policy;
  const amenities = screen.data.amenities?.filter((a) => stay.amenityIds?.includes(a.id)) || [];
  const [show, expand] = useState(false);
  const point = d?.mapPoint;
  return (
    <>
      <View style={css.card}>
        <Text style={css.title}>
          {stay.kind} · {stay.province} {stay.city} {stay.district}
        </Text>
        <Text style={css.text}>
          {!screen.authenticate &&
            "میزبان " + (screen.data.people.find((p) => p.id === stay.owner)?.name || "اقامتگاه") + " · "}
          {stay.reviewCount ? fa(stay.rating || 0) + " از ۵ · " + fa(stay.reviewCount) + " نظر" : "بدون نظر"}
        </Text>
        {!!d?.baseCapacity && (
          <Text style={css.text}>
            {fa(d.bedrooms)} اتاق · {fa(d.beds)} تخت · {fa(d.baths)} سرویس بهداشتی
          </Text>
        )}
        <Text style={css.text}>{stay.description}</Text>
        {!!amenities.length && (
          <Text style={css.text}>امکانات · {amenities.map((a) => a.name).join("، ")}</Text>
        )}
        <Button
          title={point ? "محدوده تقریبی روی نقشه" : "نمایش شهر روی نقشه"}
          light
          onPress={() =>
            Linking.openURL(
              "https://www.google.com/maps/search/?api=1&query=" +
                encodeURIComponent(point ? point.lat + "," + point.lng : stay.city),
            ).catch(() => Alert.alert("نقشه در دسترس نیست"))
          }
        />
        <Button
          title="اشتراک‌گذاری مشخصات"
          light
          onPress={() =>
            Share.share({ message: [stay.title, stay.city, money(stay.rateIrr), "جامان"].join(" · ") }).catch(
              () => Alert.alert("اشتراک‌گذاری انجام نشد"),
            )
          }
        />
      </View>
      <View style={css.card}>
        <Text style={css.title}>قوانین اقامت و لغو</Text>
        {r && (
          <>
            <Text style={css.text}>
              ورود {r.arrival} · خروج {r.departure}
            </Text>
            <Text style={css.text}>
              سیگار {r.smoking ? "مجاز" : "ممنوع"} · حیوان خانگی {r.pets ? "مجاز" : "ممنوع"} · مهمانی{" "}
              {r.parties ? "مجاز" : "ممنوع"}
            </Text>
            {!!r.rules && <Text style={css.text}>{r.rules}</Text>}
          </>
        )}
        {conditions.feedback}
        {policy ? (
          <>
            <Text style={css.text}>
              {policy.name} · {policy.terms}
            </Text>
            {policy.bands.map((b) => (
              <Text key={b.hoursBefore} style={css.text}>
                {fa(b.hoursBefore)} ساعت پیش از ورود · بازپرداخت {fa(b.refundBps / 100)}٪
              </Text>
            ))}
          </>
        ) : (
          conditions.value && <Text style={css.text}>شرایط لغو را پیش از رزرو از پشتیبانی بپرسید.</Text>
        )}
      </View>
      {!screen.authenticate && (
        <Button light title={show ? "بستن نظرات" : "نظرات مسافران"} onPress={() => expand(!show)} />
      )}
      {show && (
        <Records
          screen={screen}
          feed={{
            title: "نظرات",
            path: "reviews?stayId=" + stay.id,
            list: "rows",
            fields: "rating body hostReply createdUtc",
            page: true,
          }}
        />
      )}
    </>
  );
}
type Payment = {
  bookingId: string;
  amountIrr: number;
  state: string;
  provider: string;
  simulated: boolean;
  sandbox: boolean;
  redirectUrl?: string;
  attempts: { id: string; status: string; amountIrr: number; reference?: string; returnedIrr: number }[];
};
export function Receipt({ screen, booking: b }: { screen: Screen; booking: Booking }) {
  const path = "bookings/" + b.id + "/payments";
  const { value: v, feedback, retry } = useRemote<Payment>(screen, path);
  const [busy, wait] = useState(false);
  const key = useRef("");
  const inGateway = useRef(false);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active" && inGateway.current) {
        inGateway.current = false;
        retry();
      }
    });
    return () => listener.remove();
  }, [retry]);
  function open(bill: Payment) {
    if (!__DEV__ && (bill.simulated || bill.sandbox)) return Alert.alert("درگاه آزمایشی مجاز نیست");
    const url = bill.redirectUrl;
    const prefix = "https://" + (bill.sandbox ? "sandbox" : "www") + ".zarinpal.com/pg/StartPay/";
    if (!url?.startsWith(prefix) || !/^[a-zA-Z0-9]{36}$/.test(url.slice(prefix.length)))
      return Alert.alert("نشانی درگاه معتبر نیست");
    inGateway.current = true;
    return Linking.openURL(url).catch(() => {
      inGateway.current = false;
      Alert.alert("مرورگر در دسترس نیست");
    });
  }
  async function pay(start: boolean, simulation?: string) {
    if (busy || !v) return;
    wait(true);
    try {
      key.current ||= requestId();
      const result = await screen.request<Payment>(
        path + (start ? "" : "/verify"),
        start
          ? { requestId: key.current, expectedIrr: b.totalIrr }
          : { paymentId: v.attempts[0]?.id, simulation },
      );
      if (result.amountIrr !== b.totalIrr || result.bookingId !== b.id)
        throw Error("اطلاعات رزرو تغییر کرده است");
      key.current = "";
      if (start && !result.simulated && result.state === "pending") await open(result);
    } catch (e) {
      Alert.alert("پرداخت", (e as Error).message);
    } finally {
      wait(false);
      retry();
    }
  }
  const [rating, rate] = useState(4),
    [body, write] = useState("");
  const reviews = useRemote<{ reviewed: string[] }>(
    screen,
    b.status === "confirmed" && b.departure <= screen.data.today ? "reviews?bookingId=" + b.id : "",
  );
  if (!v) return feedback;
  if (v.amountIrr !== b.totalIrr || v.bookingId !== b.id)
    return <Text style={css.text}>اطلاعات رزرو را تازه کنید.</Text>;
  if (!__DEV__ && (v.simulated || v.sandbox)) return <Text style={css.text}>درگاه آزمایشی مجاز نیست.</Text>;
  const test = __DEV__ && v.simulated && screen.demo;
  return (
    <>
      <Text style={css.title}>
        {format("state", v.state)} · {v.provider}
      </Text>
      {v.attempts.map((a) => (
        <Text key={a.id} selectable style={css.text}>
          {format("status", a.status)} · {money(a.amountIrr)} {a.reference}{" "}
          {a.returnedIrr > 0 && "بازگشت " + money(a.returnedIrr)}
        </Text>
      ))}
      {["ready", "stalled"].includes(v.state) && (
        <Button
          disabled={busy}
          title={__DEV__ && test ? "شروع پرداخت آزمایشی" : "پرداخت آنلاین"}
          onPress={() => confirm(b.title, money(v.amountIrr), () => pay(true))}
        />
      )}
      {v.state === "pending" &&
        (__DEV__ && test ? (
          <>
            <Button title="موفق آزمایشی" disabled={busy} onPress={() => pay(false, "success")} />
            <Button title="انصراف آزمایشی" light disabled={busy} onPress={() => pay(false, "cancel")} />
          </>
        ) : (
          <>
            {!!v.redirectUrl && <Button title="باز کردن درگاه" onPress={() => open(v)} />}
            <Button title="استعلام پس از پرداخت" disabled={busy} onPress={() => pay(false)} />
          </>
        ))}
      <Button title="به‌روزرسانی رسید" light onPress={retry} />
      {reviews.value && !reviews.value.reviewed.includes(b.id) && (
        <>
          <Text style={css.title}>نظر درباره اقامت</Text>
          <Choices items={["۱", "۲", "۳", "۴", "۵"]} value={rating} set={rate} />
          <Field placeholder="متن نظر شما" multiline value={body} onChangeText={write} maxLength={2000} />
          <Button
            title="ثبت نظر و امتیاز"
            disabled={body.trim().length < 5}
            onPress={() =>
              screen.run(
                "reviews",
                { id: b.id, action: "submit", revision: 0, text: body, rating: rating + 1 },
                "PUT",
              )
            }
          />
        </>
      )}
    </>
  );
}
