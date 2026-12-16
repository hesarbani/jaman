import React, { useState, useRef } from "react";
import { Text, View } from "react-native";
import { Button, Choices, css, Field, type Screen } from "../common/kit";
import { confirm, Details, Inbox, Records, useRemote, type Row, type Feed } from "../common/Records";
import { Chat, requestId } from "../common/Chat";
import { digits, fa, money, date } from "../../Shared/stays";
const feed = (title: string, path: string, fields: string, list = "", page = false, query = page): Feed => ({
  title,
  path,
  fields,
  list,
  page,
  query,
});
export const ownerFeeds = [
  feed(
    "پروفایل من",
    "host/profile",
    "name businessName phone email joinedUtc bio verification rating reviewCount hostingSince",
  ),
  feed("احراز هویت", "host/verification", "business phone verified ready"),
  feed(
    "ورود و خروج مسافر",
    "host/checkin",
    "title displayName arrival arrivalTime departure departureTime guests paid enteredUtc exitedUtc",
    "items",
    true,
  ),
  feed("نظرات مسافران", "reviews", "title body rating hostReply createdUtc", "rows", true),
  feed("پیگیری اختلافات", "disputes", "title subject state category createdUtc", "rows", true),
  feed("تیم و همکاران", "host/team", "name displayName role status enabled userId", "items"),
  feed("کمپین‌ها", "host/campaigns", "name state startsUtc endsUtc budgetIrr spentIrr", "rows"),
  feed("درخواست‌های تسویه", "host/payouts", "amountIrr lastFour state createdUtc", "items", true),
  feed(
    "گردش کیف پول",
    "host/wallet",
    "kind amountIrr postedUtc direction reference",
    "statement.items",
    true,
  ),
];
type Wallet = {
  exists: boolean;
  available: string;
  balance: string;
  reserved: string;
  limit: string;
  stamp: string;
  frozen: boolean;
  banks: { id: string; lastFour: string; bankName?: string }[];
  eligible: { bookingId: string; title: string; net: string; departure: string }[];
};
function WalletView({ screen }: { screen: Screen }) {
  const { value: w, feedback } = useRemote<Wallet>(screen, "host/wallet");
  const [bank, choose] = useState(""),
    [picked, pick] = useState<string[]>([]),
    key = useRef("");
  if (!w) return feedback;
  if (!w.exists) return <Text style={css.text}>هنوز کیف پولی برای شما ایجاد نشده است.</Text>;
  const rows = w.eligible.filter((x) => picked.includes(x.bookingId));
  const total = rows.reduce((n, x) => n + Number(x.net), 0);
  const destination = w.banks.find((x) => x.id === bank);
  return (
    <>
      <View style={css.card}>
        <Text style={css.title}>موجودی · {money(Number(w.balance))}</Text>
        <Text style={css.text}>
          قابل برداشت {money(Number(w.available))} · مسدود {money(Number(w.reserved))}
        </Text>
      </View>
      {w.frozen ? (
        <Text style={css.text}>برداشت غیرفعال است.</Text>
      ) : (
        <>
          <Text style={css.title}>حساب مقصد</Text>
          {!w.banks.length && <Text style={css.text}>حساب تأییدشده‌ای در دسترس نیست.</Text>}
          <Choices
            items={w.banks.map((b) => (b.bankName || "بانک") + " · " + b.lastFour)}
            value={w.banks.findIndex((b) => b.id === bank)}
            set={(i) => {
              key.current = "";
              choose(w.banks[i].id);
            }}
          />
          <Text style={css.title}>رزروهای قابل تسویه · {fa(w.eligible.length)}</Text>
          {w.eligible.map((x) => (
            <Button
              key={x.bookingId}
              light={!picked.includes(x.bookingId)}
              title={x.title + " · " + date(x.departure) + " · " + money(Number(x.net))}
              onPress={() => {
                key.current = "";
                pick(
                  picked.includes(x.bookingId)
                    ? picked.filter((id) => id !== x.bookingId)
                    : [...picked, x.bookingId],
                );
              }}
            />
          ))}
          <Button
            title={"درخواست تسویه · " + money(total)}
            disabled={!destination || total <= 0 || !Number.isSafeInteger(total) || total > Number(w.limit)}
            onPress={() =>
              confirm(
                "تأیید درخواست",
                money(total) + " به حساب منتهی به " + destination?.lastFour,
                async () => {
                  key.current ||= requestId();
                  if (
                    await screen.run(
                      "host/payouts",
                      {
                        requestId: key.current,
                        bankId: bank,
                        bookings: rows.map((x) => x.bookingId),
                        stamp: w.stamp,
                        amountIrr: String(total),
                        confirm: true,
                      },
                      "PUT",
                    )
                  ) {
                    key.current = "";
                    pick([]);
                  }
                },
              )
            }
          />
        </>
      )}
    </>
  );
}
type Bank = Row & {
  id: string;
  suffix: string;
  isDefault: boolean;
  verified: boolean;
  revision: number;
  archivedUtc?: string;
};
function Banks({ screen }: { screen: Screen }) {
  const { value: v, feedback } = useRemote<{ eligible: boolean; available: boolean; accounts: Bank[] }>(
    screen,
    "host/bank-accounts",
  );
  const [iban, edit] = useState(""),
    [suffix, set] = useState("");
  const current = v?.accounts.find((x) => x.isDefault);
  function change(action: string, b?: Bank) {
    const last = b?.suffix || suffix;
    confirm("تأیید تغییر حساب", "شماره شبا منتهی به " + last, async () => {
      if (
        await screen.run(
          "host/bank-accounts",
          {
            action,
            id: b?.id ?? null,
            revision: b?.revision ?? 0,
            currentDefault: current?.id ?? null,
            iban: b ? null : iban,
            suffix: last,
            confirm: true,
          },
          "PUT",
        )
      ) {
        edit("");
        set("");
      }
    });
  }
  return (
    <>
      {feedback}
      {v?.accounts
        .filter((x) => !x.archivedUtc)
        .map((x) => (
          <View key={x.id} style={css.card}>
            <Details row={x} fields="bankName suffix verified isDefault" />
            {!x.isDefault && x.verified && (
              <Button title="حساب پیش‌فرض" light onPress={() => change("default", x)} />
            )}
            {!x.isDefault && <Button red title="بایگانی" onPress={() => change("archive", x)} />}
          </View>
        ))}
      {v &&
        (v.eligible && v.available ? (
          <View style={css.card}>
            <Text style={css.title}>ثبت حساب به نام مالک</Text>
            <Field
              placeholder="۲۴ رقم شبا بدون IR"
              keyboardType="number-pad"
              value={iban}
              maxLength={24}
              onChangeText={(x) => edit(digits(x))}
            />
            <Field
              placeholder="تکرار چهار رقم آخر"
              keyboardType="number-pad"
              value={suffix}
              maxLength={4}
              onChangeText={(x) => set(digits(x))}
            />
            <Button
              title="بررسی و ثبت حساب"
              disabled={!/^\d{24}$/.test(iban) || suffix !== iban.slice(-4)}
              onPress={() => change("add")}
            />
          </View>
        ) : (
          <Text style={css.text}>ثبت حساب به احراز هویت و سرویس تطبیق فعال نیاز دارد.</Text>
        ))}
    </>
  );
}
function Visit({ screen, row: r }: { screen: Screen; row: Row }) {
  const [amount, count] = useState(String(r.guests)),
    [note, edit] = useState("");
  const enter = !r.enteredUtc;
  if (
    r.exitedUtc ||
    (enter &&
      (!r.paid ||
        !!r.blocked ||
        String(r.arrival) > screen.data.today ||
        String(r.departure) <= screen.data.today))
  )
    return null;
  const title = enter ? "ثبت ورود" : "ثبت خروج";
  return (
    <>
      {enter && (
        <Field
          value={amount}
          onChangeText={(v) => count(digits(v))}
          keyboardType="number-pad"
          placeholder="تعداد حاضر"
        />
      )}
      <Field value={note} onChangeText={edit} maxLength={500} placeholder="یادداشت تحویل" />
      <Button
        title={title}
        disabled={enter && (!Number.isInteger(+amount) || +amount < 1 || +amount > Number(r.guests))}
        onPress={() =>
          confirm(title, String(r.title) + " · " + String(r.displayName), () =>
            screen.run(
              "host/checkin",
              {
                bookingId: r.id,
                action: enter ? "enter" : "exit",
                headcount: enter ? +amount : null,
                note,
                confirm: true,
              },
              "PUT",
            ),
          )
        }
      />
    </>
  );
}
function Reply({ screen, row: r }: { screen: Screen; row: Row }) {
  const [text, edit] = useState("");
  if (r.status !== "published" || r.hostReply) return null;
  return (
    <>
      <Field value={text} multiline maxLength={2000} onChangeText={edit} placeholder="پاسخ به مسافر" />
      <Button
        title="ارسال برای بررسی"
        disabled={text.trim().length < 5}
        onPress={() =>
          screen.run(
            "reviews",
            { id: r.id, revision: r.revision, action: "reply", text, rating: null },
            "PUT",
          )
        }
      />
    </>
  );
}
export function Owner({ screen, index }: { screen: Screen; index: number }) {
  if (index === 17) return <WalletView screen={screen} />;
  if (index === 18) return <Banks screen={screen} />;
  if (index === 19) return <Chat screen={screen} />;
  if (index === 20) return <Inbox screen={screen} />;
  return (
    <Records
      feed={ownerFeeds[index - 8]}
      screen={screen}
      extra={(row) =>
        index === 10 ? (
          <Visit screen={screen} row={row} />
        ) : index === 11 ? (
          <Reply screen={screen} row={row} />
        ) : null
      }
    />
  );
}
