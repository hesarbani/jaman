"use client";

import {useEffect,useRef,useState} from "react";
import {Bell,ChevronLeft,Compass,Monitor,RefreshCw,Save,ShieldCheck,Smartphone,UserRound} from "lucide-react";
import type {Props} from "../../../../../Web/ui";
import {fa, type Workspace} from "../../../../../Shared/stays";
import "./settings.css";

type Travel=NonNullable<Workspace["travel"]>;
type Device={id:string;current:boolean;platform:string|null;clientName:string|null;lastSeenUtc:string|null;expiresUtc:string};
type Settings={travel:Travel;offers:boolean;sessions:Device[]};
const path="guest/settings";
const defaults={guests:2,style:"nature",pace:"full",personalize:true};
const stamp=(s:string)=>new Date(s.replace(/Z?$/,"Z")).toLocaleString("fa-IR",{timeZone:"Asia/Tehran",dateStyle:"medium",timeStyle:"short"});
const label=(s:string|null)=>s&&s!=="Other"?s:"نامشخص";
const title=(d:Device)=>label(d.clientName)+" · "+label(d.platform);

export default function AccountSettings({read,phoneVerified}:Pick<Props,"read">&{phoneVerified:boolean}){
  const [data,set]=useState<Settings>(),[draft,edit]=useState<Travel>();
  const [confirm,ask]=useState<{action:"others"|"revoke";device:Device}>();
  const [busy,lock]=useState(false),[error,fail]=useState(""),[message,tell]=useState(""),[tick,retry]=useState(0);
  const reader=useRef(read);
  useEffect(()=>{reader.current=read},[read]);
  useEffect(()=>{
    let live=true;
    fail("");tell("");lock(true);
    reader.current<Settings>(path).then(value=>{
      if(live){set(value);edit(value.travel);ask(undefined)}
    },e=>{if(live)fail(e.message)}).finally(()=>{if(live)lock(false)});
    return ()=>{live=false};
  },[tick]);
  const warning=error&&<div className="gs-warning" role="alert">{error}
    <button disabled={busy} onClick={()=>retry(tick+1)}>دریافت آخرین نسخه و کنار گذاشتن تغییرات</button></div>;
  if(!data||!draft)return <div className="gp-card">{warning||"در حال دریافت تنظیمات…"}</div>;
  const dirty=Object.keys(defaults).some(k=>draft[k as keyof Travel]!==data.travel[k as keyof Travel]);
  const others=data.sessions.filter(s=>!s.current);
  function patch(changes:Partial<Travel>){edit({...draft!,...changes});tell("")}
  async function change(action:"travel"|"offers"|"refresh"|"revoke"|"others",sessionId?:string){
    if(busy||!data)return;
    lock(true);fail("");tell("");
    try{
      if(action==="offers"){
        await read("notifications",{action:"preferences",offers:!data.offers},"PUT");
        set({...data,offers:!data.offers});tell("تنظیم اعلان پیشنهادها ذخیره شد.");
      }else{
        const result=action==="refresh"?await read<Settings>(path):
          await read<Settings>(path,action==="travel"?{action,travel:draft}:{action,sessionId},"PUT");
        if(action==="travel"){edit(result.travel);set(result);tell("ترجیحات سفر ذخیره شد.")}
        else {
          set({...data,sessions:result.sessions,offers:result.offers});
          tell(action==="refresh"?"فهرست نشست‌ها به‌روز شد.":"خروج از نشست‌های انتخابی انجام شد.");
        }
        ask(undefined);
      }
    }catch(e){fail(e instanceof Error?e.message:"ذخیره انجام نشد. دوباره تلاش کنید.")}
    finally{lock(false)}
  }
  return <div className="gs" aria-busy={busy}>
    {warning}
    {message&&<div className="gs-note" role="status">{message}</div>}
    <section className="gp-card">
      <h2><UserRound/> حساب و احراز هویت</h2>
      <div className="gs-row">
        <div><strong>{phoneVerified?"شماره همراه تأیید شده":"شماره همراه تأیید نشده"}</strong>
        <small>برای ورود از کد یک‌بارمصرف پیامکی استفاده کنید.</small></div>
        <a href="/account/profile/edit">ویرایش اطلاعات شخصی <ChevronLeft/></a>
      </div>
      <a href="/account/verification">وضعیت احراز هویت و مدارک <ChevronLeft/></a>
    </section>
    <section className="gp-card">
      <h2><Compass/> ترجیحات سفر</h2>
      <small>تعداد نفرات در جست‌وجو و دو گزینهٔ دیگر در برنامه‌ریز سفر به‌صورت پیش‌فرض انتخاب می‌شوند.</small>
      <div className="gs-fields">
        <label>تعداد مسافران<select name="guests" disabled={busy} value={draft.guests} onChange={e=>patch({guests:+e.target.value})}>
          {Array.from({length:100},(_,i)=><option key={i} value={i+1}>{fa(i+1)} نفر</option>)}</select></label>
        <label>سبک سفر<select name="style" disabled={busy} value={draft.style} onChange={e=>patch({style:e.target.value})}>
          <option value="nature">طبیعت‌گردی</option><option value="culture">فرهنگی</option><option value="family">خانوادگی</option></select></label>
        <label>ریتم سفر<select name="pace" disabled={busy} value={draft.pace} onChange={e=>patch({pace:e.target.value})}>
          <option value="full">پرگردش</option><option value="slow">آرام و استراحت</option></select></label>
      </div>
      <label className="gs-row"><span>شخصی‌سازی پیشنهادها<small>برنامه‌ریز سفر به اقامتگاه‌های مورد علاقه‌ام اولویت بدهد.</small></span>
        <input type="checkbox" role="switch" checked={draft.personalize} disabled={busy} onChange={e=>patch({personalize:e.target.checked})}/></label>
      <div className="gs-actions">
        <button className="gp-btn" disabled={!dirty||busy} onClick={()=>change("travel")}><Save/> ذخیره ترجیحات</button>
        {dirty&&<button disabled={busy} onClick={()=>edit(data.travel)}>انصراف</button>}
        <button disabled={busy} onClick={()=>patch(defaults)}>بازگشت به پیش‌فرض</button>
      </div>
    </section>
    <section className="gp-card">
      <h2><Bell/> اعلان‌ها</h2>
      <label className="gs-row"><span>پیشنهادها و تخفیف‌های جامان<small>تغییر این گزینه بلافاصله در صندوق اعلان‌ها اعمال می‌شود. پیام‌های رزرو و امنیت حساب همیشه فعال‌اند.</small></span>
      <input type="checkbox" role="switch" disabled={busy} checked={data.offers} onChange={()=>change("offers")}/></label>
      <div className="gs-actions"><a href="/account/price-alerts">مدیریت هشدارهای قیمت <ChevronLeft/></a><a href="/account/notifications">صندوق اعلان‌ها <ChevronLeft/></a></div>
    </section>
    <section className="gp-card">
      <div className="gs-actions"><h2><ShieldCheck/> نشست‌های فعال ({fa(data.sessions.length)})</h2>
        <button disabled={busy} onClick={()=>change("refresh")}><RefreshCw/> تازه‌سازی</button></div>
      <small>زمان‌ها به وقت تهران هستند. اگر دستگاهی را نمی‌شناسید، از آن خارج شوید.</small>
      {data.sessions.map(d=><div className="gs-row" key={d.id}>
        {["Android","iOS"].includes(d.platform??"")?<Smartphone/>:<Monitor/>}
        <div className="gs-device"><bdi>{title(d)}</bdi> {d.current&&<em>این نشست</em>}
          <small>{d.lastSeenUtc&&"آخرین فعالیت "+stamp(d.lastSeenUtc)+" • "}انقضا {stamp(d.expiresUtc)}</small></div>
        {!d.current&&<button className="gs-danger" disabled={busy} onClick={()=>ask({action:"revoke",device:d})}>خروج</button>}
      </div>)}
      {others.length>0&&<button className="gs-danger" disabled={busy} onClick={()=>ask({action:"others",device:others[0]})}>خروج از همهٔ نشست‌های دیگر</button>}
      {confirm&&<div className="gs-warning" role="alert">
        {confirm.action==="others"?"از همهٔ نشست‌ها به‌جز این نشست خارج می‌شوید.":"از نشست "+title(confirm.device)+" خارج می‌شوید."} برای دسترسی دوباره باید وارد حساب شوید.
        <div className="gs-actions"><button disabled={busy} className="gs-danger" onClick={()=>change(confirm.action,confirm.device.id)}>تأیید خروج</button>
          <button disabled={busy} onClick={()=>ask(undefined)}>انصراف از خروج</button></div></div>}
    </section>
  </div>
}
