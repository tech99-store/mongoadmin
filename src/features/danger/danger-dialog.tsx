"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError, enc } from "@/lib/api";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorBox } from "@/components/ui/misc";

type Action = "wipe" | "drop";
type Res = { status: "done"; deleted: number | null } | { status: "pending"; requestId: string } | { status: "need_code"; method: "email" | "totp"; sentTo?: string };

function text(action: Action, db: string, coll?: string) {
  const name = <b className="font-mono">{coll ?? db}</b>;
  if (action === "wipe") return {
    title: "Wipe data",
    button: "Wipe data",
    body: coll
      ? <>Deletes <b>every document</b> in the collection {name}. The collection, its indexes and validation rules stay. This cannot be undone.</>
      : <>Deletes <b>every document</b> in every collection of {name}. Collections, indexes and validation rules stay. This cannot be undone.</>,
  };
  return coll
    ? { title: "Delete collection", button: "Delete collection", body: <>Permanently deletes the collection {name} with its indexes and data. This cannot be undone.</> }
    : { title: "Delete database", button: "Delete database", body: <>Permanently deletes the database {name} with all its collections, indexes and data. This cannot be undone.</> };
}

/** Wipe / delete a database: typed name, then a one-time code and/or admin approval if the admin turned those on. */
export function DangerDialog({ cid, db, coll, action, onClose }: { cid: string; db: string; coll?: string; action: Action; onClose: () => void }) {
  const [confirm, setConfirm] = useState("");
  const [step, setStep] = useState<"confirm" | "code" | "setup">("confirm");
  const [method, setMethod] = useState<"email" | "totp">("email");
  const [sentTo, setSentTo] = useState<string>();
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const router = useRouter();
  const t = text(action, db, coll);
  const target = coll ?? db;
  const url = coll ? `/api/c/${cid}/${enc(db)}/${enc(coll)}/danger` : `/api/c/${cid}/${enc(db)}/danger`;

  async function submit(withCode?: string) {
    setBusy(true); setErr(null);
    try {
      const r = await api<Res>(url, { body: { action, confirm, code: withCode || undefined } });
      if (r.status === "need_code") { setMethod(r.method); setSentTo(r.sentTo); setCode(""); setStep("code"); return; }
      if (r.status === "pending") { toast.success("Sent to an admin for approval. It runs once they approve it."); onClose(); return; }
      await qc.invalidateQueries({ queryKey: ["tree", cid] });
      void qc.invalidateQueries({ queryKey: ["dbstats", cid, db] });
      void qc.invalidateQueries({ queryKey: ["collstats", cid, db] });
      if (coll) { void qc.invalidateQueries({ queryKey: ["docs", cid, db, coll] }); void qc.invalidateQueries({ queryKey: ["count", cid, db, coll] }); }
      toast.success(action === "drop" ? `Deleted ${coll ? "collection" : "database"} ${target}` : `Wiped ${target} · ${r.deleted ?? 0} documents deleted`);
      onClose();
      if (action === "drop") router.push(coll ? `/c/${cid}/${enc(db)}` : `/c/${cid}`);
    } catch (e) {
      if (e instanceof ApiError && e.code === "totp_setup") { await startSetup(); return; }
      setErr(e);
    } finally { setBusy(false); }
  }

  async function startSetup() {
    try { setSetup(await api<{ qr: string; secret: string }>("/api/me/totp", { body: { step: "setup" } })); setCode(""); setStep("setup"); }
    catch (e) { setErr(e); }
  }
  async function finishSetup() {
    setBusy(true); setErr(null);
    try { await api("/api/me/totp", { body: { step: "verify", code } }); toast.success("Authenticator app is set up"); setCode(""); setMethod("totp"); setStep("code"); }
    catch (e) { setErr(e); } finally { setBusy(false); }
  }

  const footer =
    step === "confirm" ? <><Button onClick={onClose}>Cancel</Button><Button variant="danger" loading={busy} disabled={confirm !== target} onClick={() => submit()}>{t.button}</Button></>
    : step === "code" ? <><Button onClick={onClose}>Cancel</Button><Button variant="danger" loading={busy} disabled={code.length < 6} onClick={() => submit(code)}>Confirm</Button></>
    : <><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={code.length < 6} onClick={finishSetup}>Turn on</Button></>;

  return (
    <Dialog open onClose={onClose} title={t.title} width="max-w-md" footer={footer}>
      <div className="space-y-3 text-xs">
        {step === "confirm" && (
          <>
            <p className="rounded-md bg-danger-soft px-3 py-2 leading-relaxed text-danger">{t.body}</p>
            <p>Type <b className="font-mono">{target}</b> to confirm:</p>
            <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoFocus autoComplete="off" spellCheck={false} onKeyDown={(e) => e.key === "Enter" && confirm === target && submit()} />
          </>
        )}
        {step === "code" && (
          <>
            <p>{method === "email" ? <>We emailed a 6-digit code to <b>{sentTo}</b>. It expires in 10 minutes.</> : "Enter the 6-digit code from your authenticator app."}</p>
            <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} autoFocus inputMode="numeric" autoComplete="one-time-code" placeholder="123456" className="text-center font-mono text-base tracking-[0.4em]" onKeyDown={(e) => e.key === "Enter" && code.length === 6 && submit(code)} />
            {method === "email" && <button className="text-accent hover:underline" disabled={busy} onClick={() => submit()}>Send a new code</button>}
          </>
        )}
        {step === "setup" && setup && (
          <>
            <p>Your admin requires an authenticator app (Google Authenticator, Authy, 1Password…). Scan this once, then enter the code it shows.</p>
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setup.qr} alt="Authenticator QR code" width={140} height={140} className="rounded border bg-white p-1" />
              <div className="min-w-0 text-[11px] text-fg-muted">Can&apos;t scan? Enter this key:<p className="mt-1 break-all font-mono text-[11.5px] text-fg">{setup.secret}</p></div>
            </div>
            <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} autoFocus inputMode="numeric" placeholder="123456" className="text-center font-mono text-base tracking-[0.4em]" onKeyDown={(e) => e.key === "Enter" && code.length === 6 && finishSetup()} />
          </>
        )}
        <ErrorBox error={err} />
      </div>
    </Dialog>
  );
}
