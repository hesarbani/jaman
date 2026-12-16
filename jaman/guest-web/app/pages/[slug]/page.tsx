import { Story, storyMeta } from "../../blog/public";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) {
  return storyMeta("page", (await params).slug);
}
export default async function Page({ params }: Props) {
  return <Story kind="page" slug={(await params).slug} />;
}
