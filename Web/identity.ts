import { UserManager, WebStorageStateStore, InMemoryWebStorage } from "oidc-client-ts";
const authority = process.env.NEXT_PUBLIC_OIDC_AUTHORITY;
const client_id = process.env.NEXT_PUBLIC_OIDC_CLIENT_ID;
let instance: UserManager | undefined;
export function identity() {
  if (!authority?.startsWith("https://") || !client_id) throw Error("تنظیمات ورود کامل نیست");
  return (instance ??= new UserManager({
    authority,
    client_id,
    redirect_uri: location.origin + "/",
    response_type: "code",
    scope: process.env.NEXT_PUBLIC_OIDC_SCOPE || "openid profile",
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
  await identity().signinRedirect({
    prompt: "login",
    login_hint: username,
    state: { returnTo, hostSignup },
    ...(hostSignup || hostLogin
      ? {
          scope: Array.from(
            new Set(((process.env.NEXT_PUBLIC_OIDC_SCOPE || "openid profile") + " phone").split(/\s+/)),
          ).join(" "),
        }
      : {}),
    ...(hostSignup || fresh ? { max_age: 0 } : {}),
  });
}
export async function finishLogin() {
  const url = location.href;
  history.replaceState(null, "", "/");
  const user = await identity().signinRedirectCallback(url);
  if (!user.access_token || user.expired) throw Error("توکن ورود دریافت نشد");
  return user;
}
