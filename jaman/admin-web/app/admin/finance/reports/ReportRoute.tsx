"use client";

import Portal from "../../../Portal";
import ReportPanel from "./ReportPanel";

export default function ReportRoute({ view }: { view: "overview" | "entries" | "owners" }) {
  return (
    <Portal section="/admin/finance/reports" params={{ view }} step={0} reportPanel={ReportPanel} />
  );
}
