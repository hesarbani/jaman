import Portal from "../../../Portal";
export default function Page() {
  return <Portal section="/finance/wallets" params={{ view: "statement" }} step={0} />;
}
