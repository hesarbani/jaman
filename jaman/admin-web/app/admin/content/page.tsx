import Portal from "../../Portal";
export default function Page() {
  return <Portal section="/admin/content" params={{ view: "list" }} step={0} />;
}
