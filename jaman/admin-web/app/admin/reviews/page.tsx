import Portal from "../../Portal";
export default function Page() {
  return <Portal section="/admin/reviews" params={{ view: "list" }} step={0} />;
}
