import Portal from "../../Portal";
export default function Page() {
  return <Portal section="/finance" params={{ view: "transactions" }} step={0} />;
}
