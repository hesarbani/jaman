import React, { useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  AppState,
  Alert,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import {
  CalendarDays,
  House,
  LayoutGrid,
  Ellipsis,
  Users,
  ChevronLeft,
  UserRound,
  Heart,
  Search,
  MessageSquare,
  Mountain,
  ChartColumn,
  LogOut,
  RefreshCw,
  Plus,
  MapPin,
  CalendarCheck,
  Wallet,
  Tag,
  Trees,
  Building2,
  Check,
  Star,
  type LucideIcon,
} from "lucide-react-native";
import Svg, { Defs, Stop, LinearGradient, Polygon, Polyline, Circle, Line } from "react-native-svg";
import {
  client,
  clearPending,
  SessionExpired,
  fa,
  roles,
  labels,
  date,
  money,
  shift,
  type Role,
  type Workspace,
  type Booking,
} from "../../Shared/stays";
export const I = {
  CalendarDays,
  House,
  LayoutGrid,
  Ellipsis,
  Users,
  ChevronLeft,
  UserRound,
  Heart,
  Search,
  MessageSquare,
  Mountain,
  ChartColumn,
  LogOut,
  RefreshCw,
  Plus,
  MapPin,
  CalendarCheck,
  Wallet,
  Tag,
  Trees,
  Building2,
  Check,
  Star,
};
export const green = "#006246";
export const css = StyleSheet.create({
  row: { flexDirection: "row-reverse", alignItems: "center", gap: 9, justifyContent: "space-between" },
  grid: { flexDirection: "row-reverse", flexWrap: "wrap", justifyContent: "space-between", gap: 10 },
  title: { textAlign: "right", fontWeight: "bold", fontSize: 18, color: "#152535" },
  text: { textAlign: "right", color: "#263d4c", fontSize: 14, lineHeight: 23 },
  card: {
    padding: 14,
    backgroundColor: "white",
    borderRadius: 15,
    gap: 10,
    borderWidth: 1,
    borderColor: "#e4ebf1",
    elevation: 1,
  },
  field: {
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 49,
    borderWidth: 1,
    borderColor: "#dce4ec",
    textAlign: "right",
    fontSize: 15,
    backgroundColor: "#f8fafc",
    color: "#172833",
  },
  action: {
    padding: 11,
    minHeight: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row-reverse",
    gap: 6,
  },
  stack: { gap: 12 },
  section: {
    flex: 1,
    paddingHorizontal: 13,
    backgroundColor: "#f9fbfd",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
});
export function Field(p: TextInputProps) {
  return <TextInput placeholderTextColor="#657386" {...p} style={[css.field, p.style]} />;
}
export function Button({
  title,
  onPress,
  light = false,
  red = false,
  disabled = false,
  icon: Icon,
}: {
  title: string;
  onPress: () => void;
  light?: boolean;
  red?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
}) {
  const color = red ? "#b82e36" : light ? green : "white";
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        css.action,
        {
          backgroundColor: red ? "#ffe9e8" : light ? "#e4f6f0" : green,
          opacity: disabled || pressed ? 0.52 : 1,
        },
      ]}
    >
      {Icon && <Icon color={color} size={19} />}
      <Text style={{ fontWeight: "bold", color, fontSize: 15 }}>{title}</Text>
    </Pressable>
  );
}
export function Choices({ items, value, set }: { items: string[]; value: number; set: (i: number) => void }) {
  return (
    <View style={css.grid}>
      {items.map((s, i) => (
        <Pressable
          key={s + i}
          onPress={() => set(i)}
          style={[
            css.action,
            { flexGrow: 1, paddingHorizontal: 10, backgroundColor: value === i ? green : "#eef2f6" },
          ]}
        >
          <Text style={{ fontWeight: "bold", color: value === i ? "white" : "#324656" }}>{s}</Text>
        </Pressable>
      ))}
    </View>
  );
}
export function TagText({ status }: { status: string }) {
  const red = ["cancelled", "rejected"].includes(status),
    yellow = ["requested", "pending"].includes(status);
  return (
    <Text
      style={{
        backgroundColor: red ? "#ffe2e2" : yellow ? "#fff1d2" : "#dcfae9",
        color: red ? "#b1161b" : yellow ? "#935100" : green,
        borderRadius: 7,
        paddingVertical: 4,
        paddingHorizontal: 9,
        fontWeight: "bold",
        fontSize: 12,
      }}
    >
      {labels[status] || status}
    </Text>
  );
}
// Use the scenery and sample property photos from the supplied boards.
export function Picture({ i = 0, height = 115 }: { i?: number; height?: number }) {
  const [width, w] = useState(0);
  const [x, y, a, b] =
    i === -3
      ? [38, 220, 865, 176]
      : i === -1
        ? [300, 0, 900, 88]
        : i === -2
          ? [0, 76, 900, 255]
          : [
              [842, 703, 203, 86],
              [493, 703, 194, 86],
              [132, 703, 193, 86],
              [1210, 703, 190, 86],
            ][i];
  const scale = Math.max(width / a, height / b);
  return (
    <View
      onLayout={(e) => w(e.nativeEvent.layout.width)}
      style={{ height, overflow: "hidden", borderRadius: i === -1 ? 0 : 13, backgroundColor: "#00594b" }}
    >
      {width > 0 && (
        <Image
          accessible={false}
          resizeMode="stretch"
          source={
            i === -3
              ? require("../../Documentation/App-Owner/1.png")
              : i === -1
                ? require("../../Documentation/Web-Manager/1.png")
                : require("../../Documentation/Web-User/1.png")
          }
          style={{
            position: "absolute",
            width: (i === -3 ? 941 : 1536) * scale,
            height: (i === -3 ? 1672 : 1024) * scale,
            left: (width - a * scale) / 2 - x * scale,
            top: (height - b * scale) / 2 - y * scale,
          }}
        />
      )}
    </View>
  );
}
export type Screen = {
  data: Workspace;
  run: (path: string, body: object, method?: string) => Promise<boolean>;
  logout: () => void;
  reload: () => void;
  demo: boolean;
  authenticate?: (resume?: () => void) => void;
  request: ReturnType<typeof client>;
  availability: (a: string, b: string, guests: number) => Promise<string[]>;
};
import { deployment, signIn } from "./identity";
import { browse, catalogClient } from "./catalog";
import { useOtp } from "./useOtp";
const initialUrl = __DEV__
  ? Platform.OS === "android"
    ? "http://10.0.2.2:4000"
    : "http://localhost:4000"
  : deployment.api;
// Non-secret, process-local labels. Production authorization uses only the signed token.
const label = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16);
    return (c === "x" ? n : (n & 3) | 8).toString(16);
  });
const applicationDevice = label();
export function Session({
  role,
  children,
  browseGuest = false,
}: {
  role: Role;
  children: (p: Screen) => ReactNode;
  browseGuest?: boolean;
}) {
  const url = initialUrl,
    [key, setKey] = useState(""),
    [data, update] = useState<Workspace>(),
    [busy, wait] = useState(false),
    [demo, local] = useState(false);
  const [publicData, setPublicData] = useState<Workspace>();
  const [attempt, reloadCatalog] = useState(0);
  const [failed, fail] = useState(false);
  const [resume, setResume] = useState<{ done?: () => void }>();
  const visitor = browseGuest && role === "guest" && !data;
  const epoch = React.useRef(0);
  const [expires, expire] = useState(0);
  const [instance, rotate] = useState(label);
  const tags = {
    "X-Jaman-App": Platform.OS === "ios" ? "iOS" : "Android",
    "X-Jaman-Device": applicationDevice,
    ...(__DEV__ ? { "X-Jaman-Demo": instance } : {}),
  };
  const submitting = React.useRef(false);
  const loginPending = React.useRef(false);
  const active = epoch.current;
  function logout() {
    if (active !== epoch.current) return;
    submitting.current = false;
    wait(false);
    if (data && key)
      void client(
        url,
        key,
        tags,
      )("auth/logout", {}).catch(() => Alert.alert("جامان", "خروج از سرور کامل نشد."));
    epoch.current++;
    setPublicData(undefined);
    setResume(undefined);
    reloadCatalog((n) => n + 1);
    rotate(label());
    clearPending();
    update(undefined);
    setKey("");
    expire(0);
  }
  useEffect(() => {
    if (!expires) return;
    let timer: ReturnType<typeof setTimeout>;
    function check() {
      clearTimeout(timer);
      if (Date.now() >= expires) logout();
      else timer = setTimeout(check, Math.min(expires - Date.now(), 2147483647));
    }
    check();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [expires]);
  const request: Screen["request"] = async <T,>(path: string, body?: object, method?: string) => {
    try {
      if (active !== epoch.current || (expires && Date.now() >= expires))
        throw new SessionExpired("نشست تغییر کرده است");
      const result = await client(url, key, tags)<T>(path, body, method);
      if (active !== epoch.current) throw Error("نشست تغییر کرده است");
      return result;
    } catch (error) {
      if (error instanceof SessionExpired && active === epoch.current) logout();
      throw error;
    }
  };
  async function checkServer() {
    if (
      !/^https:\/\//.test(url) &&
      !(__DEV__ && /^http:\/\/(10\.0\.2\.2|localhost|127\.0\.0\.1):\d+$/.test(url))
    )
      throw Error("نشانی سرویس ورود باید امن باشد.");
    const mode = await client(
      url,
      "",
      tags,
    )<{ demo: boolean; panelOtp?: boolean; publicOnly?: boolean }>("mode");
    if (typeof mode?.demo !== "boolean" || (mode.demo && !__DEV__))
      throw Error("سرور برای این نسخه معتبر نیست");
    if (mode.publicOnly) throw Error("ورود هنوز روی سرور فعال نشده است.");
    local(mode.demo);
    return mode;
  }
  useEffect(() => {
    if (!visitor) return;
    let live = true;
    fail(false);
    browse(client(url, "", tags))
      .then((next) => {
        if (live)
          setPublicData((prev) => ({
            ...next,
            favorites: prev?.favorites.filter((id) => next.stays.some((s) => s.id === id)) || [],
          }));
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [visitor, attempt, url]);
  function authenticate(done?: () => void) {
    setResume({ done });
  }
  async function accept(token: string, deadline: number) {
    if (await send(undefined, undefined, undefined, token)) {
      expire(deadline);
      setPublicData(undefined);
      setResume(undefined);
      resume?.done?.();
    }
  }
  async function login(register = false) {
    if (busy) return;
    wait(true);
    try {
      if (!__DEV__ && url !== deployment.api) throw Error("invalid destination");
      await checkServer();
      const response = await signIn(role);
      if (register && role === "host") {
        const account = await client(
          url,
          response.accessToken,
          tags,
        )<{ me: { role: string } }>("auth/host-register", {});
        if (account.me.role !== "host") throw Error("ثبت‌نام نامعتبر است");
      }
      await accept(
        response.accessToken,
        Date.parse(response.accessTokenExpirationDate) || Date.now() + 900000,
      );
    } catch {
      Alert.alert(
        "جامان",
        register
          ? "ثبت‌نام مالک انجام نشد. تأیید شمارهٔ همراه و ورود مجدد لازم است."
          : "ورود انجام نشد. تنظیمات اتصال را بررسی کنید.",
      );
    } finally {
      wait(false);
    }
  }
  async function send(path?: string, body?: object, method?: string, token = key) {
    if (busy || submitting.current || active !== epoch.current) return false;
    submitting.current = true;
    let committed = false;
    wait(true);
    try {
      if (
        !/^https:\/\//.test(url) &&
        !(__DEV__ && /^http:\/\/(10\.0\.2\.2|localhost|127\.0\.0\.1):\d+$/.test(url))
      )
        throw Error("آدرس HTTPS سرور را وارد کنید");
      const request = client(url.replace(/\/$/, ""), token, tags);
      if (!data && !token) await checkServer();
      if (expires && Date.now() >= expires) throw new SessionExpired("نشست پایان یافته است");
      if (path) {
        await request(path, body, method);
        committed = !!body && method !== "GET";
        if (active !== epoch.current) return false;
      }
      const response = await request<Workspace>("workspace");
      if (response.me.role !== role) throw Error("این حساب برای نقش دیگری است");
      if (active !== epoch.current) return false;
      setKey(token);
      update(response);
      return true;
    } catch (e) {
      if (active !== epoch.current) return false;
      if (e instanceof SessionExpired) logout();
      Alert.alert(
        "جامان",
        committed
          ? "عملیات ثبت شد، اما دریافت اطلاعات تازه ممکن نشد. صفحه را به‌روز کنید."
          : (e as Error).message,
      );
      return committed;
    } finally {
      if (active === epoch.current) {
        submitting.current = false;
        wait(false);
      }
    }
  }
  const source = data || (visitor ? publicData : undefined);
  const read = visitor ? catalogClient(client(url, "", tags)) : request;
  const form =
    data || (visitor && !resume) ? null : (
      <LoginForm
        role={role}
        call={client(url, "", tags)}
        check={async () => {
          const mode = await checkServer();
          if (role !== "guest" && !mode.panelOtp) throw Error("ورود پیامکی پنل روی سرور فعال نیست.");
        }}
        pending={loginPending}
        accept={accept}
        login={login}
        cancel={visitor ? () => setResume(undefined) : undefined}
      />
    );
  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: "#004b3f",
        paddingTop: Platform.OS === "android" ? StatusBar.currentHeight : 0,
      }}
    >
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView
        style={{ flex: 1, direction: "ltr" }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {source ? (
          <React.Fragment key={active}>
            {children({
              data: source,
              run: visitor
                ? async (path) => {
                    const favorite = /^favorites\/([\da-f-]+)\?saved=(true|false)$/i.exec(path);
                    if (!favorite) return false;
                    setPublicData((prev) => {
                      if (!prev) return prev;
                      const favorites = prev.favorites.filter((id) => id !== favorite[1]);
                      if (favorite[2] === "true") favorites.push(favorite[1]);
                      return { ...prev, favorites };
                    });
                    return true;
                  }
                : send,
              logout,
              authenticate: visitor ? authenticate : undefined,
              reload: visitor ? () => reloadCatalog((n) => n + 1) : () => void send(),
              demo,
              request: read,
              availability: (a, b, g) =>
                read<string[]>("unavailable?arrival=" + a + "&departure=" + b + "&guests=" + g),
            })}
          </React.Fragment>
        ) : visitor ? (
          <View style={[css.section, css.stack, { justifyContent: "center" }]}>
            {failed ? (
              <>
                <Text style={css.title}>دریافت فهرست اقامتگاه‌ها ممکن نشد.</Text>
                <Button title="تلاش دوباره" onPress={() => reloadCatalog((n) => n + 1)} />
                <Button light title="ورود به حساب" onPress={() => authenticate()} />
              </>
            ) : (
              <ActivityIndicator size="large" color={green} />
            )}
          </View>
        ) : (
          form
        )}
        {visitor && form && (
          <Modal
            visible
            animationType="slide"
            onRequestClose={() => {
              if (!busy && !loginPending.current) setResume(undefined);
            }}
          >
            <SafeAreaView style={{ flex: 1, backgroundColor: "#004b3f" }}>
              <KeyboardAvoidingView
                style={{ flex: 1 }}
                behavior={Platform.OS === "ios" ? "padding" : undefined}
              >
                {form}
              </KeyboardAvoidingView>
            </SafeAreaView>
          </Modal>
        )}
        {busy && (
          <View style={[StyleSheet.absoluteFill, { justifyContent: "center", backgroundColor: "#00231f35" }]}>
            <ActivityIndicator size="large" color={green} />
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function LoginForm({
  role,
  call,
  check,
  accept,
  cancel,
  login,
  pending,
}: {
  pending: React.MutableRefObject<boolean>;
  role: Role;
  call: ReturnType<typeof client>;
  check: () => Promise<void>;
  accept: (token: string, deadline: number) => Promise<void>;
  cancel?: () => void;
  login: (register?: boolean) => Promise<void>;
}) {
  const otp = useOtp(role, call, check, accept, pending);
  const external = !!deployment.client;
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, backgroundColor: "#004b3f" }}
    >
      <Picture i={-1} height={95} />
      <View style={{ alignItems: "center", gap: 10, paddingBottom: 24 }}>
        <Mountain color="white" size={54} />
        <Text style={{ fontWeight: "bold", fontSize: 24, color: "white" }}>جامان | {roles[role]}</Text>
      </View>
      <View style={[css.section, css.stack, { padding: 24 }]}>
        {(!external || role === "guest") && (
          <>
            <Text style={css.title}>
              {otp.signup
                ? "ثبت‌نام مالک"
                : otp.panel
                  ? "ورود به پنل " + roles[role]
                  : "ورود یا ثبت‌نام مسافر"}
            </Text>
            <Text style={css.text}>
              {otp.ticket
                ? "کد شش‌رقمی پیامک را وارد کنید."
                : otp.panel && !otp.signup
                  ? "شماره همراه ثبت‌شده برای این پنل را وارد کنید."
                  : "کد تأیید برای شماره همراه شما ارسال می‌شود."}
            </Text>
            {otp.signup && (
              <Text style={css.text}>
                از شماره‌ای که حساب ندارد استفاده کنید. پس از ثبت‌نام، مراحل احراز هویت مالک را تکمیل کنید.
              </Text>
            )}
            <Field
              editable={!otp.ticket && !otp.busy}
              value={otp.phone}
              placeholder="شماره همراه"
              keyboardType="phone-pad"
              autoComplete="tel"
              maxLength={11}
              onChangeText={otp.changePhone}
            />
            {otp.ticket && (
              <>
                <Field
                  value={otp.code}
                  placeholder="کد پیامکی"
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  editable={!otp.busy && otp.left > 0}
                  maxLength={6}
                  onChangeText={otp.changeCode}
                />
                {otp.panel && (
                  <>
                    <Field
                      value={otp.password}
                      placeholder={otp.signup ? "انتخاب رمز عبور" : "رمز عبور پنل"}
                      secureTextEntry
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={128}
                      textContentType={otp.signup ? "newPassword" : "password"}
                      editable={!otp.busy}
                      onChangeText={otp.setPassword}
                    />
                    <Text style={css.text}>رمز عبور باید بین ۱۲ و ۱۲۸ نویسه باشد.</Text>
                  </>
                )}
                <Text style={css.text}>
                  {otp.left ? "اعتبار کد " + fa(otp.left) + " ثانیه" : "کد منقضی شد. کد تازه بگیرید."}
                </Text>
              </>
            )}
            {!!otp.error && (
              <Text accessibilityRole="alert" style={[css.text, { color: "#a5192c" }]}>
                {otp.error}
              </Text>
            )}
            {otp.ticket && (
              <Button
                title={otp.signup ? "تأیید و ثبت‌نام" : "تأیید و ورود"}
                onPress={() => otp.submit()}
                disabled={otp.busy || !otp.canVerify}
              />
            )}
            <Button
              title={
                otp.retry
                  ? "درخواست دوباره تا " + fa(otp.retry) + " ثانیه دیگر"
                  : otp.ticket
                    ? "ارسال مجدد"
                    : "دریافت کد پیامکی"
              }
              light={!!otp.ticket}
              disabled={otp.busy || !otp.canSend}
              onPress={() => otp.submit(true)}
            />
            {otp.ticket && <Button title="ویرایش شماره" light disabled={otp.busy} onPress={otp.reset} />}
            {role === "host" && !otp.ticket && (
              <Button
                light
                disabled={otp.busy}
                onPress={otp.toggle}
                title={otp.signup ? "ورود به حساب مالک" : "ثبت‌نام مالک جدید"}
              />
            )}
            {otp.busy && <ActivityIndicator color={green} />}
          </>
        )}
        {external && <Button title="ورود به پنل" disabled={otp.busy} onPress={() => login()} />}
        {role === "host" && external && (
          <Button light title="ثبت‌نام مالک با شمارهٔ تأییدشده" onPress={() => login(true)} />
        )}
        {cancel && <Button light title="بازگشت به اقامتگاه‌ها" disabled={otp.busy} onPress={cancel} />}
      </View>
    </ScrollView>
  );
}

export function MenuSections({
  groups,
  go,
  titles,
}: {
  groups: [string, ...number[]][];
  go: (i: number) => void;
  titles: string[];
}) {
  const [open, setOpen] = useState<string>();
  return (
    <>
      {groups.map(([label, ...indices]) => {
        if (!indices.length) return null;
        const expanded = open === label;
        return (
          <View style={css.card} key={label}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              style={[css.row, { minHeight: 48 }]}
              onPress={() => setOpen(expanded ? undefined : label)}
            >
              <Text style={[css.text, { fontWeight: "700", color: green }]}>{label}</Text>
              <ChevronLeft
                size={20}
                color={green}
                style={{ transform: [{ rotate: expanded ? "-90deg" : "0deg" }] }}
              />
            </Pressable>
            {expanded && (
              <View style={{ borderRightWidth: 2, borderRightColor: "#9bd9c5", paddingRight: 12 }}>
                {indices.map((i) => (
                  <Pressable
                    key={i}
                    accessibilityRole="button"
                    style={[css.row, { minHeight: 48 }]}
                    onPress={() => go(i)}
                  >
                    <Text style={css.text}>{titles[i]}</Text>
                    <ChevronLeft size={16} color={green} />
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        );
      })}
    </>
  );
}

export type Tab = [string, LucideIcon];
export function Frame({
  title,
  tabs,
  index,
  go,
  back,
  reload,
  children,
  demo,
  cover = false,
  visible = () => true,
}: {
  cover?: boolean;
  visible?: (i: number) => boolean;
  title: string;
  tabs: Tab[];
  index: number;
  go: (n: number) => void;
  back?: () => void;
  reload: () => void;
  children: ReactNode;
  demo: boolean;
}) {
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (back) {
        back();
        return true;
      }
      if (index) {
        go(0);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [index, back, go]);
  return (
    <View style={{ flex: 1 }}>
      {!cover && (
        <View style={{ height: 74 }}>
          <Picture i={-1} height={74} />
          <View style={[StyleSheet.absoluteFill, css.row, { paddingHorizontal: 16 }]}>
            <Pressable hitSlop={14} onPress={back || reload}>
              {back ? <ChevronLeft color="white" /> : <RefreshCw size={19} color="white" />}
            </Pressable>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ color: "white", fontWeight: "bold", fontSize: 20, flex: 1, textAlign: "center" }}
            >
              {title}
            </Text>
            <Text style={{ fontSize: 11, color: "#c8fbea" }}>{demo ? "آزمایشی" : "جامان"}</Text>
          </View>
        </View>
      )}
      <View
        style={[
          css.section,
          cover && {
            borderRadius: 0,
            borderTopLeftRadius: 0,
            borderTopRightRadius: 0,
            paddingHorizontal: 9,
          },
        ]}
      >
        <ScrollView
          key={title}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={false} onRefresh={reload} />}
          contentContainerStyle={{ gap: cover ? 10 : 12, paddingVertical: cover ? 0 : 12 }}
        >
          {children}
        </ScrollView>
      </View>
      <View
        style={[
          css.row,
          {
            padding: 7,
            paddingBottom: Platform.OS === "android" ? 26 : 8,
            backgroundColor: "white",
            gap: 2,
          },
        ]}
      >
        {tabs.map(
          ([label, Icon], i) =>
            visible(i) && (
              <Pressable
                key={label}
                onPress={() => go(i)}
                style={{
                  flex: 1,
                  borderRadius: 12,
                  backgroundColor: i === index ? green : "white",
                  alignItems: "center",
                  paddingVertical: 8,
                  gap: 4,
                }}
              >
                <Icon size={22} color={i === index ? "white" : "#1c344b"} />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{ fontSize: 11, color: i === index ? "white" : "#172a3d", fontWeight: "bold" }}
                >
                  {label}
                </Text>
              </Pressable>
            ),
        )}
      </View>
    </View>
  );
}
export function Stats({ items }: { items: [string, string, LucideIcon, () => void][] }) {
  return (
    <View style={css.grid}>
      {items.map(([l, v, Icon, click], i) => (
        <Pressable
          key={l}
          onPress={click}
          style={[
            css.card,
            { width: "48%", backgroundColor: ["#edf4ff", "#e5fbef", "#fff7e2", "#f2efff"][i % 4] },
          ]}
        >
          <View style={css.row}>
            <Icon color={green} size={21} />
            <Text style={{ fontWeight: "bold", fontSize: 13, color: "#102335" }}>{l}</Text>
          </View>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={{ textAlign: "center", color: "#101924", fontSize: 19, fontWeight: "bold" }}
          >
            {v}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export function Trend({ data }: { data: Workspace }) {
  const series = Array.from(
    { length: 7 },
    (_, i) =>
      data.bookings.filter(
        (b) =>
          b.createdUtc.slice(0, 10) >= shift(data.today, i * 4 - 27) &&
          b.createdUtc.slice(0, 10) < shift(data.today, i * 4 - 23),
      ).length,
  );
  const points = series.map((n, i) => [i * 48 + 6, 133 - (n / Math.max(1, ...series)) * 115]);
  return (
    <View style={css.card}>
      <Text style={css.title}>روند رزروها</Text>
      <Svg height={155} width="100%" viewBox="0 0 300 150">
        <Defs>
          <LinearGradient id="fill" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0" stopColor="#81e69e" />
            <Stop offset="1" stopColor="#f7fffa" />
          </LinearGradient>
        </Defs>
        {[20, 60, 100, 140].map((y) => (
          <Line key={y} x1={0} x2={300} y1={y} y2={y} stroke="#edf2f4" />
        ))}
        <Polygon points={"6,140 " + points.join(" ") + " 294,140"} fill="url(#fill)" />
        <Polyline points={points.join(" ")} stroke="#009335" strokeWidth={3} fill="none" />
        {points.map(([x, y]) => (
          <Circle key={x} cx={x} cy={y} r={4} stroke="#009335" strokeWidth={2} fill="white" />
        ))}
      </Svg>
      <View style={css.row}>
        <Text>{date(data.today)}</Text>
        <Text>{date(shift(data.today, -27))}</Text>
      </View>
    </View>
  );
}
export function Reservations({
  screen,
  items,
  extra,
}: {
  screen: Screen;
  items: Booking[];
  extra?: (b: Booking) => ReactNode;
}) {
  const [selected, select] = useState(""),
    [reason, set] = useState("");
  async function act(b: Booking, status: string) {
    if (await screen.run("bookings/" + b.id, { status, reason })) {
      select("");
      set("");
    }
  }
  return (
    <>
      {!items.length && <Text style={css.text}>رزروی یافت نشد.</Text>}
      {items.map((b) => (
        <View key={b.id} style={css.card}>
          <Pressable
            style={css.stack}
            onPress={() => {
              select(b.id === selected ? "" : b.id);
              set("");
            }}
          >
            <View style={css.row}>
              <Text style={css.title}>#{b.id.slice(0, 8)}</Text>
              <TagText status={b.status} />
            </View>
            <Text style={css.text}>
              {b.title} · {fa(b.guests)} نفر
            </Text>
            <Text style={css.text}>
              {date(b.arrival)} تا {date(b.departure)}
            </Text>
            <View style={css.row}>
              <Text style={{ color: green, fontWeight: "bold" }}>{money(b.totalIrr)}</Text>
              <ChevronLeft color={green} />
            </View>
          </Pressable>
          {selected === b.id && (
            <>
              <Text style={css.text}>
                {screen.data.people.find((p) => p.id === b.guest)?.name} {b.reason}
              </Text>
              {extra?.(b)}
              {(screen.data.me.role !== "admin" || screen.data.me.permissions?.includes("bookings.manage")) &&
                b.status !== "cancelled" &&
                b.arrival >= screen.data.today && (
                  <>
                    {screen.data.me.role === "host" && b.status === "requested" && (
                      <Button title="تأیید رزرو" onPress={() => act(b, "confirmed")} />
                    )}
                    <Field placeholder="دلیل لغو" value={reason} onChangeText={set} />
                    <Button
                      title="لغو رزرو"
                      red
                      disabled={!reason.trim()}
                      onPress={() =>
                        Alert.alert("لغو رزرو", "آیا مطمئن هستید؟", [
                          { text: "بازگشت" },
                          { text: "لغو رزرو", onPress: () => act(b, "cancelled") },
                        ])
                      }
                    />
                  </>
                )}
            </>
          )}
        </View>
      ))}
    </>
  );
}
