import GuestPayment from "../GuestPayment";
export const metadata = { title: "پرداخت و رسید رزرو | جامان", referrer: "no-referrer" as const };
export default async function Page({ params }: { params: Promise<{ bookingId: string }> }) {
  return <GuestPayment bookingId={(await params).bookingId} />;
}
