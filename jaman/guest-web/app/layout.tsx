import "../../../Web/base.css";
import type { ReactNode } from "react";

export const metadata = { title: "جامان | مسافر", robots: { index: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
