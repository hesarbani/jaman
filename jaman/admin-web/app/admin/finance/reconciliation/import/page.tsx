import Portal from "../../../../Portal";
export default function Page() {
  return <Portal section="/admin/finance/reconciliation" params={{ view: "import" }} step={0} />;
}
