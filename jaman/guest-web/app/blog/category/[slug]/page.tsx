import { archive, type Search } from "../../public";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }>; searchParams: Search };
async function load(p: Props) {
  return archive("category", (await p.params).slug, p.searchParams);
}
export async function generateMetadata(p: Props) {
  return (await load(p)).meta;
}
export default async function Page(p: Props) {
  return (await load(p)).view;
}
