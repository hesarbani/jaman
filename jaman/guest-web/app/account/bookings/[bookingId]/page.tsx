import Portal from "../../../Portal";

export default async function Page({ params }: { params: Promise<{ bookingId: string }> }) {
  return <Portal section="/account/bookings" params={await params} step={0} />;
}
