import Portal from "../../../../Portal";
export default function Page() {
  return <Portal section="/admin/finance/refunds" params={{ view: "details" }} step={0} />;
}
