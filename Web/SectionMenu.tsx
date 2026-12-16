"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight, Menu, X, type LucideIcon } from "lucide-react";
import "./section-menu.css";

export type MenuLink = { label: string; icon: LucideIcon; href: string; current?: boolean };
export type MenuGroup = { label: string; icon: LucideIcon; links: MenuLink[] };
export type MenuItem = MenuLink | MenuGroup;

export function SectionMenu({
  items,
  label,
  compact = false,
  expand,
}: {
  items: MenuItem[];
  label: string;
  compact?: boolean;
  expand?: () => void;
}) {
  const prefix = useId();
  const active = items.find((item) => "links" in item && item.links.some((l) => l.current))?.label;
  const [open, setOpen] = useState(active);
  const renderLink = ({ label, icon: Icon, href, current }: MenuLink) => (
    <a
      className="jm-link"
      key={href}
      href={href}
      aria-label={label}
      title={compact ? label : undefined}
      aria-current={current ? "page" : undefined}
    >
      <Icon />
      <span>{label}</span>
    </a>
  );
  return (
    <div className="jm-tree" role="navigation" aria-label={label}>
      {items.map((item, i) => {
        if (!("links" in item)) return renderLink(item);
        if (!item.links.length) return null;
        const expanded = !compact && open === item.label,
          id = prefix + "-" + i,
          Icon = item.icon;
        return (
          <div
            key={item.label}
            className="jm-group"
            data-current={active === item.label}
            onKeyDown={(e) => {
              if (e.key === "Escape" && expanded) {
                e.preventDefault();
                e.stopPropagation();
                setOpen(undefined);
                e.currentTarget.querySelector("button")?.focus();
              }
            }}
          >
            <button
              type="button"
              className="jm-parent"
              aria-label={item.label}
              aria-controls={id}
              aria-expanded={expanded}
              title={compact ? item.label : undefined}
              onClick={() => {
                if (compact) expand?.();
                setOpen(expanded ? undefined : item.label);
              }}
            >
              <Icon />
              <span>{item.label}</span>
              <ChevronDown className="jm-arrow" />
            </button>
            <div id={id} className="jm-children" hidden={!expanded}>
              {item.links.map(renderLink)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function MenuDrawer({
  title,
  close,
  children,
  dark = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  dark?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const previous = document.body.style.overflow;
    el.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      el.close();
      document.body.style.overflow = previous;
    };
  }, []);
  return createPortal(
    <dialog
      className={"jm-drawer " + (dark ? "jm-dark" : "")}
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="jm-sheet">
        <div className="jm-head">
          <strong>{title}</strong>
          <button type="button" aria-label="بستن فهرست" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}

export function MenuButton({ open, show }: { open: boolean; show: () => void }) {
  return (
    <button
      type="button"
      className="mobileMenu"
      aria-label="فهرست"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={show}
    >
      <Menu />
    </button>
  );
}

export function PanelNavigation({
  title,
  brand,
  items,
  open,
  close,
  children,
  profile,
}: {
  title: string;
  brand: ReactNode;
  items: MenuItem[];
  open: boolean;
  close: () => void;
  children?: ReactNode;
  profile?: ReactNode;
}) {
  const [compact, shrink] = useState(false);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const wide = window.matchMedia("(min-width:851px)");
    function resize() {
      if (wide.matches) closeRef.current();
    }
    wide.addEventListener("change", resize);
    return () => wide.removeEventListener("change", resize);
  }, []);
  return (
    <>
      <aside className={"jm-rail jm-dark" + (compact ? " jm-mini" : "")}>
        {brand}
        {profile}
        <SectionMenu items={items} label={title} compact={compact} expand={() => shrink(false)} />
        {children}
        <button
          type="button"
          className="jm-shrink"
          aria-label="تغییر عرض منو"
          title={compact ? "باز کردن منو" : "جمع کردن منو"}
          onClick={() => shrink(!compact)}
        >
          {compact ? <ChevronLeft /> : <ChevronRight />}
          <span>جمع کردن منو</span>
        </button>
      </aside>
      {open && (
        <MenuDrawer title={title} close={close} dark>
          <SectionMenu items={items} label={title} />
          {children}
        </MenuDrawer>
      )}
    </>
  );
}
