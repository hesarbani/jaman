import Portal from "../../Portal";
export default function Page() {
  return <Portal section="/admin/amenities" params={{ view: "list" }} step={0} />;
}
