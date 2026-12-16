import { Story, storyMeta } from "../public";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) {
  return storyMeta("post", (await params).slug);
}
export default async function Page({ params }: Props) {
  return <Story kind="post" slug={(await params).slug} />;
}
