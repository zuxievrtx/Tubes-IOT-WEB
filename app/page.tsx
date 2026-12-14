import NafasLariApp from "@/components/NafasLariApp";
import { loadDataset } from "@/lib/loadDataset";

export default async function Page() {
  const dataset = await loadDataset();
  return <NafasLariApp dataset={dataset} />;
}
