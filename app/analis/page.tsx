import type { Metadata } from "next";
import Dashboard from "@/components/Dashboard";
import { loadDataset } from "@/lib/loadDataset";

export const metadata: Metadata = { title: "Audit Data Sensor · NafasLari UNDIP" };

/** Technical analyst view: full telemetry, calibration audit and route graph. */
export default async function AnalystPage() {
  const dataset = await loadDataset();
  return <Dashboard dataset={dataset} />;
}
