import { client, type Workspace } from "../../Shared/stays";

type Catalog = Pick<Workspace, "today" | "stays" | "dailyRates" | "seasonRates" | "amenities">;

export async function browse(call: ReturnType<typeof client>): Promise<Workspace> {
  const { today, stays, dailyRates, seasonRates, amenities } = await call<Catalog>("catalog");
  if (!today || !Array.isArray(stays) || !Array.isArray(dailyRates) || !Array.isArray(seasonRates))
    throw Error("پاسخ فهرست اقامتگاه‌ها معتبر نیست.");
  return {
    today,
    stays,
    dailyRates,
    seasonRates,
    amenities,
    me: { id: "", name: "", role: "guest" },
    people: [],
    bookings: [],
    tickets: [],
    favorites: [],
    notifications: [],
  };
}

// Keep anonymous reads on the public API even when using a shared property component.
export function catalogClient(call: ReturnType<typeof client>): ReturnType<typeof client> {
  return async <T>(path: string, body?: object, method = "GET") => {
    if (
      method !== "GET" ||
      body ||
      !/^(?:unavailable|stay-calendar|listing-photo|guest\/conditions|estimate)\?/.test(path)
    )
      throw Error("برای این بخش وارد حساب خود شوید.");
    return call<T>("catalog/" + path.replace(/^guest\//, ""));
  };
}
