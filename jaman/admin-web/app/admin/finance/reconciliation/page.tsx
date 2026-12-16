import Portal from "../../../Portal";
export default function Page() {
  return <Portal section="/admin/finance/reconciliation" params={{ view: "list" }} step={0} />;
}
