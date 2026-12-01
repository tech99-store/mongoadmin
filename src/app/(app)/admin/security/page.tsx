"use client";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { PageHeader } from "@/features/shell/page-header";
import { Button } from "@/components/ui/button";
import { ErrorBox, Spinner } from "@/components/ui/misc";
import { useMe } from "@/features/shell/use-me";
import { cn } from "@/lib/utils";

interface Policy { requireApproval: boolean; otp: "none" | "email" | "totp" }
interface Req { id: string; user_email: string; connection_name: string; db: string; coll: string | null; action: "wipe" | "drop"; status: string; created_at: number; decided_by: string | null; error: string | null }

const OTP: { k: Policy["otp"]; label: string; hint: string }[] = [
  { k: "none", label: "No code", hint: "Typing the database name is enough." },
  { k: "email", label: "Email code", hint: "A 6-digit code is emailed to the user. Needs SMTP on the server." },
  { k: "totp", label: "Authenticator app", hint: "Google Authenticator, Authy… Each user scans a QR once." },
];

/** Safety rules for wiping / deleting databases, and the approval queue. */
export default function SecurityPage() {
  const qc = useQueryClient();
  const me = useMe();
  const sec = useQuery({ queryKey: ["security"], queryFn: () => api<{ policy: Policy; smtp: boolean; pending: number }>("/api/admin/security") });
  const reqs = useQuery({ queryKey: ["approvals"], queryFn: () => api<{ requests: Req[] }>("/api/admin/approvals"), refetchInterval: 15_000 });
  const [p, setP] = useState<Policy | null>(null);
  const [busy, setBusy] = useState(false);
  const [acting, setActing] = useState<string | null>(null);
  useEffect(() => { if (sec.data && !p) setP(sec.data.policy); }, [sec.data, p]);
  const dirty = !!p && !!sec.data && JSON.stringify(p) !== JSON.stringify(sec.data.policy);

  async function save() {
    setBusy(true);
    try { await api("/api/admin/security", { method: "PUT", body: p }); toast.success("Security settings saved"); await qc.invalidateQueries({ queryKey: ["security"] }); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function decide(id: string, decision: "approve" | "reject") {
    setActing(id);
    try {
      await api(`/api/admin/approvals/${id}`, { body: { decision } });
      toast.success(decision === "approve" ? "Approved and done" : "Rejected");
    } catch (e) { toast.error((e as Error).message); }
    finally { setActing(null); void qc.invalidateQueries({ queryKey: ["approvals"] }); void qc.invalidateQueries({ queryKey: ["security"] }); void qc.invalidateQueries({ queryKey: ["tree"] }); }
  }

  return (
    <>
      <PageHeader crumbs={[{ label: "Admin" }, { label: "Security" }]} actions={<Button variant="primary" disabled={!dirty} loading={busy} onClick={save}>Save</Button>} />
      <div className="scrollbar-thin flex-1 overflow-auto p-4">
        {sec.isLoading && <Spinner />}
        <ErrorBox error={sec.error || reqs.error} />
        {p && (
          <div className="mb-6 max-w-3xl overflow-hidden rounded-lg border bg-panel">
            <div className="border-b px-4 py-3">
              <p className="text-[13px] font-semibold">Wipe data & delete databases / collections</p>
              <p className="mt-0.5 text-[11.5px] text-fg-muted">Only users you tick &ldquo;Wipe / delete&rdquo; for in Users &amp; roles (and admins) see these actions. Typing the database name is always required.</p>
            </div>
            <div className="border-b px-4 py-3">
              <p className="mb-2 text-[12px] font-medium">One-time code</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {OTP.map((o) => {
                  const off = o.k === "email" && !sec.data?.smtp;
                  return (
                    <button key={o.k} disabled={off} onClick={() => setP({ ...p, otp: o.k })} className={cn("rounded-md border px-3 py-2 text-left transition-colors disabled:opacity-50", p.otp === o.k ? "border-accent bg-accent-soft" : "hover:bg-bg-subtle")}>
                      <p className="text-[12.5px] font-medium">{o.label}</p>
                      <p className="mt-0.5 text-[11px] leading-snug text-fg-muted">{off ? "Set SMTP_HOST and SMTP_FROM on the server to use this." : o.hint}</p>
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex cursor-pointer items-start gap-3 px-4 py-3">
              <input type="checkbox" className="mt-0.5" checked={p.requireApproval} onChange={(e) => setP({ ...p, requireApproval: e.target.checked })} />
              <span>
                <span className="block text-[12.5px] font-medium">Admin approval</span>
                <span className="block text-[11.5px] text-fg-muted">Requests wait below until an admin approves them. Only then the data is wiped or deleted. The super admin&apos;s own actions run directly.</span>
              </span>
            </label>
          </div>
        )}

        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-fg-subtle">Requests</p>
        <div className="max-w-3xl overflow-hidden rounded-lg border bg-panel">
          {(reqs.data?.requests ?? []).map((r) => {
            const own = r.user_email === me.data?.user.email && !me.data?.user.isSuperAdmin;
            return (
              <div key={r.id} className="flex items-center gap-3 border-b px-4 py-2.5 text-[12.5px] last:border-b-0">
                <span className={cn("rounded px-1.5 py-px text-[10.5px] font-medium", r.action === "drop" ? "bg-danger-soft text-danger" : "bg-[color-mix(in_srgb,#d97706_14%,var(--panel))] text-[#b45309]")}>{r.action === "drop" ? "Delete" : "Wipe"}{r.coll ? " collection" : " database"}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate"><b className="font-mono">{r.coll ? `${r.db}.${r.coll}` : r.db}</b> <span className="text-fg-muted">on {r.connection_name}</span></p>
                  <p className="truncate text-[11px] text-fg-subtle">{r.user_email} · {new Date(Number(r.created_at)).toLocaleString()}{r.decided_by && ` · ${r.status} by ${r.decided_by}`}{r.error && ` · ${r.error}`}</p>
                </div>
                {r.status === "pending" ? (
                  own ? <span className="text-[11px] text-fg-subtle">Waiting for another admin</span> : (
                    <div className="flex gap-1.5">
                      <Button size="sm" disabled={acting === r.id} onClick={() => decide(r.id, "reject")}>Reject</Button>
                      <Button size="sm" variant="danger" loading={acting === r.id} onClick={() => decide(r.id, "approve")}>Approve</Button>
                    </div>
                  )
                ) : (
                  <span className={cn("text-[11px] capitalize", r.status === "done" ? "text-accent" : r.status === "failed" ? "text-danger" : "text-fg-subtle")}>{r.status}</span>
                )}
              </div>
            );
          })}
          {reqs.data && reqs.data.requests.length === 0 && <p className="px-4 py-6 text-center text-[12px] text-fg-muted">No requests yet.</p>}
        </div>
      </div>
    </>
  );
}
