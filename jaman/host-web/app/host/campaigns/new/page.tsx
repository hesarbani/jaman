import Portal from "../../../Portal";

export default function Page() {
  return <Portal section="/host/campaigns" params={{ view: "new" }} step={0} />;
}
