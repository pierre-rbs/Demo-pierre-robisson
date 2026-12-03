import { requireSection } from "@/lib/forneria/section-gate";
import { NewsClient } from "@/components/forneria/dashboard/NewsClient";
import { getAllNews } from "@/lib/forneria/queries";

export default async function DashNewsPage() {
  const { config } = await requireSection("actualites");
  const news = await getAllNews(config.id);
  return <NewsClient config={config} news={news} />;
}
