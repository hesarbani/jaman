"use client";
import { useEffect, useState } from "react";
import type { Props } from "./ui";
import { fa } from "../Shared/stays";
import "./site-blocks.css";

export type Block = {
  id?: string;
  kind: string;
  title: string;
  body: string;
  alt?: string | null;
  image?: string | null;
  label?: string | null;
  link?: string | null;
};
export function usePublished(slot: string, read: Props["read"]) {
  const [items, set] = useState<Block[]>([]);
  useEffect(() => {
    if (!slot) return;
    let live = true;
    const load = () =>
      read<Block[]>("content?slot=" + slot)
        .then((r) => {
          if (live) set(r);
        })
        .catch(() => {
          if (live) set([]);
        });
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 60000);
    const focus = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", focus);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [slot]);
  return items;
}
export function BlockView({
  item,
  full = false,
  preview = false,
}: {
  item: Block;
  full?: boolean;
  preview?: boolean;
}) {
  const { kind, title, body, image, alt, link, label, id } = item;
  const article = kind === "article" && !full;
  const url = article ? "/pages?id=" + id : link;
  const action = article ? "ادامه مطلب" : label;
  const content = (
    <>
      {image && <img alt={alt || ""} src={"data:image/jpeg;base64," + image} />}
      <div className="sc-copy">
        {kind !== "faq" && <strong>{title}</strong>}
        {body && <p>{article ? body.slice(0, 200) : body}</p>}
        {action &&
          (preview ? (
            <span className="sc-link">{action}</span>
          ) : (
            url && (
              <a className="sc-link" href={url}>
                {action}
              </a>
            )
          ))}
      </div>
    </>
  );
  if (kind === "faq")
    return (
      <details className="sc-block sc-faq">
        <summary>{title}</summary>
        {content}
      </details>
    );
  return <article className={"sc-block sc-" + kind + (full ? " sc-full" : "")}>{content}</article>;
}
export function HeroCopy({
  items,
  index,
  select,
}: {
  items: Block[];
  index: number;
  select: (i: number) => void;
}) {
  const item = items[index] || items[0];
  return (
    <section className="pitch sc-pitch">
      <h1>{item.title}</h1>
      {item.body && <p>{item.body}</p>}
      {item.link && (
        <a className="sc-link" href={item.link}>
          {item.label}
        </a>
      )}
      {items.length > 1 && (
        <div>
          {items.map((b, i) => (
            <button
              key={b.id}
              aria-pressed={i === index}
              aria-label={"بنر " + fa(i + 1)}
              onClick={() => select(i)}
            >
              {fa(i + 1)}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
