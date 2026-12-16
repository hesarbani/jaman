import Portal from "../../Portal";
export default function Page() {
  return <Portal section="/admin/notifications" params={{ view: "list" }} step={0} />;
}
