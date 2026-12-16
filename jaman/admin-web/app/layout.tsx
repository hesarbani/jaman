import "../../../Web/base.css";
import type { ReactNode } from "react";

export const metadata = { title: "جامان | مدیر", robots: { index: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
