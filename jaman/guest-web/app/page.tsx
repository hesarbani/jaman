import Portal from "./Portal";
import productionOrigins from "../../../Web/portal-origins.json";
import { BlockView, type Block } from "../../../Web/SiteBlocks";
import { archive } from "./blog/public";

export const dynamic = "force-dynamic";

async function read(path: string) {
  const api = process.env.JAMAN_API_ORIGIN ?? productionOrigins.api;
  try {
    const response = await fetch(api + "/api/v1/" + path, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
    });
    if (response.ok) return await response.json();
  } catch { return null; }
}

export default async function Page() {
  if (process.env.NODE_ENV === "production" && (await read("mode"))?.publicOnly === true) {
    const [blocks, magazine] = await Promise.all([read("content?slot=home"), archive("", "", Promise.resolve({}))]);
    return <>
      {Array.isArray(blocks) && blocks.length > 0 && <section className="journal">
        {blocks.map((item: Block) => <BlockView item={item} key={item.id} />)}
      </section>}
      {magazine.view}
    </>;
  }
  return <Portal section="/" params={{}} step={0} />;
}
