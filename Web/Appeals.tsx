import { useEffect, useState } from "react";
import type { Props } from "./ui";

type Result = {
  id: string;
  status: "confirmed" | "appealed" | "overturned" | "upheld";
  publicReason: string;
  revision: number;
  updatedUtc: string;
};
const labels = {
  confirmed: "تخلف تأیید شده",
  appealed: "اعتراض در انتظار بازبینی",
  overturned: "اعتراض پذیرفته شد",
  upheld: "تصمیم اولیه تأیید شد",
};
export default function Appeals({ data, read, run }: Pick<Props, "data" | "read" | "run">) {
  const [rows, set] = useState<Result[]>([]);
  const [error, fail] = useState("");
  const [retry, reload] = useState(0);
  const [busy, wait] = useState(false);
  const [notice, announce] = useState("");
  useEffect(() => {
    let live = true;
    fail("");
    read<Result[]>("appeals")
      .then((r) => {
        if (live) set(r);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [data, retry]);
  if (error)
    return (
      <p className="panel" role="alert">
        {error}
        <button onClick={() => reload((v) => v + 1)}>تلاش مجدد</button>
      </p>
    );
  if (!rows.length) return null;
  return (
    <section className="stack" aria-label="بررسی حساب">
      <h2>بررسی حساب و اعتراض</h2>
      {notice && <p role="status">{notice}</p>}
      {rows.map((r) => (
        <article key={r.id} className="panel stack" style={{ overflowWrap: "anywhere" }}>
          <strong>{labels[r.status]}</strong>
          <small>
            کد پیگیری <bdi>{r.id}</bdi> ·{" "}
            {new Date(r.updatedUtc.endsWith("Z") ? r.updatedUtc : r.updatedUtc + "Z").toLocaleDateString(
              "fa-IR",
              { timeZone: "Asia/Tehran" },
            )}
          </small>
          <p>{r.publicReason}</p>
          {r.status === "confirmed" && (
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const reason = String(new FormData(e.currentTarget).get("reason") || "").trim();
                if (reason.length < 5) {
                  announce("حداقل ۵ نویسه بنویسید.");
                  return;
                }
                if (busy || !window.confirm("اعتراض برای بازبینی مستقل ارسال شود؟")) return;
                wait(true);
                const ok = await run(
                  "appeals",
                  { id: r.id, revision: r.revision, reason },
                  "PUT",
                  undefined,
                  announce,
                );
                if (ok) announce("اعتراض ثبت شد. نتیجه در همین بخش نمایش داده می‌شود.");
                wait(false);
              }}
            >
              <label>
                اگر به این تصمیم اعتراض دارید، توضیحات خود را برای بازبینی توسط کارشناس دیگری ثبت کنید.
              </label>
              <textarea
                aria-label="متن اعتراض"
                name="reason"
                required
                minLength={5}
                maxLength={500}
                placeholder="بدون درج رمز، شماره کارت یا اطلاعات حساس"
              />
              <button className="primary" disabled={busy}>
                ثبت اعتراض
              </button>
            </form>
          )}
        </article>
      ))}
    </section>
  );
}
