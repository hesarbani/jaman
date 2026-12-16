import Portal from "../../../../Portal";
export default function Page() {
  return <Portal section="/admin/finance/payouts" params={{ view: "details" }} step={0} />;
}
