import Portal from "../../Portal";

export default async function Page({ params }: { params: Promise<{ bookingId: string }> }) {
  return <Portal section="/reservations" params={await params} step={0} />;
}
