import Portal from "../../Portal";

export const metadata = { title: "جزئیات کاربر | مدیریت جامان" };
export default async function AdminUserDetailsPage({ params }: { params: Promise<{ userId: string }> }) {
  return <Portal section="/users" params={await params} step={0} />;
}
