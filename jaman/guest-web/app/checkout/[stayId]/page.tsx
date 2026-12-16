import Portal from "../../Portal";

export default async function Page({ params }: { params: Promise<{ stayId: string }> }) {
  return <Portal section="/search" params={await params} step={1} />;
}
