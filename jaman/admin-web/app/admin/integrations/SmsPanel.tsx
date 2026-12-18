"use client";
import {useEffect,useState} from "react";
import type {Props} from "../../../../../Web/ui";
import styles from "./sms.module.css";

type Item={code:string;name:string;text:string;tokens:string;audience:string;live:boolean;enabled:boolean};
type Settings={revision:number;operatorId:string|null;hasOverride:boolean;canSubscribe:boolean;largePayout:boolean;
  provider:boolean;emergency:boolean;items:Item[];updatedBy:string;totals:{status:string;count:number}[]};
const states:Record<string,string>={pending:"در صف",processing:"در حال ارسال",accepted:"پذیرفته‌شده توسط سرویس",failed:"ناموفق",skipped:"ارسال‌نشده"};
const login="VerificationSms";
const defaultName=(code:string)=>code===login ? login : "jaman"+code;

export default function SmsPanel({data,read,demo}:Pick<Props,"data"|"read"|"demo">){
  const [settings,set]=useState<Settings>(),[key,setKey]=useState(""),[reset,resetKey]=useState(false);
  const [q,search]=useState(""),[role,filter]=useState(""),[status,show]=useState("");
  const [message,tell]=useState(""),[busy,saving]=useState(false);
  useEffect(()=>{
    let current=true;
    read<Settings>("admin/sms").then(r=>{if(current)set(r)},()=>{if(current)tell("دریافت تنظیمات ممکن نشد. دسترسی و نسخه سرور را بررسی کنید.")});
    return ()=>{current=false};
  },[read]);
  if(!settings)return <p role="status">{message||"دریافت تنظیمات پیامک…"}</p>;
  const s=settings;
  const can=(permission:string)=>data.me.permissions?.includes("integrations."+permission);
  const locked=busy||demo||!s.provider||s.emergency||!can("manage");
  const items=s.items.filter(i=>(!role||role===i.audience)&&(!status||status===(!i.live?"planned":i.enabled?"on":"off"))&&
    (i.name+" "+i.code+" "+i.text).toLowerCase().includes(q.trim().toLowerCase()));
  function edit(i:Item,patch:Partial<Item>){
    tell("");set({...s,items:s.items.map(row=>row.code===i.code?{...row,...patch}:row)});
  }
  async function save(){
    const names=Object.fromEntries(s.items.map(i=>[i.code,i.name]));
    const all=Object.values(names);
    if(s.items.some(i=>!(i.code===login && i.name===login) && !/^jaman[A-Za-z0-9]{1,75}$/.test(i.name))||
       new Set(all.map(n=>n.toLowerCase())).size!==all.length)
      return tell("نام‌ها باید یکتا باشند و پس از jaman فقط حروف انگلیسی و عدد داشته باشند. فقط الگوی ورود می‌تواند نام VerificationSms داشته باشد.");
    if(names[login]==="jamanVerificationSms")return tell("برای کد ورود از نام تأییدشدهٔ VerificationSms استفاده کنید.");
    if(!window.confirm("الگوی ورود تأیید شده است؟ کلید یا نام اشتباه می‌تواند ورود هر سه پنل را متوقف کند."))return;
    saving(true);tell("");
    try{
      const updated=await read<Settings>("admin/sms",{revision:s.revision,names,operatorId:s.operatorId,
        enabled:s.items.filter(i=>i.live&&i.enabled&&i.code!==login).map(i=>i.code),key:key.trim()||null,resetKey:reset},"PUT");
      set(updated);resetKey(false);tell("تنظیمات ذخیره شد.");
    }catch(error){tell(error instanceof Error?error.message:"ذخیره انجام نشد. دوباره وارد پنل شوید.")}
    finally{saving(false);setKey("")}
  }
  return <section className={styles.panel} dir="rtl">
    <a href="/admin/integrations">بازگشت به سرویس‌های خارجی</a>
    <h2>پیامک کاوه‌نگار</h2>
    <p>{s.emergency?"حالت بازیابی سرور فعال است":!s.provider?"کاوه‌نگار در سرور تنظیم نشده است":s.hasOverride?"کلید رمزگذاری‌شده پنل فعال است":"کلید تنظیمات سرور فعال است"}
    {s.updatedBy&&" · آخرین تغییر توسط "+s.updatedBy}</p>
    <div className={styles.bar}>{s.totals.map(t=><span key={t.status}>{states[t.status]||t.status}‌ {t.count.toLocaleString("fa")}</span>)}</div>
    <fieldset disabled={locked}>
      {can("rotate")&&<div className={styles.bar}>
        <label>کلید جدید API <input type="password" dir="ltr" autoComplete="new-password" value={key} disabled={reset}
          placeholder="خالی بماند تا تغییر نکند" onChange={e=>setKey(e.target.value)}/></label>
        {s.hasOverride&&<label><input type="checkbox" checked={reset} onChange={e=>{resetKey(e.target.checked);setKey("")}}/> بازگشت به کلید سرور</label>}
      </div>}
      <label>گیرنده هشدارهای عملیاتی <select value={s.operatorId||""} onChange={e=>set({...s,operatorId:e.target.value||null})}>
        <option value="">بدون گیرنده</option>
        {s.operatorId&&s.operatorId!==data.me.id&&<option value={s.operatorId}>{s.operatorId}</option>}
        {s.canSubscribe&&<option value={data.me.id}>شماره تأییدشده من</option>}
      </select></label>
    </fieldset>
    <p>نام را عیناً در کاوه‌نگار ثبت کنید و پس از تأیید، ارسال را فعال کنید. «آماده ثبت» یعنی رویداد ارسال هنوز متصل نیست. ترتیب متغیرها مطابق متن است.</p>
    {!s.largePayout&&<p>هشدار تسویه کلان به تنظیم آستانه ریالی در سرور نیاز دارد.</p>}
    <div className={styles.bar}>
      <input type="search" placeholder="جستجوی نام یا متن" aria-label="جستجوی الگو" value={q} onChange={e=>search(e.target.value)}/>
      <select aria-label="مخاطب" value={role} onChange={e=>filter(e.target.value)}><option value="">همه مخاطبان</option>
        {Array.from(new Set(s.items.map(i=>i.audience))).map(a=><option key={a}>{a}</option>)}</select>
      <select aria-label="وضعیت" value={status} onChange={e=>show(e.target.value)}><option value="">همه وضعیت‌ها</option>
        <option value="on">فعال</option><option value="off">غیرفعال</option><option value="planned">آماده ثبت</option></select>
      <span>{items.length.toLocaleString("fa")} الگو</span>
      <button disabled={locked} onClick={save}>{busy?"ذخیره…":"ذخیره تغییرات"}</button>
    </div>
    <strong role="status">{message}</strong>
    <div className={styles.scroll}>
      <table><thead><tr><th>مخاطب</th><th>نام الگو</th><th>متن و متغیرها</th><th>ارسال</th></tr></thead>
      <tbody>{items.map(i=><tr key={i.code}><td>{i.audience}</td><td>
        <input aria-label={i.code} dir="ltr" maxLength={80} disabled={locked} value={i.name} onChange={e=>edit(i,{name:e.target.value})}/>
        {i.name!==defaultName(i.code)&&<button disabled={locked} onClick={()=>edit(i,{name:defaultName(i.code)})}>نام پیش‌فرض</button>}
      </td><td><div>{i.text}</div><small>{i.tokens}</small></td>
      <td>{!i.live?"آماده ثبت":i.code===login?"الزامی":<label><input type="checkbox" checked={i.enabled} disabled={locked||(i.code==="LargePayout"&&!s.largePayout&&!i.enabled)} onChange={e=>edit(i,{enabled:e.target.checked})}/> {i.enabled?"فعال":"غیرفعال"}</label>}</td></tr>)}</tbody></table>
      {!items.length&&<p>الگویی پیدا نشد.</p>}
    </div>
  </section>
}
