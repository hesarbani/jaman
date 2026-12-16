import Portal from "../../Portal";
export default function Page() {
  return <Portal section="/admin/pages" params={{ view: "list" }} step={0} />;
}
