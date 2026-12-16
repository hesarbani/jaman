import React, { useState } from "react";
import { Text, View } from "react-native";
import { digits, type HouseRules, type Stay } from "../../Shared/stays";
import { Button, Choices, css, Field, type Screen } from "../common/kit";
import { confirm, useRemote } from "../common/Records";

type Selection = {
  version: string;
  planId?: string;
  revision: number;
  draft: boolean;
  eligible: boolean;
  amenityIds: string[];
  rules?: HouseRules;
};
export function Rules({ screen, stay }: { screen: Screen; stay: Stay }) {
  const { value, feedback } = useRemote<Selection>(screen, "host/house-rules?stayId=" + stay.id);
  if (!value) return feedback;
  return <Edit key={value.version + value.revision} screen={screen} stay={stay} initial={value} />;
}
function Edit({ screen, stay, initial: s }: { screen: Screen; stay: Stay; initial: Selection }) {
  const [ids, pick] = useState(s.amenityIds);
  const [r, set] = useState<HouseRules>(
    s.rules ?? {
      arrival: "14:00",
      departure: "12:00",
      pets: false,
      parties: false,
      smoking: false,
      rules: "",
    },
  );
  const valid = (x: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
  return (
    <>
      <Text style={css.title}>{stay.title}</Text>
      <View style={css.grid}>
        {screen.data.amenities?.map((a) => (
          <Button
            key={a.id}
            light={!ids.includes(a.id)}
            title={a.name}
            onPress={() => pick(ids.includes(a.id) ? ids.filter((id) => id !== a.id) : [...ids, a.id])}
          />
        ))}
      </View>
      <View style={css.card}>
        {(
          [
            ["arrival", "ورود"],
            ["departure", "خروج"],
            ["quietStart", "آغاز سکوت"],
            ["quietEnd", "پایان سکوت"],
          ] as const
        ).map(([k, label]) => (
          <View key={k}>
            <Text style={css.text}>ساعت {label}</Text>
            <Field
              value={r[k] ?? ""}
              maxLength={5}
              placeholder="۱۴:۰۰"
              onChangeText={(x) => set({ ...r, [k]: digits(x) || null })}
            />
          </View>
        ))}
        {(
          [
            ["pets", "حیوان خانگی"],
            ["parties", "مهمانی"],
            ["smoking", "سیگار"],
            ["visitors", "ملاقات‌کننده"],
            ["shoesOff", "درآوردن کفش"],
          ] as const
        ).map(([k, label]) => (
          <View key={k}>
            <Text style={css.text}>{label}</Text>
            <Choices
              items={k === "shoesOff" ? ["اختیاری", "الزامی"] : ["ممنوع", "مجاز"]}
              value={r[k] == null ? -1 : Number(r[k])}
              set={(i) => set({ ...r, [k]: !!i })}
            />
          </View>
        ))}
        <Field
          multiline
          maxLength={1000}
          value={r.rules ?? ""}
          placeholder="سایر مقررات"
          onChangeText={(rules) => set({ ...r, rules })}
        />
        <Button
          title="ذخیره امکانات و قوانین"
          disabled={(!s.eligible && !s.draft) || !valid(r.arrival) || !valid(r.departure)}
          onPress={() =>
            confirm(
              stay.title,
              s.draft ? "در پیش‌نویس ذخیره شود؟" : "تغییرات برای بررسی دوباره ارسال شود؟",
              () =>
                screen.run(
                  "host/house-rules",
                  {
                    stayId: stay.id,
                    version: s.version,
                    revision: s.revision,
                    planId: s.planId,
                    amenityIds: ids,
                    rules: r,
                    confirm: true,
                  },
                  "PUT",
                ),
            )
          }
        />
      </View>
    </>
  );
}
type Profile = {
  revision: number;
  name: string;
  phone: string;
  businessName?: string;
  languages: string[];
  city?: { id: string };
  hostingSince?: number;
  bio?: string;
  email?: string;
};
export function Profile({ screen }: { screen: Screen }) {
  const { value, feedback } = useRemote<Profile>(screen, "host/profile");
  return value ? <ProfileForm key={value.revision} screen={screen} p={value} /> : feedback;
}
function ProfileForm({ screen, p }: { screen: Screen; p: Profile }) {
  const [name, edit] = useState(p.businessName || ""),
    [bio, write] = useState(p.bio || ""),
    [email, set] = useState(p.email || ""),
    [year, change] = useState(String(p.hostingSince || ""));
  return (
    <View style={css.card}>
      <Text style={css.title}>{p.name}</Text>
      <Text style={css.text}>{p.phone}</Text>
      <Field placeholder="نام کسب‌وکار" value={name} onChangeText={edit} maxLength={120} />
      <Field
        placeholder="ایمیل تماس"
        value={email}
        onChangeText={set}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <Field
        placeholder="سال شروع میزبانی"
        keyboardType="number-pad"
        value={year}
        onChangeText={(x) => change(digits(x))}
      />
      <Field placeholder="درباره من" value={bio} multiline onChangeText={write} maxLength={1500} />
      <Button
        title="ذخیره پروفایل"
        onPress={() =>
          confirm("پروفایل مالک", "تغییرات ثبت شود؟", () =>
            screen.run(
              "host/profile",
              {
                revision: p.revision,
                businessName: name,
                email,
                bio,
                cityId: p.city?.id,
                languages: p.languages || [],
                hostingSince: year ? Number(year) : null,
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
