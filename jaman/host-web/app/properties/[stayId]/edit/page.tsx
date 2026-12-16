import Portal from "../../../Portal";

export default async function Page({ params }: { params: Promise<{ stayId: string }> }) {
  return <Portal section="/properties/new" params={await params} step={0} />;
}
