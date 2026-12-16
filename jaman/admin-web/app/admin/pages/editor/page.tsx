import Portal from "../../../Portal";
export default function Page() {
  return <Portal section="/admin/pages" params={{ view: "editor" }} step={0} />;
}
