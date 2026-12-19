// Run against the local demo. React renders the screens with native primitives stubbed out.
const assert = require("node:assert/strict"),
  path = require("node:path"),
  Module = require("node:module"),
  fs = require("node:fs"),
  ts = require("typescript");
const root = path.resolve(__dirname, "../..");
const harness = Module.createRequire(path.join(root, "tests/mobile/harness/package.json"));
const React = harness("react"),
  { create, act } = harness("react-test-renderer");
global.IS_REACT_ACT_ENVIRONMENT = true;
global.__DEV__ = true;
const fail = [],
  requests = new Set();
const mock = {
  Platform: { OS: "android" },
  AppState: { addEventListener: () => ({ remove() {} }) },
  StatusBar: "StatusBar",
  BackHandler: { addEventListener: () => ({ remove() {} }) },
  StyleSheet: { create: (x) => x },
  Alert: { alert: (title, error) => fail.push([title, error]) },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
};
const components = new Proxy(mock, { get: (x, k) => (k === "__esModule" ? true : x[k] || k) });
const deployment = { api: "https://api.jaman.ir:1725", client: "fixture" };
const old = Module._load;
Module._load = function (id, ...args) {
  if (id === "react") return React;
  if (id === "react-native" || id === "react-native-svg" || id === "lucide-react-native") return components;
  if (id === "./identity" && args[0]?.filename.endsWith("kit.tsx"))
    return {
      deployment,
      signIn: async (role) => ({
        accessToken: role,
        accessTokenExpirationDate: new Date(Date.now() + 300000).toISOString(),
      }),
    };
  if (id === "react-native-app-auth") return {};
  return old.call(this, id, ...args);
};
for (const ext of [".tsx", ".ts"])
  require.extensions[ext] = (m, file) => {
    const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      fileName: file,
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText;
    m._compile(js, file);
  };
let testPort = "4000";
const request = global.fetch;
global.fetch = (url, options) => {
  const target = new URL(url);
  assert(["localhost", "10.0.2.2"].includes(target.hostname) && target.port === "4000");
  target.hostname = "127.0.0.1";
  target.port = testPort;
  assert(
    options.method === "GET" ||
      target.pathname.endsWith("/quote") ||
      target.pathname.endsWith("/pricing/suggest") ||
      target.pathname.endsWith("/pricing/preview"),
  );
  const task = request(target, options).then((r) => {
    if (!r.ok) fail.push([target.pathname, r.status]);
    return r;
  });
  requests.add(task);
  task.finally(() => requests.delete(task));
  return task;
};
async function flush() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await Promise.all([...requests]);
      await new Promise((resolve) => setTimeout(resolve, 12));
    });
    if (!requests.size) break;
  }
}
const { Frame, Button } = require("../../Mobile/common/kit");
const { photoUri } = require("../../Mobile/common/photo");
async function run(role, os) {
  mock.Platform.OS = os;
  console.log("start", role, os);
  const App = require("../../Mobile/" + role + "/App.tsx").default;
  let app;
  await act(async () => {
    app = create(React.createElement(App));
  });
  const click = async (node) => {
    await act(async () => {
      await node.props.onPress();
    });
    await flush();
  };
  const signIn = () => click(app.root.findAllByType(Button).find((b) => b.props.title === "ورود به پنل"));
  if (role === "guest") {
    await flush();
    const anon = app.root.findByType(Frame).props;
    assert.equal(anon.title, "جامان");
    assert.equal(anon.data.me.id, "");
    assert(!app.root.findAllByType("TextInput").some((n) => n.props.placeholder === "شماره همراه"));
    const action = (title) => app.root.findAllByType(Button).find((b) => b.props.title === title);
    await click(action("رزرو مستقیم"));
    for (const date of ["ورود", "خروج"]) {
      await click(
        app.root
          .findAllByType("Pressable")
          .find((n) => n.findAllByType("Text").some((t) => t.children.join("") === "تاریخ " + date)),
      );
      await click(
        app.root.findAllByType("Pressable").find((n) => n.props.style?.width === "22%" && !n.props.disabled),
      );
    }
    const before = app.root.findByType(Frame).props;
    assert.equal(before.title, "جزئیات اقامتگاه");
    assert(!action("ورود و ادامه رزرو").props.disabled);
    await click(action("ورود و ادامه رزرو"));
    assert(action("دریافت کد پیامکی"));
    await click(action("بازگشت به اقامتگاه‌ها"));
    assert(!action("ورود و ادامه رزرو").props.disabled);
    await click(action("ورود و ادامه رزرو"));
    const api = global.fetch;
    const calls = [];
    global.fetch = async (url, options) => {
      const path = new URL(url).pathname;
      if (!path.startsWith("/api/v1/auth/otp/")) return api(url, options);
      calls.push(path);
      assert.equal(options.method, "POST");
      assert(!options.headers.Authorization);
      if (path === "/api/v1/auth/otp/request") {
        assert.deepEqual(JSON.parse(options.body), { phone: "09120000000" });
        return Response.json({ challenge: "guest-challenge", retryAfter: 60, expiresIn: 120 });
      }
      assert.equal(path, "/api/v1/auth/otp/verify");
      assert.deepEqual(JSON.parse(options.body), {
        phone: "09120000000",
        code: "012345",
        challenge: "guest-challenge",
      });
      return Response.json({ token: "guest", expiresUtc: new Date(Date.now() + 300000).toISOString() });
    };
    try {
      for (const [field, value, button] of [
        ["شماره همراه", "۰۹۱۲۰۰۰۰۰۰۰", "دریافت کد پیامکی"],
        ["کد پیامکی", "۰۱۲۳۴۵", "تأیید و ورود"],
      ]) {
        const input = app.root.findAllByType("TextInput").find((n) => n.props.placeholder === field);
        await act(async () => input.props.onChangeText(value));
        assert(!action(button).props.disabled);
        await click(action(button));
      }
    } finally {
      global.fetch = api;
    }
    assert.deepEqual(calls, ["/api/v1/auth/otp/request", "/api/v1/auth/otp/verify"]);
    assert.equal(app.root.findByType(Frame).props.title, "تأیید و ثبت درخواست");
    assert(!action("ثبت درخواست رزرو").props.disabled);
  } else await signIn();
  assert.deepEqual(fail, []);
  const frame = () => app.root.findByType(Frame).props;
  assert.equal(frame().data.me.role, role);
  async function go(i) {
    await act(async () => frame().go(i));
    await flush();
    assert(frame().title);
    assert.deepEqual(fail, [], role + " " + i + " " + JSON.stringify(fail));
  }
  for (let i = 0; i <= (role === "admin" ? 33 : role === "host" ? 21 : 20); i++) {
    if (role === "guest" && [5, 6, 7].includes(i)) continue;
    await go(i);
    if (i === 33 && role === "admin") {
      assert.equal(frame().title, "الگوهای پیامک");
      const login = app.root
        .findAllByType("TextInput")
        .find((n) => n.props.accessibilityLabel === "VerificationSms");
      assert.equal(login.props.value, "VerificationSms");
      assert.equal(login.props.editable, false);
    }
    if (i === 1 && role === "admin") {
      const person = app.root.findAllByType("Pressable").find((n) => n.findAllByType("UserRound").length);
      assert(person);
      await click(person);
      assert.equal(frame().title, "پرونده کاربر");
    }
    if (i === 3 && role === "host") {
      const day = app.root
        .findAllByType("Pressable")
        .find((n) => n.props.accessibilityRole === "checkbox" && n.props.style.backgroundColor === "#e4f9ef");
      if (day) {
        await click(day);
        await click(
          app.root
            .findAllByType("Pressable")
            .find((n) => n.findAllByType("Text").some((t) => t.children.join("") === "پیشنهاد هوشمند")),
        );
        const preview = app.root.findAllByType(Button).find((b) => b.props.title === "پیش‌نمایش قیمت‌ها");
        assert(!preview.props.disabled);
        await click(preview);
      }
    }
    if (i === 1 && role === "guest") {
      const buttons = (title) => app.root.findAllByType(Button).filter((b) => b.props.title === title);
      await click(buttons("افزودن به مقایسه")[0]);
      assert.equal(buttons("حذف از مقایسه").length, 1);
      await click(buttons("پاک کردن مقایسه")[0]);
      assert.equal(buttons("حذف از مقایسه").length, 0);
      const button = buttons("رزرو مستقیم")[0];
      await click(button);
      assert.equal(frame().title, "جزئیات اقامتگاه");
      const dateField = (label) =>
        app.root
          .findAllByType("Pressable")
          .find((n) => n.findAllByType("Text").some((t) => t.children.join("") === "تاریخ " + label));
      const firstDay = () =>
        app.root.findAllByType("Pressable").find((n) => n.props.style?.width === "22%" && !n.props.disabled);
      await click(dateField("ورود"));
      await click(firstDay());
      await click(dateField("خروج"));
      await click(firstDay());
      const next = app.root.findAllByType(Button).find((b) => b.props.title === "ادامه رزرو");
      assert.deepEqual(fail, []);
      assert(!next.props.disabled);
      await click(next);
      assert.equal(frame().title, "تأیید و ثبت درخواست");
      assert(
        app.root.findAllByType(Button).some((b) => b.props.title === "ثبت درخواست رزرو" && !b.props.disabled),
      );
    }
  }
  await act(async () => app.unmount());
  console.log("PASS", role, os);
}
async function panelOtp(role, os, signup) {
  mock.Platform.OS = os;
  const original = global.fetch;
  const { Session, Button } = require("../../Mobile/common/kit");
  const prefix = "auth/otp/" + role + "/" + (signup ? "signup/" : "");
  const log = [];
  const now = Date.now;
  let app,
    session,
    sends = 0;
  try {
    global.fetch = async (url, options) => {
      const endpoint = new URL(url);
      assert.equal(endpoint.origin, deployment.api);
      assert(!("X-Jaman-Demo" in options.headers));
      const path = endpoint.pathname.slice(8);
      log.push(path);
      assert.equal(options.headers["X-Jaman-App"], os === "ios" ? "iOS" : "Android");
      if (path === "mode") return Response.json({ demo: false, panelOtp: true });
      if (path === prefix + "request") {
        assert.deepEqual(JSON.parse(options.body), { phone: "09120000000" });
        if (++sends === 1) return Response.json({ retryAfter: 65 }, { status: 429 });
        return Response.json({ challenge: "fixture", retryAfter: 60, expiresIn: 120 });
      }
      if (path === prefix + "verify") {
        assert.deepEqual(JSON.parse(options.body), {
          phone: "09120000000",
          challenge: "fixture",
          code: "012345",
          password: "test-only-credential",
        });
        return Response.json({ token: "fixture", expiresUtc: new Date(Date.now() + 300000).toISOString() });
      }
      assert.equal(path, "workspace");
      assert.equal(options.headers.Authorization, "Bearer fixture");
      return Response.json({ me: { role } });
    };
    await act(async () => {
      app = create(
        React.createElement(Session, { role }, (value) => {
          session = value;
          return null;
        }),
      );
    });
    const action = (title) => app.root.findAllByType(Button).find((n) => n.props.title === title);
    const input = async (name, value) =>
      act(async () =>
        app.root
          .findAllByType("TextInput")
          .find((n) => n.props.placeholder === name)
          .props.onChangeText(value),
      );
    if (signup) await act(async () => action("ثبت‌نام مالک جدید").props.onPress());
    await input("شماره همراه", "۰۹۱۲۰۰۰۰۰۰۰");
    const press = action("دریافت کد پیامکی").props.onPress;
    await act(async () => {
      await Promise.all([press(), press()]);
    });
    assert.equal(sends, 1);
    assert(
      app.root.findAllByType(Button).some((n) => n.props.title.includes("ثانیه دیگر") && n.props.disabled),
    );
    Date.now = () => now() + 66000;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1050));
    });
    await act(async () => action("دریافت کد پیامکی").props.onPress());
    await input("کد پیامکی", "۰۱۲۳۴۵");
    const confirm = signup ? "تأیید و ثبت‌نام" : "تأیید و ورود";
    assert(action(confirm).props.disabled);
    await input(signup ? "انتخاب رمز عبور" : "رمز عبور پنل", "test-only-credential");
    await act(async () => action(confirm).props.onPress());
    assert.equal(session.data.me.role, role);
    assert.equal(log.at(-1), "workspace");
    assert.deepEqual(fail, []);
    console.log("PASS OTP, cooldown and role", role, os, signup ? "signup" : "login");
  } finally {
    Date.now = now;
    global.fetch = original;
    if (app) await act(async () => app.unmount());
  }
}
async function sessionLifecycle() {
  const { Session, Button } = require("../../Mobile/common/kit");
  const original = global.fetch;
  let wake,
    session,
    app,
    posts = 0,
    logout = 0;
  mock.AppState.addEventListener = (_, callback) => {
    wake = callback;
    return { remove() {} };
  };
  global.fetch = async (url, options) => {
    assert.equal(new URL(url).origin, deployment.api);
    assert(!("X-Jaman-Demo" in options.headers));
    const respond = (data) => Response.json(data);
    switch (new URL(url).pathname.slice(8)) {
      case "mode":
        return respond({ demo: false });
      case "auth/otp/request":
        return respond({ challenge: "fixture", retryAfter: 60, expiresIn: 120 });
      case "auth/otp/verify":
        return respond({ token: "fixture", expiresUtc: new Date(Date.now() + 60000).toISOString() });
      case "workspace":
        if (posts) throw new TypeError("disconnected");
        return respond({ me: { role: "guest" } });
      case "bookings":
        posts++;
        return respond({ ok: true });
      case "auth/logout":
        logout++;
        return new Response(null, { status: 204 });
      default:
        throw Error(url);
    }
  };
  await act(async () => {
    app = create(
      React.createElement(Session, { role: "guest" }, (value) => {
        session = value;
        return null;
      }),
    );
  });
  for (const [text, button] of [
    ["09120000000", "دریافت کد پیامکی"],
    ["000000", "تأیید و ورود"],
  ]) {
    await act(async () => app.root.findAllByType("TextInput").at(-1).props.onChangeText(text));
    await act(
      async () =>
        await app.root
          .findAllByType(Button)
          .find((b) => b.props.title === button)
          .props.onPress(),
    );
  }
  assert(session);
  await act(async () => {
    const result = await Promise.all([session.run("bookings", {}), session.run("bookings", {})]);
    assert.deepEqual(result, [true, false]);
  });
  assert.equal(posts, 1);
  assert.match(fail.pop()[1], /عملیات ثبت شد/);
  const now = Date.now;
  try {
    Date.now = () => now() + 120000;
    await act(async () => wake("active"));
    assert.equal(logout, 1);
    assert(app.root.findAllByType("TextInput").length);
    assert.equal(await session.run("bookings", {}), false);
  } finally {
    Date.now = now;
    global.fetch = original;
    await act(async () => app.unmount());
  }
  assert.deepEqual(fail, []);
  console.log("PASS OTP expiry on resume, duplicate submit, committed booking with lost refresh");
}
(async () => {
  const sharp = require("sharp");
  for (const [w, h] of [
    [480, 320],
    [720, 360],
  ]) {
    const input = Buffer.from(Array.from({ length: w * h * 3 }, (_, i) => i % 253));
    const output = photoUri(input.toString("base64"), w === 720);
    const actual = await sharp(Buffer.from(output.split(",")[1], "base64"))
      .raw()
      .toBuffer();
    assert(actual.equals(input));
  }
  console.log("PASS RGB24 PNG");
  async function screens() {
    for (const role of ["admin", "host", "guest"]) for (const os of ["android", "ios"]) await run(role, os);
  }
  if (process.argv.includes("--isolated")) {
    const { isolated } = await import("../../API/tests/harness.mjs");
    process.chdir(path.join(root, "API"));
    await isolated(async ({ url }) => {
      testPort = new URL(url).port;
      await screens();
    });
  } else await screens();
  deployment.client = "";
  global.__DEV__ = false;
  delete require.cache[require.resolve("../../Mobile/common/kit")];
  for (const os of ["android", "ios"]) {
    await panelOtp("admin", os, false);
    await panelOtp("host", os, false);
    await panelOtp("host", os, true);
  }
  await sessionLifecycle();
})().catch((err) => {
  console.error(err, fail);
  process.exitCode = 1;
});
