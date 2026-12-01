"use client";
import { useParams } from "next/navigation";
import { PerformancePanel } from "@/features/performance/performance-panel";
import { PageHeader } from "@/features/shell/page-header";
import { useMe } from "@/features/shell/use-me";

export default function PerformancePage() {
  const { cid } = useParams<{ cid: string }>();
  const me = useMe();
  const conn = me.data?.connections.find((c) => c.id === cid);
  return (
    <>
      <PageHeader crumbs={[{ label: conn?.name ?? "…", href: `/c/${cid}` }, { label: "Performance" }]} />
      <PerformancePanel cid={cid} role={conn?.role ?? null} />
    </>
  );
}
