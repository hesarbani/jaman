"use client";
import { useState } from "react";
import {
  Menu,
  House,
  Compass,
  Search,
  Columns2,
  CalendarDays,
  BookOpen,
  Heart,
  Star,
  Bell,
  Gift,
  MessageSquare,
  LifeBuoy,
  Scale,
  UserRound,
  ShieldCheck,
  Settings,
  LogOut,
  RefreshCw,
  Briefcase,
  TrendingDown,
  type LucideIcon,
} from "lucide-react";
import { MenuDrawer, SectionMenu, type MenuItem, type MenuLink } from "../../../Web/SectionMenu";

function guestItems(current: string, destination?: (url: string) => string): MenuItem[] {
  const link = (href: string, label: string, icon: LucideIcon): MenuLink => ({
    href: destination && ["/search", "/compare", "/trip-planner"].includes(href) ? destination(href) : href,
    label,
    icon,
    current: current === href,
  });
  return [
    link("/", "صفحه اصلی", House),
    {
      label: "برنامه‌ریزی سفر",
      icon: Compass,
      links: [
        link("/search", "اقامتگاه‌ها", Search),
        link("/compare", "مقایسه اقامتگاه‌ها", Columns2),
        link("/trip-planner", "برنامه‌ریز هوشمند سفر", CalendarDays),
        link("/blog", "مجله سفر", BookOpen),
      ],
    },
    {
      label: "سفرها و علاقه‌مندی‌ها",
      icon: Briefcase,
      links: [
        link("/account/bookings", "سفرهای من", CalendarDays),
        link("/account/favorites", "علاقه‌مندی‌ها", Heart),
        link("/account/price-alerts", "هشدارهای کاهش قیمت", TrendingDown),
        link("/account/reviews", "نظرها و امتیازهای من", Star),
        link("/account/loyalty", "باشگاه مسافران", Gift),
      ],
    },
    {
      label: "پیام‌ها و پشتیبانی",
      icon: MessageSquare,
      links: [
        link("/account/messages", "گفتگو با میزبان", MessageSquare),
        link("/account/notifications", "اعلان‌ها", Bell),
        link("/support", "راهنما و پشتیبانی", LifeBuoy),
        link("/account/disputes", "پیگیری اختلاف", Scale),
      ],
    },
    {
      label: "حساب کاربری",
      icon: UserRound,
      links: [
        link("/account/profile", "پروفایل و اطلاعات شخصی", UserRound),
        link("/account/verification", "احراز هویت و مدارک", ShieldCheck),
        link("/account/settings", "تنظیمات حساب", Settings),
      ],
    },
  ];
}
type Props = {
  current: string;
  destination?: (url: string) => string;
  logout?: () => void;
  refresh?: () => void;
};
export default function GuestMenu({ current, destination, logout, refresh }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="فهرست"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Menu />
      </button>
      {open && (
        <MenuDrawer title="فهرست جامان" close={() => setOpen(false)}>
          <SectionMenu items={guestItems(current, destination)} label="فهرست مسافر" />
          {refresh && (
            <button
              onClick={() => {
                setOpen(false);
                refresh();
              }}
            >
              <RefreshCw />
              به‌روزرسانی
            </button>
          )}
          {logout && (
            <button onClick={logout}>
              <LogOut />
              خروج
            </button>
          )}
        </MenuDrawer>
      )}
    </>
  );
}
export function GuestAccountMenu({ current, logout }: Required<Pick<Props, "current" | "logout">>) {
  return (
    <>
      <div className="gp-card gp-navigation">
        <SectionMenu items={guestItems(current)} label="حساب مسافر" />
        <button onClick={logout}>
          <LogOut /> خروج از حساب
        </button>
      </div>
      <div className="gp-mobile-nav">
        <GuestMenu current={current} logout={logout} />
        فهرست مسافر
      </div>
    </>
  );
}
