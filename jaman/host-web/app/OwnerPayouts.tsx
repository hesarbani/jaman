import {FilterRows} from "../../../Web/ListFilters";
import { useEffect, useState } from "react";
import type { Props } from "../../../Web/ui";
import { bank, payoutStates, type Payout } from "../../../Web/payouts";
export default function OwnerPayouts({ read, reload }: Pick<Props, "read"> & { reload: () => void }) {
  const [filters,apply]=useState("");
  const [page, set] = useState(1),
    [retry, tick] = useState(0),
    [error, fail] = useState(""),
    [list, show] = useState<{ items: Payout[]; size: number; total: number }>();
  useEffect(() => {
    let active = true;
    fail("");
    show(undefined);
    read<NonNullable<typeof list>>("host/payouts?page=" + page + filters)
      .then((v) => {
        if (active) show(v);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [page, retry, filters]);
  const day = (v: string) =>
    new Date(v.endsWith("Z") ? v : v + "Z").toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran" });
  return (
    <section className="panel stack">
      <div className="row">
        <h3>تسویه‌های من</h3>
        <small>{list?.total.toLocaleString("fa-IR")} درخواست</small>
      </div>
      <small>تا ثبت واریز، مبلغ درخواست‌های باز در کیف پول رزرو می‌ماند.</small>
      <form className="lf" onSubmit={e=>{
        e.preventDefault();
        const params=new URLSearchParams();
        new FormData(e.currentTarget).forEach((value,k)=>{if(String(value).trim())params.set(k,String(value).trim())});
        set(1);apply("&"+params.toString());
      }} onReset={()=>{set(1);apply("")}}>
        <div className="lf-fields">
          <label>جست‌وجوی تسویه<input name="q" maxLength={100} type="search" placeholder="نام ویلا، کد درخواست یا چهار رقم حساب"/></label>
          <label>وضعیت تسویه<select name="status"><option value="">همه وضعیت‌ها</option>{Object.entries(payoutStates).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
          <label>درخواست از<input name="from" type="date"/></label><label>درخواست تا<input name="to" type="date"/></label>
        </div><div className="lf-foot"><button type="submit">اعمال فیلتر تسویه</button><button type="reset">پاک کردن فیلترها</button></div>
      </form>
      {error ? (
        <div role="alert">
          {error}
          <button onClick={() => tick(retry + 1)}>تلاش دوباره</button>
        </div>
      ) : !list ? (
        "در حال دریافت…"
      ) : (
        <>
          {!list.total && "درخواستی ثبت نشده است."}
          {list.items.map((x) => (
            <article key={x.id} className="ow-line stack">
              {new URLSearchParams(location.search).get("requested") === x.id && x.state === "waiting" && (
                <b role="status" className="credit">
                  درخواست تسویه ثبت شد.
                </b>
              )}
              <strong>
                {BigInt(x.amountIrr).toLocaleString("fa-IR")} ریال · {payoutStates[x.state]}
              </strong>
              <span>
                درخواست <bdi>{x.id.slice(0, 8)}</bdi> · {day(x.createdUtc)} · حساب{" "}
                <bdi dir="ltr">{bank(x.lastFour)}</bdi>
              </span>
              {x.paidUtc && <small>واریز در {day(x.paidUtc)}</small>}
              <Receipt read={read} reload={reload} id={x.id} />
            </article>
          ))}
          {page > 1 && <button onClick={() => set(page - 1)}>قبلی</button>}
          {page * list.size < list.total && <button onClick={() => set(page + 1)}>بعدی</button>}
        </>
      )}
    </section>
  );
}

const actions: Record<string, string> = {
  review: "بررسی اولیه",
  approve: "تأیید نهایی",
  reject: "رد درخواست",
  hold: "توقف بررسی",
  resume: "ادامه بررسی",
};
function Receipt({ id, read, reload }: { id: string; read: Props["read"]; reload: () => void }) {
  const [detail, set] = useState<{
      revision: number;
      canCancel: boolean;
      items: { title: string; departure: string; amount: string }[];
      changes: { action: string; atUtc: string }[];
    }>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [confirm, ask] = useState(false);
  async function run(cancel = false) {
    wait(true);
    fail("");
    try {
      if (cancel && detail && confirm) {
        await read("host/payouts/cancel", { id, revision: detail.revision, confirm: true }, "PUT");
        reload();
      } else set(await read<NonNullable<typeof detail>>("host/payouts/" + id));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="stack">
      <div>
        <button
          disabled={busy}
          aria-expanded={!!detail}
          onClick={() => {
            ask(false);
            fail("");
            if (detail) set(undefined);
            else void run();
          }}
        >
          {detail ? "بستن جزئیات" : "مشاهده رسید"}
        </button>
      </div>
      {error && <div role="alert">{error}</div>}
      {detail && (
        <div className="ow-detail stack">
          <small>
            شناسه پیگیری <bdi>{id}</bdi>
          </small>
          <FilterRows rows={detail.items} label="نام ویلا، تاریخ خروج یا مبلغ رسید" values={x=>[x.title,x.departure,new Date(x.departure).toLocaleDateString('fa-IR'),x.amount]}>{(x, i) => (
            <div className="ow-row" key={i}>
              <span>
                {x.title} · خروج {new Date(x.departure).toLocaleDateString("fa-IR")}
              </span>
              <b>{BigInt(x.amount).toLocaleString("fa-IR")} ریال</b>
            </div>
          )}</FilterRows>
          {detail.changes.map((x, i) => (
            <small key={i}>
              {actions[x.action] || "تغییر وضعیت"} ·{" "}
              {new Date(x.atUtc.replace(/Z?$/, "Z")).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}
            </small>
          ))}
          {detail.canCancel &&
            (confirm ? (
              <>
                <p>با انصراف، مبلغ از حالت رزرو خارج می‌شود. درخواست لغو شود؟</p>
                <div className="ow-links">
                  <button disabled={busy} onClick={() => ask(false)}>
                    بازگشت
                  </button>
                  <button className="debit" disabled={busy} onClick={() => run(true)}>
                    تأیید انصراف
                  </button>
                </div>
              </>
            ) : (
              <div>
                <button className="debit" onClick={() => ask(true)}>
                  انصراف از تسویه
                </button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
