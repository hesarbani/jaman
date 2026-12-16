import Portal from "../../../Portal";

export default async function Page({ params }: { params: Promise<{ receipt: string }> }) {
  return <Portal section="/search" params={await params} step={2} />;
}
