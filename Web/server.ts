import { NextRequest, NextResponse } from "next/server";
import { networkInterfaces } from "node:os";
import type { Role } from "../Shared/stays";
import productionOrigins from "./portal-origins.json";
const localAddress = new URL(productionOrigins.api).hostname;

// Each portal is deployed on its own HTTPS origin. Forward only known API paths.
export function portalApi(role: Role) {
  const name = "__Host-jaman-" + role;
  const headers = { "Cache-Control": "private, no-store" };
  const empty = (status: number) => new NextResponse(null, { status, headers });
  return async function handle(request: NextRequest) {
    const defaults = process.env.NODE_ENV === "production" ? productionOrigins : undefined;
    const origin = process.env.JAMAN_PORTAL_ORIGIN ?? defaults?.[role];
    const path = request.nextUrl.pathname;
    const catalog = role === "guest" && request.method === "GET" &&
      /^\/internal\/api\/v1\/catalog(\/(stay-calendar|unavailable|listing-photo|conditions|estimate))?$/.test(path);
    const publicRead = request.method === "GET" &&
      (catalog || path === "/internal/api/v1/mode" || path === "/internal/api/v1/content");
    const configured = process.env.JAMAN_API_ORIGIN ?? defaults?.api;
    if (!origin?.startsWith("https://")) return empty(503);
    try {
      if (new URL(origin).origin !== origin) return empty(503);
    } catch { return empty(503); }
    if (
      (request.headers.get("sec-fetch-site") !== "same-origin" &&
        !(publicRead && !request.headers.has("sec-fetch-site"))) ||
      (request.method !== "GET" && request.headers.get("origin") !== origin)
    )
      return empty(403);
    if (path === "/internal/identity" && request.method === "GET") {
      const authority = process.env.JAMAN_OIDC_AUTHORITY;
      const client_id = process.env.JAMAN_OIDC_CLIENT_ID;
      const scope = process.env.JAMAN_OIDC_SCOPE || "openid profile";
      if (!authority || !client_id || !scope.split(/\s+/).includes("openid")) return empty(503);
      try {
        const issuer = new URL(authority);
        if (issuer.protocol !== "https:" || issuer.username || issuer.password || issuer.search || issuer.hash)
          return empty(503);
      } catch { return empty(503); }
      return NextResponse.json({authority, client_id, scope}, {headers});
    }
    const api = publicRead ? configured : (process.env.JAMAN_SECURE_API_ORIGIN ?? configured);
    if (!api) return empty(503);
    // The IIS API and Node workers share this machine. Never send a credential
    // over plain HTTP to another machine, even elsewhere on the same subnet.
    const localApi = api === productionOrigins.api && !publicRead &&
      Object.values(networkInterfaces()).some(entries =>
        entries?.some(entry => entry.address === localAddress));
    if (!api.startsWith("https://") && !localApi && !(publicRead && api.startsWith("http://")))
      return empty(503);
    try {
      if (new URL(api).origin !== api) return empty(503);
    } catch { return empty(503); }
    const session = path === "/internal/session";
    if (session && request.method === "DELETE") {
      let status = 204;
      const active = request.cookies.get(name)?.value;
      if (active) {
        try {
          const result = await fetch(api + "/api/v1/auth/logout", {
            method: "POST",
            headers: new Headers({ Authorization: "Bearer " + active }),
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.timeout(8000),
          });
          if (!result.ok && result.status !== 401) status = 502;
        } catch {
          status = 502;
        }
      }
      const response = empty(status);
      response.cookies.set(name, "", {
        httpOnly: true,
        secure: true,
        sameSite: "strict",
        path: "/",
        maxAge: 0,
      });
      return response;
    }
    const token = publicRead ? undefined : session
      ? request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9._~-]{1,3600})$/)?.[1]
      : request.cookies.get(name)?.value;
    if (token && /^(?:admin|operator|host2?|guest2?|owner-demo-.*)$/i.test(token)) return empty(401);
    if (session && request.method !== "POST") return empty(405);
    const signup = session && role==="host" && request.nextUrl.searchParams.get("register")==="host";
    const route = session ? signup ? "auth/host-register" : "workspace" : path.slice("/internal/api/v1/".length);
    const hostSignup = role === "host" && /^\/internal\/api\/v1\/auth\/otp\/signup\/(request|verify)$/.test(path);
    if (
      !session && !hostSignup && !catalog && !(role==="guest" && route==="stay-calendar" && request.method==="GET" && path==="/internal/api/v1/stay-calendar") &&
      (!path.startsWith("/internal/api/v1/") ||
        !/^(mode|workspace|auth\/check|auth\/otp\/(request|verify)|appeals|chats(\/[\da-f-]{36}(\/read)?)?|guest\/(profile|verification|conditions|costs|price-alerts|loyalty|trip-planner|settings)|host\/competitors|host\/checkin|host\/team(\/work)?|host\/wallet|host\/payouts(\/(cancel|[\da-f-]{36}))?|admin\/financial-reports(\/export)?|admin\/reconciliation(\/(preview|export|[\da-f-]{36}))?|admin\/(refunds|payouts)(\/(export|[\da-f-]{36}))?|admin\/commissions(\/(preview|export))?|admin\/wallets(\/(requests|change|export|[\da-f-]{36}))?|admin\/payments(\/(review|export|[\da-f-]{36}))?|admin\/activity(\/export)?|admin\/fraud(\/[\da-f-]{36})?|admin\/sessions(\/revoke)?|reviews|host\/pricing(\/(preview|suggest|confirm))?|host\/calendar|host\/bank-accounts|host\/house-rules|host\/listings|listing-photo|host\/ownership|admin\/ownership|host\/profile|host\/verification|admin\/verification|admin\/ai|admin\/backup|admin\/monitoring|admin\/sms|admin\/integrations|notifications|admin\/notifications|content|admin\/content|admin\/blog|disputes|admin\/disputes|admin\/campaigns|host\/campaigns|bookings\/quote|bookings\/[\da-f-]{36}\/payments(\/verify)?|admin\/reviews|admin\/amenities|admin\/locations|admin\/roles|admin\/accounts|admin\/users\/[a-zA-Z0-9_-]{1,80}(\/(history|status))?|admin\/hosts(\/[a-zA-Z0-9_-]{1,80}\/(history|status))?|unavailable|favorites\/[\da-f-]{36}|(tickets|stays|bookings)(\/[\da-f-]{36}(\/(review|rate))?)?)$/.test(
          route,
        ))
    )
      return empty(404);
    const otp = hostSignup || route === "auth/otp/request" || route === "auth/otp/verify";
    if (otp && (request.method !== "POST" || request.nextUrl.search)) return empty(404);
    if ((route === "guest/profile" || route === "guest/verification") && (role !== "guest" || !["GET","PUT"].includes(request.method))) return empty(404);
    if (route === "auth/check" && request.method !== "GET") return empty(404);
    if((route==="host/calendar"||route==="host/pricing"||route==="host/pricing/preview"||route==="host/pricing/suggest"||route==="host/pricing/confirm")&&(role!=="host"||request.method!=="PUT"))return empty(404);
    if((route==="guest/conditions"||route==="guest/costs")&&(role!=="guest"||request.method!=="GET"))return empty(404);
    if(route==="listing-photo"&&request.method!=="GET")return empty(404);
    if ((route==="host/bank-accounts"||route==="host/house-rules"||route==="host/listings"||route==="host/verification"||route==="host/ownership"||route==="host/profile") && (role!=="host"||!["GET","PUT"].includes(request.method)))return empty(404);
    if (route === "host/campaigns" && (role !== "host" || !["GET","PUT"].includes(request.method))) return empty(404);
    if (/^bookings\/[\da-f-]{36}\/payments/.test(route) &&
      (role!=="guest" || request.nextUrl.search || (request.method!=="POST" && (request.method!=="GET" || route.endsWith("/verify"))))) return empty(404);
    if (route === "bookings/quote" && (role !== "guest" || request.method !== "PUT")) return empty(404);
    if (route==="notifications" && !["GET","PUT"].includes(request.method)) return empty(404);
    if (route === "disputes" && (role === "admin" || !["GET","PUT"].includes(request.method))) return empty(404);
    if((route==="guest/settings"||route==="guest/loyalty"||route==="guest/trip-planner")&&(role!=="guest"||request.nextUrl.search||!["GET","PUT"].includes(request.method)))return empty(404);
    if(route==="guest/price-alerts"&&(role!=="guest"||!["GET","PUT"].includes(request.method)))return empty(404);
    if (route === "reviews" && (role === "admin" || !["GET","PUT"].includes(request.method))) return empty(404);
    if (route === "appeals" && (role === "admin" || !["GET", "PUT"].includes(request.method)))
      return empty(404);
    if (route === "chats" || route.startsWith("chats/")) {
      const methods = route === "chats" ? ["GET"] : route.endsWith("/read") ? ["PUT"] : ["GET", "PUT"];
      if ((role !== "host" && role !== "guest") || !methods.includes(request.method)) return empty(404);
    }
    if ((route === "host/competitors" || route === "host/checkin" || route === "host/team" || route === "host/team/work") && (role !== "host" || !["GET","PUT"].includes(request.method))) return empty(404);
    if (route === "host/wallet" || route === "host/payouts" || route.startsWith("host/payouts/")) {
      const allowed = route === "host/payouts" ? ["GET","PUT"] : [route === "host/payouts/cancel" ? "PUT" : "GET"];
      if (role !== "host" || !allowed.includes(request.method)) return empty(404);
    }
    if (route.startsWith("admin/")) {
      const expected =
        route === "admin/financial-reports/export" ||
        route === "admin/reconciliation/preview" ||
        route === "admin/reconciliation/export" ||
        route === "admin/refunds/export" ||
        route === "admin/payouts/export" ||
        route === "admin/commissions/export" ||
        route === "admin/wallets/change" ||
        route === "admin/wallets/export" ||
        route === "admin/payments/review" ||
        route === "admin/payments/export" ||
        route === "admin/activity/export" ||
        route === "admin/sessions/revoke" ||
        ([
          "admin/verification",
          "admin/ownership",
          "admin/ai",
          "admin/backup",
          "admin/monitoring",
          "admin/sms",
          "admin/integrations",
          "admin/notifications",
          "admin/content",
          "admin/blog",
          "admin/disputes",
          "admin/campaigns",
          "admin/reviews",
          "admin/amenities",
          "admin/locations",
          "admin/roles",
          "admin/fraud",
          "admin/commissions",
          "admin/payouts",
          "admin/refunds",
          "admin/reconciliation",
        ].includes(route) &&
          request.method === "PUT")
          ? "PUT"
          : /^admin\/(hosts|users)\/[^/]+\/status$/.test(route)
            ? "PUT"
            : "GET";
      if (role !== "admin" || request.method !== expected) return empty(404);
    }
    if(route==="content" && request.method!=="GET")return empty(404);
    if (!token && !otp && !publicRead) return empty(401);
    const h = new Headers();
    if (api.startsWith("https://") || localApi) {
      if (token && !otp) h.set("Authorization", "Bearer " + token);
      for (const key of ["X-Jaman-Device", "User-Agent", "Idempotency-Key"]) {
        const value = request.headers.get(key);
        if (value) h.set(key, value);
      }
    }
    const method = session && !signup ? "GET" : request.method;
    if (method !== "GET" && !signup) {
      const length = Number(request.headers.get("content-length") || "NaN");
      if (!Number.isSafeInteger(length) || length < 0 || length > (route==="host/listings"?3550000:route==="guest/verification"||route==="host/verification"||route==="admin/blog"||route==="host/ownership"?1650000:65536)) return empty(413);
      h.set("Content-Type", "application/json");
    }
    try {
      const target = otp && role !== "guest" ? route.replace("auth/otp/", "auth/otp/" + role + "/") : route;
      const upstream = await fetch(api + "/api/v1/" + target + (session?"":request.nextUrl.search), {
        method,
        headers: h,
        body: signup || method === "GET" ? undefined : await request.arrayBuffer(),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(14000),
      });
      if (otp && upstream.ok) {
        const result = await upstream.json();
        if (route.endsWith("/request")) {
          if (result.demoCode) return empty(503);
          const { challenge, expiresIn, retryAfter } = result;
          return NextResponse.json({ challenge, expiresIn, retryAfter }, { headers });
        }
        const valid = role === "guest" ? /^jguest_[A-F0-9]{64}$/ :
          role === "admin" ? /^jadmin_[A-Za-z0-9_-]{1,80}\.[A-F0-9]{64}$/ : /^jhost_[A-Za-z0-9_-]{1,80}\.[A-F0-9]{64}$/;
        if (typeof result.token !== "string" || !valid.test(result.token)) return empty(502);
        const maxAge = Math.min(43200, Math.floor((Date.parse(result.expiresUtc) - Date.now()) / 1000));
        if (!Number.isFinite(maxAge) || maxAge <= 0) return empty(502);
        const response = empty(204);
        response.cookies.set(name, result.token, { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge });
        return response;
      }
      if (session) {
        if (!upstream.ok) return empty(upstream.status);
        if ((await upstream.json()).me?.role !== role) return empty(403);
        const response = empty(204);
        response.cookies.set(name, token!, { httpOnly: true, secure: true, sameSite: "strict", path: "/" });
        return response;
      }
      return new NextResponse(upstream.body, {
        status: upstream.status,
        headers: { ...headers, "Content-Type": "application/json",
          ...(otp && upstream.status === 429 && upstream.headers.has("retry-after")
            ? { "Retry-After": upstream.headers.get("retry-after")! } : {}) },
      });
    } catch {
      return empty(502);
    }
  };
}
