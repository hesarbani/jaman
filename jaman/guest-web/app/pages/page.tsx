"use client";
import { useEffect, useState } from "react";
import { BlockView, type Block } from "../../../../Web/SiteBlocks";
export default function Page() {
  const [page, set] = useState<Block | null>(),
    [error, fail] = useState(false);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("id");
    if (!id) {
      set(null);
      return;
    }
    const api =
      process.env.NODE_ENV === "production"
        ? "/internal"
        : (process.env.NEXT_PUBLIC_JAMAN_API ?? "http://localhost:4000");
    fetch(api + "/api/v1/content?id=" + encodeURIComponent(id), { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const list: Block[] = await r.json();
        set(list[0] ?? null);
      })
      .catch(() => fail(true));
  }, []);
  return (
    <main className="catalog stack" dir="rtl" style={{ maxWidth: 960, margin: "30px auto" }}>
      <a href="/">بازگشت به جامان</a>
      {error ? (
        <p role="alert">دریافت مطلب ممکن نشد.</p>
      ) : page === undefined ? (
        <p>در حال دریافت مطلب…</p>
      ) : page ? (
        <BlockView item={page} full />
      ) : (
        <p>این مطلب در دسترس نیست.</p>
      )}
    </main>
  );
}
