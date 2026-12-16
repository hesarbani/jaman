import Portal from "../../../Portal";

export default async function Page({ params }: { params: Promise<{ ticketId: string }> }) {
  return <Portal section="/support" params={await params} step={0} />;
}
