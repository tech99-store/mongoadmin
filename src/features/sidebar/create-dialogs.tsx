"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, enc } from "@/lib/api";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { ErrorBox } from "@/components/ui/misc";

export function CreateDatabaseDialog({ open, onClose, cid }: { open: boolean; onClose: () => void; cid: string }) {
  const [db, setDb] = useState("");
  const [coll, setColl] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const router = useRouter();
  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/c/${cid}/databases`, { body: { db, collection: coll } });
      await qc.invalidateQueries({ queryKey: ["tree", cid] });
      toast.success(`Database ${db} created`);
      onClose();
      router.push(`/c/${cid}/${enc(db)}/${enc(coll)}`);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Create database" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!db || !coll} onClick={submit}>Create database</Button></>}>
      <div className="space-y-3">
        <Field label="Database name"><Input value={db} onChange={(e) => setDb(e.target.value)} autoFocus /></Field>
        <Field label="First collection name" hint="MongoDB creates a database together with its first collection."><Input value={coll} onChange={(e) => setColl(e.target.value)} /></Field>
        <ErrorBox error={err} />
      </div>
    </Dialog>
  );
}

export function CreateCollectionDialog({ open, onClose, cid, db }: { open: boolean; onClose: () => void; cid: string; db: string }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"normal" | "capped" | "timeseries" | "clustered">("normal");
  const [size, setSize] = useState("10485760");
  const [timeField, setTimeField] = useState("timestamp");
  const [metaField, setMetaField] = useState("");
  const [granularity, setGranularity] = useState("seconds");
  const [ttl, setTtl] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const router = useRouter();
  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const body: Record<string, unknown> = { name };
      if (kind === "capped") body.capped = { size: Number(size) };
      if (kind === "timeseries") body.timeseries = { timeField, metaField: metaField || undefined, granularity };
      if (kind === "clustered") body.clusteredIndex = true;
      if (ttl && (kind === "timeseries" || kind === "clustered")) body.expireAfterSeconds = Number(ttl);
      await api(`/api/c/${cid}/${enc(db)}/collections`, { body });
      await qc.invalidateQueries({ queryKey: ["tree", cid] });
      toast.success(`Collection ${name} created`);
      onClose();
      router.push(`/c/${cid}/${enc(db)}/${enc(name)}`);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title={`Create collection in ${db}`} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!name} onClick={submit}>Create collection</Button></>}>
      <div className="space-y-3">
        <Field label="Collection name"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label="Type">
          <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="normal">Standard</option>
            <option value="capped">Capped</option>
            <option value="timeseries">Time series</option>
            <option value="clustered">Clustered index</option>
          </Select>
        </Field>
        {kind === "capped" && <Field label="Max size (bytes)"><Input value={size} onChange={(e) => setSize(e.target.value)} inputMode="numeric" /></Field>}
        {kind === "timeseries" && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Time field"><Input value={timeField} onChange={(e) => setTimeField(e.target.value)} /></Field>
            <Field label="Meta field (optional)"><Input value={metaField} onChange={(e) => setMetaField(e.target.value)} /></Field>
            <Field label="Granularity">
              <Select value={granularity} onChange={(e) => setGranularity(e.target.value)}>
                <option>seconds</option><option>minutes</option><option>hours</option>
              </Select>
            </Field>
          </div>
        )}
        {(kind === "timeseries" || kind === "clustered") && <Field label="Expire after seconds (optional)"><Input value={ttl} onChange={(e) => setTtl(e.target.value)} inputMode="numeric" /></Field>}
        <ErrorBox error={err} />
      </div>
    </Dialog>
  );
}
