import Portal from "../../../Portal";
export default function Page() {
  return <Portal section="/admin/blog" params={{ view: "editor" }} step={0} />;
}
