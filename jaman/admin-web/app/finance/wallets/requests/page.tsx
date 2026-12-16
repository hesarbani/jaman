import Portal from "../../../Portal";
export default function Page() {
  return <Portal section="/finance/wallets" params={{ view: "requests" }} step={0} />;
}
