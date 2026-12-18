import { UserManager, WebStorageStateStore, InMemoryWebStorage } from "oidc-client-ts";
const authority = process.env.NEXT_PUBLIC_OIDC_AUTHORITY;
const client_id = process.env.NEXT_PUBLIC_OIDC_CLIENT_ID;
let instance: UserManager | undefined;
export async function identity() {
  if (instance) return instance;
  let config = {authority, client_id, scope: process.env.NEXT_PUBLIC_OIDC_SCOPE || "openid profile"};
  if ((!authority || !client_id) && process.env.NODE_ENV === "production") {
    const response = await fetch("/internal/identity", {cache:"no-store",redirect:"error"});
    if (!response.ok) throw Error("تنظیمات ورود کامل نیست");
    config = await response.json();
  }
  if (!config.authority?.startsWith("https://") || !config.client_id) throw Error("تنظیمات ورود کامل نیست");
  return (instance ??= new UserManager({
    authority: config.authority,
    client_id: config.client_id,
    redirect_uri: location.origin + "/",
    response_type: "code",
    scope: config.scope,
    disablePKCE: false,
    automaticSilentRenew: false,
    loadUserInfo: false,
    userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }),
    stateStore: new WebStorageStateStore({ store: sessionStorage }),
  }));
}
export async function beginLogin(
  returnTo = location.pathname + location.search,
  username?: string,
  hostSignup = false,
  hostLogin = false,
  fresh = false,
) {
  if (!hostSignup && !username) {
    const api = process.env.NODE_ENV === "production" ? "/internal" : process.env.NEXT_PUBLIC_JAMAN_API ?? "http://localhost:4000";
    const mode = await fetch(api + "/api/v1/mode", { cache: "no-store", redirect: "error" });
    if (mode.ok && (await mode.json()).panelOtp === true) {
      if (process.env.NODE_ENV === "production") {
        const ended = await fetch("/internal/session", {method:"DELETE", redirect:"error"});
        if (!ended.ok) throw Error("خروج از نشست قبلی انجام نشد.");
      } else sessionStorage.removeItem((hostLogin ? "host" : "admin") + "-otp-token");
      const back = returnTo.startsWith("/") && !returnTo.startsWith("//") && !returnTo.includes("\\") ? returnTo : "/";
      location.replace(hostLogin ? back : "/admin/login?returnTo=" + encodeURIComponent(back));
      return;
    }
  }
  const manager = await identity();
  await manager.signinRedirect({
    prompt: "login",
    login_hint: username,
    state: { returnTo, hostSignup },
    ...(hostSignup || hostLogin
      ? {
          scope: Array.from(
            new Set((manager.settings.scope + " phone").split(/\s+/)),
          ).join(" "),
        }
      : {}),
    ...(hostSignup || fresh ? { max_age: 0 } : {}),
  });
}
export async function finishLogin() {
  const url = location.href;
  history.replaceState(null, "", "/");
  const user = await (await identity()).signinRedirectCallback(url);
  if (!user.access_token || user.expired) throw Error("توکن ورود دریافت نشد");
  return user;
}
