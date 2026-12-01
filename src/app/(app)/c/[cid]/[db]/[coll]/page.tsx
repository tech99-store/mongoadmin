"use client";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { enc } from "@/lib/api";
import { CollectionView, parseTab } from "@/features/collection/collection-view";

export default function CollectionPage() {
  const p = useParams<{ cid: string; db: string; coll: string }>();
  const db = decodeURIComponent(p.db);
  const coll = decodeURIComponent(p.coll);
  const sp = useSearchParams();
  const router = useRouter();
  return (
    <CollectionView
      cid={p.cid}
      db={db}
      coll={coll}
      tab={parseTab(sp.get("tab"))}
      onTab={(t) => router.replace(`/c/${p.cid}/${enc(db)}/${enc(coll)}${t === "documents" ? "" : `?tab=${t}`}`, { scroll: false })}
    />
  );
}
