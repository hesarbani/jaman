import Portal from "../../../Portal";
export default function Page() {
  return <Portal section="/admin/blog" params={{ view: "categories" }} step={0} />;
}
