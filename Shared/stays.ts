export type Role = "admin" | "host" | "guest";
export type Person = { id: string; role: Role; name: string };
export type Amenity = { id: string; name: string; icon: string | null; category: string };
export type ListingDetails = {captions?:string[]|null;subtype?:string;stars:number;baseCapacity:number;bedrooms:number;beds:number;baths:number;
  arrival:string;departure:string;pets:boolean;smoking:boolean;parties:boolean;rules?:string;photoCount:number;panorama:boolean;
  mapPoint?:{lat:number;lng:number}|null;address?:string;latitude?:number;longitude?:number};
export type HouseRules = {
  arrival:string;departure:string;pets:boolean;smoking:boolean;parties:boolean;rules:string;
  visitors?:boolean|null;shoesOff?:boolean|null;quietStart?:string|null;quietEnd?:string|null;
};
export type Stay = {
  houseRules?:HouseRules|null;
  details?:ListingDetails|null;
  amenityIds?: string[];
  rating?: number | null;
  reviewCount?: number;
  id: string;
  owner: string;
  title: string;
  city: string;
  cityId?: string | null;
  districtId?: string | null;
  province?: string | null;
  district?: string | null;
  description: string;
  kind: string;
  rateIrr: number;
  capacity: number;
  picture: number;
  status: string;
  reason: string;
  version: string;
};
export type Booking = {
  enteredUtc?:string|null;
  exitedUtc?:string|null;
  discountIrr?: number;
  id: string;
  stayId: string;
  title: string;
  guest: string;
  guests: number;
  arrival: string;
  departure: string;
  totalIrr: number;
  status: string;
  reason: string;
  createdUtc: string;
};
export type Ticket = { id: string; sender: string; message: string; reply: string;
  subject:string; state:string; priority:string; department:string; assigneeId?:string;
  revision:number; createdUtc:string; updatedUtc?:string; closedUtc?:string; dueUtc?:string
};
export type Workspace = {
  travel?: {guests:number;style:string;pace:string;personalize:boolean;revision:number} | null;
  nightLimits?: { stayId:string; night:string; capacity?:number|null; blockReason?:string|null; revision:string }[] | null;
  hostAvatar?: string | null;
  amenities?: Amenity[] | null;
  destinations?: { id: string; city: string; provinceId: string; province: string; districts: {id:string;name:string}[] }[] | null;
  me: Person & { permissions?: string[] };
  today: string;
  stays: Stay[];
  bookings: Booking[];
  people: Person[];
  tickets: Ticket[];
  favorites: string[];
  unreadNotifications?: number;
  notifications: { id: string; title: string; body: string; createdUtc: string; kind: string; readUtc?:string|null }[];
  dailyRates: { stayId: string; night: string; rateIrr: number }[];
  seasonRates: {
    stayId: string;
    startsOn: string;
    endsOn: string;
    rateIrr: number;
    occasion: string;
    priority: number;
  }[];
};
export const roles = { admin: "مدیر", host: "مالک", guest: "مسافر" };
export const labels: Record<string, string> = {
  pending: "در انتظار تأیید",
  published: "فعال",
  rejected: "رد شده",
  confirmed: "تأیید شده",
  requested: "در انتظار",
  cancelled: "لغو شده",
};
export const kinds = ["ویلا", "کلبه", "آپارتمان", "خانه روستایی", "بوم‌گردی", "سوئیت"];
export const fa = (n: number) => n.toLocaleString("fa-IR");
export const money = (irr: number) => fa(irr / 10) + " تومان";
export function date(day: string) {
  return new Date(day.slice(0, 10) + "T12:00:00Z").toLocaleDateString("fa-IR-u-ca-persian", {
    timeZone: "UTC",
  });
}
export function shift(day: string, n: number) {
  return new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
}
export function nights(start: string, end: string) {
  return Math.round((Date.parse(end) - Date.parse(start)) / 86400000);
}
export function quote(data: Workspace, stay: Stay, arrival: string, departure: string) {
  const count = nights(arrival, departure);
  if (!Number.isInteger(count) || count <= 0 || count > 90) return 0;
  let total = 0;
  for (let i = 0; i < count; i++) {
    const day = shift(arrival, i);
    total +=
      data.dailyRates.find((r) => r.stayId === stay.id && r.night === day)?.rateIrr ??
      data.seasonRates.find((r) => r.stayId === stay.id && r.startsOn <= day && day < r.endsOn)?.rateIrr ??
      stay.rateIrr;
  }
  return total;
}
export function digits(value: string) {
  return value.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16));
}
export function listText(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[يى]/g,"ی").replace(/ك/g,"ک")
    .replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)%16)).replace(/[\s‌‍ـ\u064b-\u065f]+/g,"");
}
export function matchesList(query:string,...values:(string|null|undefined)[]) {
  const key=listText(query);
  return !key||values.some(v=>v&&listText(v).includes(key))||(/\s/.test(query.trim())&&listText(values.join(" ")).includes(key));
}
export function results(data: Workspace, search: string, status: string) {
  const match = (...v: string[]) => matchesList(search,...v);
  return {
    ...data,
    stays: data.stays.filter((s) => (!status || s.status === status) && match(s.title, s.city, s.kind, s.province || "", s.district || "")),
    bookings: data.bookings.filter(
      (b) =>
        (!status || b.status === status) &&
        match(b.title, b.id, data.stays.find(s=>s.id===b.stayId)?.title || "", data.people.find((p) => p.id === b.guest)?.name || ""),
    ),
    tickets: data.tickets.filter((t) => match(t.message, t.reply)),
    people: data.people.filter((p) => match(p.name, p.id)),
  };
}
// Preserve the identifier if a response is lost. Authorization stays in memory.
const pending = new Map<string, string>();
export function clearPending() {
  pending.clear();
}
export class SessionExpired extends Error {}
export function client(url: string, key: string, labels: Record<string, string> = {}) {
  return async function request<T>(
    path: string,
    body?: object,
    method = body ? "POST" : "GET",
  ): Promise<T> {
    const booking = path === "bookings" && method === "POST";
    const payload = JSON.stringify(body);
    const requestId = booking
      ? (pending.get(payload) ??
        [Date.now(), Math.random().toString(36).slice(2), Math.random().toString(36).slice(2)].join("-"))
      : "";
    if (booking) pending.set(payload, requestId);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url.replace(/\/$/, "") + "/api/v1/" + path, {
        method,
        ...(path === "auth/logout" ? { keepalive: true } : {}),
        signal: controller.signal,
        headers: {
          ...labels,
          ...(booking ? { "Idempotency-Key": requestId } : {}),
          ...(key ? { Authorization: "Bearer " + key } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await response.text();
      let value;
      try {
        value = text ? JSON.parse(text) : undefined;
      } catch {
        value = undefined;
      }
      if (booking && (response.ok || response.status === 400 || response.status === 409))
        pending.delete(payload);
      if (response.status === 403 && value?.code === "account_inactive")
        throw new SessionExpired(value.message);
      if (response.status === 401)
        throw new SessionExpired("ورود معتبر نیست یا زمان نشست به پایان رسیده است.");
      if (response.status === 429) {
        const retryAfter = Number(value?.retryAfter ?? response.headers.get("retry-after"));
        throw Object.assign(new Error("تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید."), {
          retryAfter: Number.isSafeInteger(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
        });
      }
      if (!response.ok) throw new Error(value?.message || "درخواست انجام نشد. اطلاعات را بررسی کنید.");
      return value as T;
    } catch (e) {
      if (e instanceof TypeError || controller.signal.aborted)
        throw new Error("ارتباط با سرور برقرار نشد. دوباره تلاش کنید.");
      throw e;
    } finally {
      clearTimeout(timeout);
    }
  };
}
