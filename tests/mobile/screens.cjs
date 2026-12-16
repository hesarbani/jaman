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
const old = Module._load;
Module._load = function (id, ...args) {
  if (id === "react") return React;
  if (id === "react-native" || id === "react-native-svg" || id === "lucide-react-native") return components;
  if (id === "./identity" && args[0]?.filename.endsWith("kit.tsx"))
    return {deployment:{api:"",client:""},signIn:async role=>({accessToken:role,accessTokenExpirationDate:new Date(Date.now()+300000).toISOString()})};
  if (id === "react-native-app-auth") return {};
  return old.call(this, id, ...args);
};
for (const ext of [".tsx", ".ts"])
  require.extensions[ext] = (m, file) => {
    const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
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
  await click(app.root.findAllByType(Button).find((b) => b.props.title === "ورود به پنل"));
  assert.deepEqual(fail, []);
  const frame = () => app.root.findByType(Frame).props;
  assert.equal(frame().data.me.role, role);
  async function go(i) {
    await act(async () => frame().go(i));
    await flush();
    assert(frame().title);
    assert.deepEqual(fail, [], role + " " + i + " " + JSON.stringify(fail));
  }
  for (let i = 0; i <= (role === "admin" ? 32 : role === "host" ? 21 : 20); i++) {
    if (role === "guest" && [5, 6, 7].includes(i)) continue;
    await go(i);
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
async function sessionLifecycle() {
  const { Session } = require("../../Mobile/common/kit");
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
    const respond = (data) => Response.json(data);
    switch (new URL(url).pathname.slice(8)) {
      case "mode":
        return respond({ demo: false });
      case "auth/otp/request":
        return respond({ challenge: "fixture" });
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
  await sessionLifecycle();
})().catch((err) => {
  console.error(err, fail);
  process.exitCode = 1;
});
