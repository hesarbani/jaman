"use client";

import { usePathname } from "next/navigation";
import { ArrowUp, ArrowUpLeft, Headphones, Mail, MapPin, Phone, Smartphone, Globe } from "lucide-react";
import { usePublished, type Block } from "../../../Web/SiteBlocks";
import origins from "../../../Web/portal-origins.json";
import css from "./footer.module.css";

type Entry = Block & {slot:string};
type Link = {title:string;link:string};
const groups: [string,string,Link[]][] = [
  ["footerTravel","رزرو اقامتگاه",[
    {title:"همه اقامتگاه‌ها",link:"/search"},
    {title:"مقایسه اقامتگاه‌ها",link:"/compare"},
    {title:"علاقه‌مندی‌ها",link:"/account/favorites"},
    {title:"پیگیری و لغو رزرو",link:"/account/bookings"},
  ]],
  ["footerHelp","خدمات مسافران",[
    {title:"راهنما و پشتیبانی",link:"/support"},
    {title:"گفتگو با میزبان",link:"/account/messages"},
    {title:"هشدار کاهش قیمت",link:"/account/price-alerts"},
    {title:"باشگاه مسافران",link:"/account/loyalty"},
  ]],
  ["footerAbout","با جامان",[
    {title:"مجله سفر",link:"/blog"},
    {title:"برنامه‌ریز سفر",link:"/trip-planner"},
    {title:"میزبان شوید",link:origins.host+"/host/register"},
    {title:"پنل مالکان",link:origins.host},
  ]],
];
const suggestions=["کلبه جنگلی","ویلا ساحلی","خانه روستایی","سوئیت و آپارتمان","بوم‌گردی","اقامتگاه اقتصادی","ویلای لوکس"]
  .map((title,i)=>({title,link:"/search?category="+[2,4,3,1,6,0,7][i]}));
const endpoint = process.env.NODE_ENV==="production"?"/internal":process.env.NEXT_PUBLIC_JAMAN_API||"http://localhost:4000";
async function read<T>(path:string):Promise<T>{
  const response=await fetch(endpoint+"/api/v1/"+path,{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(6000)});
  if(!response.ok)throw Error();
  const result=await response.json();
  if(!Array.isArray(result))throw Error();
  return result as T;
}

function safe(slot:string,link:string){
  if(/[\s\\]/.test(link))return false;
  if(slot==="footerApp"||slot==="footerSocial")return /^https:\/\/[a-z\d.-]+\.[a-z]+(?:[/?#]|$)/i.test(link);
  if(slot==="footerContact")return /^(tel:\+?[0-9]{5,15}|mailto:[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})$/.test(link);
  return /^\/(?!\/)/.test(link);
}

export default function Footer(){
  const path=usePathname();
  if(!/^\/(?:search|compare|support|trip-planner|account\/favorites|properties\/[^/]+|(?:pages|blog)(?:\/.*)?)?$/.test(path))return null;
  return <PublicFooter key={path} property={path.startsWith("/properties/")}/>;
}

function PublicFooter({property}:{property:boolean}){
  const blocks=usePublished("footer",read) as Entry[];
  const intro=blocks.find(b=>b.slot==="footerIntro");
  function links(slot:string,fallback:Link[]=[]){
    const custom=blocks.flatMap(b=>b.slot===slot&&b.link&&safe(slot,b.link)?[{title:b.title,link:b.link}]:[]);
    return custom.length?custom:fallback;
  }
  const apps=links("footerApp"),social=links("footerSocial"),contacts=links("footerContact");
  return <footer className={css.footer} data-property={property}>
    <div className={css.intro}>
      <div className={css.wrap}>
        <div className={css.copy}>
          <h2>{intro?.title||"اجاره ویلا و اقامتگاه در سراسر ایران با جامان"}</h2>
          <p>{intro?.body||"از کلبه‌های جنگلی شمال تا خانه‌های بوم‌گردی جنوب، اقامتگاه‌ها را بر اساس مقصد، تاریخ سفر و تعداد مهمان‌ها پیدا کنید. عکس‌ها، امکانات، قیمت هر شب و نظر مسافران را کنار هم ببینید و پیش از رزرو، قوانین اقامت و لغو را بخوانید."}</p>
        </div>
        <div className={css.explore}>
          <h3><MapPin size={18}/>پیشنهادهایی برای سفر بعدی</h3>
          <div className={css.chips}>{links("footerCity",suggestions).map(({title,link},i)=><a key={i} href={link}>{title}</a>)}</div>
        </div>
      </div>
    </div>
    <div className={css.wrap}>
      <div className={css.grid}>
        {groups.map(([slot,name,items])=><div key={slot} role="navigation" aria-label={name}>
          <h3>{name}</h3>
          {links(slot,items).map(({title,link},i)=><a className={css.item} key={i} href={link}>{title}</a>)}
        </div>)}
        <div className={css.brand}>
          <a className={css.logo} href="/"><img src="/icon.svg" width="38" height="38" alt=""/>جامان</a>
          <p>برای انتخاب اقامتگاه یا پیگیری رزرو کمک می‌خواهید؟</p>
          <a className={css.support} href="/support"><Headphones size={18}/>ارتباط با پشتیبانی<ArrowUpLeft size={16}/></a>
          {contacts.map(({title,link},i)=><a className={css.contact} key={i} href={link}>{link.startsWith("tel:")?<Phone size={15}/>:<Mail size={15}/>}<bdi>{title}</bdi></a>)}
          {!!social.length&&<div className={css.chips}>{social.map(({title,link},i)=><a href={link} key={i} target="_blank" rel="noopener noreferrer"><Globe size={15}/>{title}</a>)}</div>}
        </div>
      </div>
      {!!apps.length&&<div className={css.apps}>
        <h3><Smartphone size={24}/>دانلود اپلیکیشن جامان</h3>
        <div className={css.chips}>{apps.map(({title,link},i)=><a key={i} href={link} target="_blank" rel="noopener noreferrer">{title}<ArrowUpLeft size={17}/></a>)}</div>
      </div>}
      <div className={css.bottom}>
        <span>تمام حقوق این وب‌سایت برای جامان محفوظ است.</span>
        <button type="button" onClick={()=>{window.scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});document.querySelector<HTMLElement>("main a, main button")?.focus({preventScroll:true})}}>بازگشت به بالا <ArrowUp size={17}/></button>
      </div>
    </div>
  </footer>;
}
