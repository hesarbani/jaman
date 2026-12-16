import Portal from "../../../Portal";

export default function Page() {
  return <Portal section="/host/campaigns" params={{ view: "edit" }} step={0} />;
}
