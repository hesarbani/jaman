import Portal from "../../Portal";
export default function Page() {
  return <Portal section="/admin/locations" params={{ view: "tree" }} step={0} />;
}
