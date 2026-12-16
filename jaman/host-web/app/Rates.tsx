import { useState } from "react";
import {ListSearch} from "../../../Web/ListFilters";
import { money, date,matchesList, type Stay } from "../../../Shared/stays";
import type { Props } from "../../../Web/ui";

export default function Rates({ stay, data, run }: { stay: Stay } & Pick<Props, "data" | "run">) {
  const [season, setSeason] = useState(false);
  const [message, setMessage] = useState("");
  const [q,search]=useState("");
  const rates = [
    ...data.dailyRates
      .filter((r) => r.stayId === stay.id)
      .map((r) => ({ start: r.night, end: "", occasion: "روزانه", priority: 0, rateIrr: r.rateIrr })),
    ...data.seasonRates
      .filter((r) => r.stayId === stay.id)
      .map((r) => ({ ...r, start: r.startsOn, end: r.endsOn })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  const visible=rates.filter(r=>matchesList(q,r.occasion,r.start,r.end,date(r.start),r.end&&date(r.end),String(r.rateIrr/10)));
  async function save(values: object) {
    setMessage("");
    if (await run("stays/" + stay.id + "/rate", { version: stay.version, ...values }, "PUT"))
      setMessage("قیمت‌ها به‌روز شدند.");
  }
  return (
    <section className="panel stack">
      <h3>قیمت‌گذاری برای {stay.title}</h3>
      <p>
        قیمت پایهٔ هر شب {money(stay.rateIrr)} است. قیمت روزانه بر مناسبت اولویت دارد. در مناسبت‌های هم‌زمان
        عدد بزرگ‌تر اولویت دارد. روز پایان در بازه حساب نمی‌شود.
      </p>
      <form
        className="stack"
        key={stay.version}
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          void save({
            start: f.start,
            end: f.end || null,
            occasion: f.occasion || null,
            priority: Number(f.priority || 0),
            rateIrr: Number(f.rate) * 10,
          });
        }}
      >
        <div className="row" style={{ flexWrap: "wrap" }}>
          <label>
            نوع قیمت
            <select
              value={season ? "season" : "day"}
              onChange={(e) => setSeason(e.target.value === "season")}
            >
              <option value="day">روزانه</option>
              <option value="season">مناسبتی</option>
            </select>
          </label>
          <label>
            تاریخ شروع
            <input type="date" name="start" min={data.today} required />
          </label>
          {season && (
            <>
              <label>
                پایان
                <input type="date" name="end" min={data.today} required />
              </label>
              <label>
                مناسبت
                <input name="occasion" maxLength={120} required />
              </label>
              <label>
                اولویت
                <input type="number" defaultValue="1" min={0} max={1000} name="priority" required />
              </label>
            </>
          )}
          <label>
            هر شب به تومان
            <input type="number" name="rate" min={1} max={10000000000} required />
          </label>
          <button className="primary">ثبت قیمت</button>
        </div>
      </form>
      <p role="status">{message}</p>
      <ListSearch label="جست‌وجوی مناسبت، تاریخ یا نرخ به تومان" value={q} onChange={search}/>
      {!visible.length&&<p>نرخی برای نمایش وجود ندارد.</p>}
      {visible.map((r) => (
        <div className="row" key={[r.start, r.end, r.priority].join("_")}>
          <span>
            {r.occasion} · {date(r.start)} {r.end && " تا " + date(r.end) + " · اولویت " + r.priority}
          </span>
          <b>{money(r.rateIrr)}</b>
          <button
            className="danger"
            onClick={() => {
              if (confirm("این قیمت حذف شود؟"))
                void save({ start: r.start, end: r.end || null, priority: r.priority, rateIrr: null });
            }}
          >
            حذف قیمت
          </button>
        </div>
      ))}
    </section>
  );
}
