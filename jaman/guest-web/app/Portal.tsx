"use client";
import TripPlanner from "./trip-planner/TripPlanner";
import GuestMenu from "./GuestMenu";
import Loyalty,{ClubCode} from "./account/loyalty/Loyalty";
import PriceAlerts,{WatchPrice} from "./account/price-alerts/PriceAlerts";
import GuestConditions from "../../../Web/GuestConditions";
import GuestGallery,{GuestCover} from "./GuestGallery";
import {BlockView,HeroCopy,usePublished} from "../../../Web/SiteBlocks";
import BookingChat,{TripConversations} from "../../../Web/BookingChat";
import DisputePanel from "../../../Web/DisputePanel";
import ReviewPanel, { StayRating } from "../../../Web/ReviewPanel";
import PropertyPage from "./properties/PropertyPage";
import { useEffect, useState } from "react";
import { Session, icons, Modal, Empty, Reservations, Support, type Props } from "../../../Web/ui";
import {PricePanel,RecordedCosts,useCosts} from "../../../Web/GuestCosts";
import { fa, results, date, money, shift, nights, quote, type Stay, type Workspace } from "../../../Shared/stays";
import { client } from "../../../Web/session";
import "./guest.css";
import Comparison from "./compare/Comparison";
import {useComparison,Tray} from "./compare/selection";
import AdvancedSearch from "./search/AdvancedSearch";
import {initialFilters,addFilters,type Filters} from "./search/filters";

function Calendar({ min, pick }: { min: string; pick: (d: string) => void }) {
  const [offset, set] = useState(0);
  const start = shift(min, offset);
  return (
    <section className="stack">
      <div className="row">
        <button disabled={!offset} onClick={() => set(offset - 28)}>
          قبلی
        </button>
        <b>
          {date(start)} تا {date(shift(start, 27))}
        </b>
        <button disabled={offset >= 700} onClick={() => set(offset + 28)}>
          بعدی
        </button>
      </div>
      <div className="pickDays">
        {Array.from({ length: 28 }, (_, i) => {
          const day = shift(start, i);
          return (
            <button key={day} onClick={() => pick(day)}>
              <small>{new Date(day + "T12:00Z").toLocaleDateString("fa-IR", { weekday: "short" })}</small>
              {date(day).split("/").slice(-2).join("/")}
            </button>
          );
        })}
      </div>
    </section>
  );
}

const categories = [
  "اقامتگاه اقتصادی",
  "سوئیت و آپارتمان",
  "کلبه جنگلی",
  "خانه روستایی",
  "ویلا ساحلی",
  "ویلا",
  "بوم‌گردی",
  "اقامتگاه لوکس",
];
const glyph = [
  icons.Tag,
  icons.Building,
  icons.Trees,
  icons.House,
  icons.Palmtree,
  icons.Waves,
  icons.Sprout,
  icons.Gem,
];
const paths = ["/", "/search", "/account/favorites", "/account/bookings", "/support", "/account/disputes", "/account/messages","/compare","/account/reviews","/account/price-alerts","/account/loyalty","/trip-planner"] as const;
function Guest({ data,read, run, logout, demo, unavailable, refresh, section, params, step }: Props & Route) {
  const visitor = !data.me.id;
  const tab = paths.indexOf(section);
  const blocks=usePublished(tab===0?"home":tab===1?"search":tab===4&&!params.ticketId?"support":"",read)
  const heroes=blocks.filter(b=>b.kind==="hero")
  const [slide,selectSlide]=useState(0)
  const hero=heroes[slide]||heroes[0]
  const query = new URLSearchParams(location.search);
  const comparison=useComparison(data,query);
  const fromCompare=query.get("from")==="compare";
  const [q, search] = useState(query.get("q") || ""),
    rawCategory = Number(query.get("category") ?? -1);
  const category=Number.isInteger(rawCategory)&&categories[rawCategory]?rawCategory:-1;
  const [filters,setFilters]=useState(()=>initialFilters(query,data));
  function update(patch:Partial<Filters>) {setFilters(previous=>({...previous,page:1,...patch}))}
  const receipt = data.bookings.find((b) => b.id === params.receipt);
  const stay = data.stays.find((s) => s.id === (receipt?.stayId ?? params.stayId));
  function day(key: string) {
    const d = query.get(key) || "";
    return /^\d{4}-\d{2}-\d{2}$/.test(d) &&
      Number.isFinite(Date.parse(d)) &&
      new Date(d).toISOString().slice(0, 10) === d
      ? d
      : "";
  }
  const [arrival, arrive] = useState(receipt?.arrival || day("arrival") || (tab===11?shift(data.today,7):"")),
    [departure, leave] = useState(receipt?.departure || day("departure") || (tab===11?shift(arrival,3):"")),
    [guests, count] = useState(
      receipt?.guests || Math.max(1, Math.min(100, Math.trunc(Number(query.get("guests")) || data.travel?.guests || 1))),
    );
  const [calendar, show] = useState("");
  const [attempt,tryAgain] = useState(0);
  const [availability,setAvailability]=useState<{key:string;data:Props["data"];blocked:string[];error:string}>();
  const checkKey=tab!==11&&tab!==7&&arrival&&departure?[arrival,departure,guests,attempt].join("/"): "";
  const current=checkKey&&availability?.key===checkKey&&availability.data===data?availability:undefined;
  const checking=!!checkKey&&!current, blocked=current?.blocked??[],error=current?.error??"";
  const costs=useCosts({stay,arrival,departure,guests,step,guest:data.me.id,read});
  const bill=costs.bill;
  const saved = data.favorites;
  function favorite(s: Stay) {
    void run("favorites/" + s.id + "?saved=" + !saved.includes(s.id), {}, "PUT");
  }
  useEffect(() => {
    let active = true;
    if(checkKey) {
      unavailable(arrival,departure,guests).then(
        blocked=>{if(active)setAvailability({key:checkKey,data,blocked,error:""})},
        e=>{if(active)setAvailability({key:checkKey,data,blocked:[],error:e.message})}
      );
    } else setAvailability(undefined);
    return () => {
      active = false;
    };
  }, [arrival, departure, data, guests, checkKey]);

  function destination(path: string, filter = category, resetPage=false) {
    const params = new URLSearchParams({
      q,
      arrival,
      departure,
      guests: String(guests),
      category: String(filter),
    });
    addFilters(params,resetPage?{...filters,page:1}:filters);
    const details=path.startsWith("/properties/")||path.startsWith("/checkout/");
    if(path==="/compare"||details&&(tab===7||fromCompare)){
      for(const s of comparison.selected) params.append("item",s.id);
      if(details) params.set("from","compare");
    }
    return path + "?" + params;
  }
  const syncDetails=!!params.stayId && !step && !params.receipt;
  const searchUrl=destination(syncDetails?location.pathname:tab===7?"/compare":"/search");
  useEffect(()=>{
    if ((syncDetails || ((section==="/search"||section==="/compare") && !params.stayId && !params.receipt && location.pathname===section)) &&
        location.pathname+location.search!==searchUrl)
      history.replaceState(history.state,"",searchUrl);
  },[searchUrl,section,params.stayId,params.receipt,syncDetails]);
  function go(i: number) {
    location.assign(i === 1 || i===7 ? destination(paths[i]) : paths[i]);
  }
  if ((params.receipt && !receipt) || (params.stayId && !stay))
    return (
      <p role="alert">
        اطلاعات پیدا نشد. <a href="/">خانه</a>
      </p>
    );
  if (receipt && !stay) return <a href={"/account/bookings/" + receipt.id}>مشاهدهٔ رزرو</a>;
  if (step === 1 && (!arrival || !departure || departure <= arrival || nights(arrival, departure) > 90))
    return <a href={"/properties/" + stay?.id}>تاریخ معتبر انتخاب کنید</a>;

  const duration = receipt ? nights(receipt.arrival, receipt.departure) : arrival && departure ? nights(arrival, departure) : 0;
  const inputs = (
    <>
      <button className="field" onClick={() => show("ورود")}>
        <icons.CalendarDays />
        <span>
          تاریخ ورود<small>{arrival ? date(arrival) : "انتخاب تاریخ"}</small>
        </span>
      </button>
      <button className="field" onClick={() => show("خروج")}>
        <icons.CalendarDays />
        <span>
          تاریخ خروج<small>{departure ? date(departure) : "انتخاب تاریخ"}</small>
        </span>
      </button>
      <label className="field">
        <icons.User />
        <span>
          تعداد مسافر
          <select value={guests} onChange={(e) => {count(+e.target.value);update({})}}>
            {Array.from({ length: 100 }, (_, i) => (
              <option key={i} value={i + 1}>
                {fa(i + 1)} نفر
              </option>
            ))}
          </select>
        </span>
      </label>
    </>
  );
  const list = (
    tab === 2
      ? data.stays.filter((s) => saved.includes(s.id))
      : results(data, q, "").stays.filter(
          (s) =>
            s.capacity >= guests &&
            !blocked.includes(s.id) &&
            (category < 0 ||
              [
                true,
                ["سوئیت", "آپارتمان"].includes(s.kind),
                s.kind === "کلبه",
                s.kind === "خانه روستایی",
                s.kind === "ویلا" && ["رامسر", "کیش", "چالوس", "نوشهر"].includes(s.city),
                s.kind === "ویلا",
                s.kind === "بوم‌گردی",
                true,
              ][category]),
        )
  ).sort((a, b) => (category === 0 ? a.rateIrr - b.rateIrr : category === 7 ? b.rateIrr - a.rateIrr : 0));
  const blockedStay = stay && blocked.includes(stay.id);
  if(stay && !step) return <PropertyPage
    {...{data,read,run,demo,refresh,logout,stay,arrival,departure,guests,count,destination}}
    favorite={()=>favorite(stay)} back={destination(fromCompare?"/compare":"/search")}
    setDates={(a,b)=>{arrive(a);leave(b)}}
    compare={<>{comparison.button(stay)}
      {!!comparison.selected.length&&<button onClick={()=>go(7)}>مشاهده مقایسه ({fa(comparison.selected.length)})</button>}</>}
    warning={error||(blockedStay?"این بازه در دسترس نیست":guests>stay.capacity?"تعداد مسافر بیش از ظرفیت است":"")}
    ready={!!bill&&duration>0&&duration<=90&&!checking&&!blockedStay&&!error&&guests<=stay.capacity}
    total={bill?.totalIrr}
    book={()=>{
      if(!costs.proceed()) return;
      const checkout = destination("/checkout/"+stay.id);
      location.assign(visitor ? loginUrl(checkout) : checkout);
    }}
    price={<>
      <PricePanel preview={visitor} costs={costs} arrival={arrival} departure={departure} guests={guests}/>
      {!visitor&&costs.enabled&&<ClubCode read={read} apply={costs.recalculate} amount={bill?.grossIrr}/>}
      {!visitor&&<WatchPrice key={JSON.stringify([stay.id,stay.version,arrival,departure,guests,bill?.totalIrr,bill?.discountCode])} stay={stay} arrival={arrival} departure={departure} guests={guests} total={bill?.totalIrr} code={bill?.discountCode} read={read}/>}
    </>}
    conditions={<GuestConditions read={read} stay={stay} arrival={arrival>=data.today?arrival:undefined} total={bill?.totalIrr}/>}
  />;
  return (
    <main className={tab===1?"guest as-search":"guest"}>
      <div className={tab === 0 ? "hero" : "plain"}>
        {hero?.image&&<img className="sc-background" src={"data:image/jpeg;base64,"+hero.image} alt={hero.alt||""}/>}
        <nav>
          <GuestMenu current={section} destination={destination} logout={visitor?undefined:logout} refresh={refresh}/>
          <div className="links">
            {["صفحه اصلی", "اقامتگاه‌ها", "علاقه‌مندی‌ها", "سفرهای من", "راهنما و پشتیبانی"].map((l, i) => (
              <button key={l} className={tab === i ? "current" : ""} onClick={() => go(i)}>
                {l}
              </button>
            ))}
            <button onClick={()=>location.assign("/blog")}>مجله سفر</button>
          </div>
          <div className="row">
            {visitor ? <a className="primary" href={loginUrl(location.pathname+location.search)}>ورود یا ثبت‌نام</a> : <>
            <button aria-label="گفتگو با میزبان" title="گفتگو با میزبان" onClick={()=>go(6)}><icons.MessageSquare/></button>
            <button aria-label="اعلان‌ها" onClick={() => location.assign("/account/notifications")}>
              <icons.Bell />{!!data.unreadNotifications&&<span className="notice-count">{fa(data.unreadNotifications)}</span>}
            </button>
            <button aria-label="علاقه‌مندی‌ها" onClick={() => go(2)}>
              <icons.Heart />
            </button>
            {process.env.NODE_ENV === "development" && demo && ["guest","guest2"].includes(data.me.id)?<button className="primary" onClick={()=>location.assign("/auth/login?returnTo="+encodeURIComponent(location.pathname+location.search))}><icons.User/> ورود یا ثبت‌نام</button>:
            <button className="primary" onClick={() => location.assign("/account/profile")}>
              <icons.User />
              {data.me.name}
              {process.env.NODE_ENV === "development" && demo ? " · آزمایشی" : ""}
            </button>}</>}
          </div>
        </nav>
        {hero?<HeroCopy items={heroes} index={slide<heroes.length?slide:0} select={selectSlide}/>:!tab && (
          <section className="pitch">
            <h1>
              رزرو اقامتگاه و ویلا
              <br />
              در بهترین مقاصد <em>ایران</em>
            </h1>
            <div>
              <icons.CircleCheck />
              اقامتگاه‌های تأییدشده <icons.CircleCheck />
              رزرو آنلاین <icons.CircleCheck />
              پشتیبانی
            </div>
          </section>
        )}
        {tab <= 1 && (
          <div className={tab===1?"as-banner":undefined}><div className="finder">
            <label className="field">
              <icons.MapPin />
              <span>
                مقصد یا منطقه
                <input
                  list="destinations"
                  placeholder="مثلاً رامسر، کیش، ماسال…"
                  value={q}
                  onChange={(e) => {search(e.target.value);update({area:undefined})}}
                />
                <datalist id="destinations">
                  {Array.from(new Set(data.stays.flatMap(s=>[s.province,s.city,s.district]))).map(value =>
                    value && <option key={value} value={value}/>)}
                </datalist>
              </span>
            </label>
            {inputs}
            <button className="primary" onClick={() => go(1)}>
              <icons.Search />
              جست‌وجو
            </button>
          </div></div>
        )}
      </div>
      <section className="catalog stack">
        {blocks.filter(b=>b.kind!=="hero").map(b=><BlockView key={b.id} item={b}/>)}
        {tab === 0 && (
          <div className="categories">
            {categories.map((l, i) => {
              const I = glyph[i];
              return (
                <button
                  key={l}
                  aria-pressed={i === category}
                  onClick={() => {
                    location.assign(destination("/search", category === i ? -1 : i));
                  }}
                >
                  <I />
                  {l}
                </button>
              );
            })}
          </div>
        )}
        {tab!==11&&tab!==1&&tab!==7&&<div className="row">
          <h2>
            {tab===9?<icons.Bell/>:tab===6?<icons.MessageSquare/>:tab === 5 ? <icons.TriangleAlert /> : <icons.Star />}
            {
              [
                "همه اقامتگاه‌ها",
                "نتایج جست‌وجو",
                "علاقه‌مندی‌ها",
                "سفرهای من",
                "پشتیبانی و راهنمای کاربران",
                "اختلاف با مالک",
                "گفتگو با میزبان",
                "مقایسه اقامتگاه‌ها",
                "نظرها و امتیازهای من",
                "هشدارهای کاهش قیمت",
                "باشگاه مسافران جامان",
              ][tab]
            }
          </h2>
          {!tab ? (
            <div className="row"><button className="link" onClick={()=>location.assign(destination("/trip-planner"))}><icons.CalendarDays/>برنامه‌ریز سفر</button>
            <button className="link" onClick={() => go(1)}>
              مشاهده همه
              <icons.ChevronLeft />
            </button></div>
          ) : (
            <button className="link" onClick={() => go(0)}>
              بازگشت به خانه
            </button>
          )}
        </div>}
        {tab===7&&<Comparison data={data} demo={demo} read={read} selection={comparison} arrival={arrival} departure={departure} guests={guests} inputs={inputs}
          reset={()=>{arrive("");leave("");update({})}} search={destination("/search")} visit={s=>location.assign(destination("/properties/"+s.id))}/>}
        {tab===1 && <AdvancedSearch compare={comparison.button} demo={demo} data={data} stays={list} read={read} favorite={favorite}
          visit={s=>location.assign(destination("/properties/"+s.id))} filters={filters} update={update}
          arrival={arrival} departure={departure} clearDates={()=>{arrive("");leave("");update({})}}
          category={category} categories={categories} chooseCategory={i=>location.assign(destination("/search",i,true))}
          checking={checking} error={error} retry={()=>tryAgain(n=>n+1)} chooseCity={name=>{search(name);update({area:undefined,map:true})}}/>}
        {tab !==1 && tab <= 2 &&
          (checking ? (
            <p>در حال بررسی ظرفیت…</p>
          ) : error ? (
            <p role="alert">{error}</p>
          ) : list.length ? (
            <div className="cards">
              {list.map((s) => (
                <article key={s.id} className="panel listing">
                  <GuestCover stay={s} read={read} demo={demo} visit={()=>location.assign(destination("/properties/"+s.id))}/>
                  <button
                    className="heart"
                    aria-label="ذخیره اقامتگاه"
                    aria-pressed={saved.includes(s.id)}
                    onClick={() => favorite(s)}
                  >
                    <icons.Heart fill={saved.includes(s.id) ? "#e54c54" : "white"} />
                  </button>
                  <div className="stack">
                    <h3>{s.title}</h3>
                    {comparison.button(s)}
                    <StayRating stay={s}/>
                    <span>
                      <icons.MapPin />
                      {[s.province,s.city,s.district].filter(Boolean).join("، ")}
                    </span>
                    <div className="row">
                      <span>
                        <icons.User />
                        {fa(s.capacity)} مهمان
                      </span>
                      <span>
                        <icons.House />
                        {s.kind}
                      </span>
                    </div>
                    <div className="row">
                      <b>
                        {duration > 0 ? <>{money(quote(data,s,arrival,departure))} <small>برای {fa(duration)} شب</small></> : <>{money(s.rateIrr)} <small>هر شب</small></>}
                      </b>
                      <button
                        className="primary"
                        onClick={() => {
                          location.assign(destination("/properties/" + s.id));
                        }}
                      >
                        مشاهده و رزرو
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            !tab && !data.stays.length ? <p role="status">هنوز اقامتگاهی منتشر نشده است.</p> : <Empty />
          ))}
        {(tab===3||(tab===4&&!params.ticketId))&&<button onClick={()=>go(5)}>ثبت و پیگیری اختلاف با مالک</button>}
        {tab===5&&<DisputePanel data={data} read={read} run={run} details={params.view==="details"}/>}
        {tab===6 && <BookingChat key={data.me.id} host={false} read={read} bookings={data.bookings}/>}
        {tab===11&&<TripPlanner key={data.me.id} data={data} read={read} demo={demo} inputs={inputs} arrival={arrival} departure={departure} guests={guests} destination={q}
          restore={(a,d,g)=>{arrive(a);leave(d);count(g)}}/>}
        {tab===10&&<Loyalty demo={demo} read={read} key={data.me.id}/>}
        {tab===9&&<PriceAlerts guest={data.me.id} read={read} key={data.me.id}/>}
        {tab===2&&<a href="/account/price-alerts" className="link">هشدارهای کاهش قیمت</a>}
        {tab===8&&<ReviewPanel key={data.me.id} data={data} read={read} run={run} guestPage bookingId={query.get("booking")?.toLowerCase()}/>}
        {tab === 3 && (
          <>
            <button className="primary" onClick={() => go(1)}>
              رزرو یک اقامتگاه دیگر
            </button>
            {!params.bookingId&&<a className="link" href="/trip-planner">برنامه‌ریزی سفر جدید و برنامه‌های من</a>}
            {!params.bookingId&&<a href="/account/loyalty" className="link">باشگاه مسافران و پاداش‌های من</a>}
            {!params.bookingId&&<TripConversations key={data.me.id} read={read}/>}
            {!params.bookingId&&<ReviewPanel key={data.me.id} data={data} read={read} run={run}/>}
            <Reservations read={read} bookingId={params.bookingId} data={data} run={run} />
          </>
        )}
        {tab === 4 && <Support data={data} run={run} read={read} ticketId={params.ticketId}/>}
      </section>
      {tab<=2&&!stay&&<Tray selection={comparison} href={destination("/compare")}/>}
      {stay && (
        <Modal
          title={["جزئیات اقامتگاه", "تأیید و ثبت درخواست", "درخواست رزرو ثبت شد"][step]}
          close={() => go(fromCompare?7:1)}
        >
          <GuestGallery key={stay.id+stay.version} stay={stay} read={read} demo={demo}/>
          <h2>{stay.title}</h2>
          <p>
            {[stay.province,stay.city,stay.district].filter(Boolean).join("، ")} · حداکثر {fa(stay.capacity)} نفر
          </p>
          {step === 1 && (
            <p>
              {arrival && date(arrival)} تا {date(departure)} · {fa(guests)} نفر
            </p>
          )}
          {receipt ? <RecordedCosts booking={receipt} read={read}/> :
            <PricePanel costs={costs} arrival={arrival} departure={departure} guests={guests}/>}
          {step<2&&costs.enabled&&<ClubCode read={read} apply={costs.recalculate} amount={bill?.grossIrr}/>}
          <GuestConditions read={read} stay={stay} booking={receipt} arrival={arrival>=data.today?arrival:undefined} total={bill?.totalIrr}/>
          {step < 2 ? (
            <>
              {(blockedStay || error || guests > stay.capacity) && (
                <p className="danger">
                  {error || (blockedStay ? "این بازه برای تعداد مهمان انتخابی در دسترس نیست" : "تعداد مسافر بیش از ظرفیت است")}
                </p>
              )}
              {step === 1 && (
                <>
                  <p>درخواست برای تأیید مالک ارسال می‌شود. در این مرحله وجهی دریافت نمی‌شود.</p>
                  <button onClick={() => location.replace(destination("/properties/" + stay.id))}>
                    ویرایش تاریخ
                  </button>
                </>
              )}
              <button
                className="primary"
                disabled={
                  !bill ||
                  duration <= 0 ||
                  duration > 90 ||
                  checking ||
                  !!blockedStay ||
                  !!error ||
                  guests > stay.capacity
                }
                onClick={async () => {
                    await run(
                      "bookings",
                      {
                        stayId: stay.id,
                        version: stay.version,
                        arrival,
                        departure,
                        guests,
                        expectedIrr: bill?.totalIrr,
                        expectedGrossIrr: bill?.grossIrr,
                        discountCode: costs.applied || null,
                      },
                      "POST",
                      (id) => {costs.forget();location.replace("/booking/success/" + id)},
                      costs.fail,
                    );
                }}
              >
                ثبت درخواست رزرو
              </button>
            </>
          ) : (
            <>
              <p>
                {receipt?.status === "requested"
                  ? "در انتظار تأیید مالک"
                  : receipt?.status === "confirmed"
                    ? "تأیید شده"
                    : "لغو شده"}
              </p>
              {receipt&&<a className="link" href={"/payment/"+receipt.id}>پیگیری پرداخت و رسید</a>}
              <button className="primary" onClick={() => go(1)}>
                رزرو جای دیگر در همین بازه
              </button>
              <button onClick={() => go(3)}>مشاهده سفرهای من</button>
            </>
          )}
        </Modal>
      )}
      {calendar && (
        <Modal title={"انتخاب تاریخ " + calendar} close={() => show("")}>
          <Calendar
            min={calendar === "ورود" ? data.today : shift(arrival || data.today, 1)}
            pick={(d) => {
              update({});
              if (calendar === "ورود") {
                arrive(d);
                if (d >= departure) leave("");
              } else {
                leave(d);
                if (!arrival) arrive(data.today);
              }
              show("");
            }}
          />
        </Modal>
      )}
    </main>
  );
}

type Route = { section: (typeof paths)[number]; params: Record<string, string>; step: number };
export default function Portal(route: Route) {
  const browse = !route.step && !route.params.receipt && ["/","/search","/compare","/account/favorites"].includes(route.section);
  return <Session role="guest" browse={browse ? <Visitor {...route}/> : undefined}>{(p) => <Guest key={p.data.me.id} {...p} {...route} />}</Session>;
}

function loginUrl(path:string) {
  return "/auth/login?returnTo=" + encodeURIComponent(path);
}
const publicGet = client(process.env.NODE_ENV === "production" ? "/internal" :
  (process.env.NEXT_PUBLIC_JAMAN_API ?? "http://localhost:4000"), "");
const publicRead: Props["read"] = (path, body) => {
  if (path === "bookings/quote") {
    const {stayId, arrival, departure, guests} = body as {stayId:string; arrival:string; departure:string; guests:number};
    return publicGet("catalog/estimate?" + new URLSearchParams({stayId,arrival,departure,guests:String(guests)}));
  }
  if (path.startsWith("content?")) return publicGet(path);
  return publicGet("catalog/" + path.replace(/^guest\/conditions\?/, "conditions?"));
};
function Visitor(route:Route) {
  const [data,setData] = useState<Workspace>();
  const [failed,fail] = useState(false);
  useEffect(()=>{
    let active=true;
    publicGet<Pick<Workspace,"today"|"stays"|"dailyRates"|"seasonRates"|"amenities">>("catalog").then(c=>{
      if(!active)return;
      if(!Array.isArray(c?.stays))throw Error();
      let favorites:string[]=[];
      try {
        const ids = JSON.parse(sessionStorage.getItem("jaman.visitor.favorites") || "[]");
        if(Array.isArray(ids)) favorites=c.stays.filter(s=>ids.includes(s.id)).map(s=>s.id);
      } catch {}
      setData({...c,me:{id:"",name:"",role:"guest"},people:[],bookings:[],tickets:[],favorites,notifications:[]});
    }).catch(()=>{if(active)fail(true)});
    return ()=>{active=false};
  },[]);
  if (failed) return <main className="guest"><section className="catalog stack" role="alert">
    دریافت فهرست اقامتگاه‌ها ممکن نشد.<button onClick={()=>location.reload()}>تلاش دوباره</button></section></main>;
  if(!data)return <main className="guest" role="status">در حال دریافت اقامتگاه‌ها…</main>;
  return <Guest {...route} data={data} read={publicRead} demo={false}
    unavailable={(arrival,departure,guests=1)=>publicRead<string[]>("unavailable?"+new URLSearchParams({arrival,departure,guests:String(guests)}))}
    refresh={()=>location.reload()} logout={()=>location.assign("/")}
    run={async path=>{
      const saved = /^favorites\/([\da-f-]+)\?saved=(true|false)$/i.exec(path);
      if (!saved) return false;
      const favorites = data.favorites.filter(id=>id!==saved[1]);
      if(saved[2]==="true") favorites.push(saved[1]);
      setData({...data,favorites});
      try {sessionStorage.setItem("jaman.visitor.favorites",JSON.stringify(favorites))} catch {}
      return true;
    }}/>;
}
