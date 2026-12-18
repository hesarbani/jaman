import assert from "node:assert/strict";
import { isolated } from "./harness.mjs";
process.env.Otp__TestMode = "true";
await isolated(async ({ call, url }) => {
  const phone = "09121111111",
    request = (phone, code = 200) => call("", "auth/otp/request", { phone }, code);
  await request("00123", 400);
  const first = await request(phone);
  assert.match(first.demoCode, /^\d{6}$/);
  const limited = await request("+989121111111", 429);
  assert.ok(limited.retryAfter > 0 && limited.retryAfter <= 60);
  const payload = { phone, challenge: first.challenge, code: first.demoCode };
  const verify = (v, code) => call("", "auth/otp/verify", { ...payload, ...v }, code);
  await verify({ phone: "09122222222" }, 400);
  await verify({ role: "admin" }, 400);
  const attempt = () =>
    fetch(url + "auth/otp/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  const race = await Promise.all([attempt(), attempt()]);
  assert.equal(race.filter((r) => r.ok).length, 1);
  assert([400, 409].includes(race.find((r) => !r.ok).status));
  const { token, expiresUtc } = await race.find((r) => r.ok).json();
  assert(Math.abs(Date.parse(expiresUtc) - Date.now() - 12 * 3600000) < 60000);
  const w = await call(token, "workspace");
  assert.equal(w.me.role, "guest");
  assert(w.me.id.startsWith("guest_"));
  assert(!JSON.stringify(w).includes(phone));
  await verify({}, 400);
  await call(token, "host/pricing/suggest", { stayId: crypto.randomUUID() }, 403, "PUT");
  await call(token, "auth/logout", {}, 204);
  await call(token, "workspace", undefined, 401);
  const secondPhone = "09123333333",
    second = await request(secondPhone);
  const secondInput = { phone: secondPhone, challenge: second.challenge, code: second.demoCode };
  for (let i = 0; i < 5; i++)
    await verify({ ...secondInput, code: second.demoCode === "000000" ? "111111" : "000000" }, 400);
  await verify(secondInput, 400);
  console.log("PASS guest OTP registration, lockout, one-time use, session and logout");
  if (process.argv.includes("--extended")) {
    const exp = await request("09124444444");
    await new Promise((r) => setTimeout(r, 61000));
    const next = await request(phone);
    await verify({}, 400);
    const logged = await verify({ challenge: next.challenge, code: next.demoCode }, 200);
    assert.equal((await call(logged.token, "workspace")).me.id, w.me.id);
    await new Promise((r) => setTimeout(r, 60000));
    await verify({ phone: "09124444444", challenge: exp.challenge, code: exp.demoCode }, 400);
    console.log("PASS resend, returning guest and expiry");
  }
});
