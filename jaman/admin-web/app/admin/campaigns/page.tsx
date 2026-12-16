import Portal from "../../Portal";
export default function Page() {
  return <Portal section="/admin/campaigns" params={{ view: "list" }} step={0} />;
}
