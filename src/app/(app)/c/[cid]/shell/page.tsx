"use client";
import { useParams } from "next/navigation";
import { ShellConsole } from "@/features/console/shell-console";
import { PageHeader } from "@/features/shell/page-header";
import { useMe } from "@/features/shell/use-me";

export default function ShellPage() {
  const { cid } = useParams<{ cid: string }>();
  const me = useMe();
  const conn = me.data?.connections.find((c) => c.id === cid);
  return (
    <>
      <PageHeader crumbs={[{ label: conn?.name ?? "…", href: `/c/${cid}` }, { label: "Shell" }]} />
      <ShellConsole cid={cid} />
    </>
  );
}
