import { client as api } from "../Shared/stays";

// Labels only. The API binds production sessions to validated access tokens.
export function deviceHeaders(): Record<string, string> {
  try {
    let id = localStorage.getItem("jaman-device");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("jaman-device", id);
    }
    return { "X-Jaman-Device": id };
  } catch {
    return {};
  }
}
export function resetDemoSession() {
  sessionStorage.removeItem("jaman-tab");
}
export function client(url: string, key: string) {
  const headers = deviceHeaders();
  if (process.env.NODE_ENV === "development" && key) {
    let id = sessionStorage.getItem("jaman-tab");
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem("jaman-tab", id);
    }
    headers["X-Jaman-Demo"] = id;
  }
  return api(url, key, headers);
}
