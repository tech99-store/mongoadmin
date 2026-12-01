"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, enc } from "@/lib/api";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorBox } from "@/components/ui/misc";

/** Typed-confirmation drop for databases and collections. */
export function DropDialog({ kind, name, cid, db, onClose }: { kind: "database" | "collection"; name: string; cid: string; db?: string; onClose: () => void }) {
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const router = useRouter();
  async function submit() {
    setBusy(true);
    try {
      if (kind === "database") await api(`/api/c/${cid}/databases`, { method: "DELETE", body: { db: name, confirm } });
      else await api(`/api/c/${cid}/${enc(db!)}/collections`, { method: "DELETE", body: { name, confirm } });
      await qc.invalidateQueries({ queryKey: ["tree", cid] });
      toast.success(`Dropped ${kind} ${name}`);
      onClose();
      router.push(kind === "database" ? `/c/${cid}` : `/c/${cid}/${enc(db!)}`);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Drop ${kind}`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="danger" loading={busy} disabled={confirm !== name} onClick={submit}>Drop {kind}</Button></>}
    >
      <div className="space-y-3 text-xs">
        <p>This permanently deletes the {kind} <b className="font-mono">{name}</b> and all of its data. It cannot be undone.</p>
        <p>Type <b className="font-mono">{name}</b> to confirm:</p>
        <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoFocus />
        <ErrorBox error={err} />
      </div>
    </Dialog>
  );
}
