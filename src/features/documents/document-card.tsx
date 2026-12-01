"use client";
import { memo, useState } from "react";
import { ChevronsDownUp, ChevronsUpDown, Copy, CopyPlus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Document } from "bson";
import { Button } from "@/components/ui/button";
import { CodeEditor } from "@/components/code-editor";
import { ErrorBox } from "@/components/ui/misc";
import { api, collPath } from "@/lib/api";
import { cn } from "@/lib/utils";
import { DocumentTree } from "./document-tree";
import { toShell } from "./bson-format";
import { FoldProvider, JsonView, useFoldCommand, type FoldCommand } from "./json-view";

interface Props {
  doc: Document;
  scope: { cid: string; db: string; coll: string };
  canEdit: boolean;
  mode: "list" | "json";
  onChanged: () => void;
  onClone: (text: string) => void;
}

/** One document: tree (list view) or source (JSON view), with in-place edit / clone / delete. */
export const DocumentCard = memo(function DocumentCard({ doc, scope, canEdit, mode, onChanged, onClone }: Props) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Fold state: page-wide command from the toolbar, overridden by this card's own expand/collapse buttons (newest wins).
  const pageFold = useFoldCommand();
  const [localFold, setLocalFold] = useState<FoldCommand>({ mode: "expand", n: 0 });
  const fold = localFold.n > pageFold.n ? localFold : pageFold;
  const base = collPath(scope.cid, scope.db, scope.coll);

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      await api(`${base}/docs`, { method: "PUT", ejson: true, body: { _id: doc._id, text } });
      toast.success("Document updated");
      setEditing(false);
      onChanged();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api(`${base}/docs`, { method: "DELETE", ejson: true, body: { _id: doc._id } });
      toast.success("Document deleted");
      onChanged();
    } catch (e) {
      setErr(e);
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  }

  const source = () => toShell(doc);

  return (
    <div className={cn("group relative rounded-md border bg-panel transition-shadow hover:shadow-[0_1px_4px_rgba(0,0,0,0.06)]", editing && "border-accent ring-2 ring-accent/20", confirmDelete && "border-danger")}>
      {!editing && !confirmDelete && (
        <div className="absolute right-1.5 top-1.5 z-10 hidden gap-0.5 rounded-md border bg-panel p-0.5 shadow-sm group-hover:flex">
          {canEdit && <IconBtn title="Edit" onClick={() => { setText(source()); setEditing(true); }}><Pencil className="h-3.5 w-3.5" /></IconBtn>}
          {mode === "json" && (
            <>
              <IconBtn title="Expand all" onClick={() => setLocalFold({ mode: "expand", n: Date.now() })}><ChevronsUpDown className="h-3.5 w-3.5" /></IconBtn>
              <IconBtn title="Collapse all" onClick={() => setLocalFold({ mode: "collapse", n: Date.now() })}><ChevronsDownUp className="h-3.5 w-3.5" /></IconBtn>
              <span className="mx-0.5 w-px self-stretch bg-border" />
            </>
          )}
          <IconBtn title="Copy" onClick={() => { void navigator.clipboard.writeText(source()); toast.success("Copied"); }}><Copy className="h-3.5 w-3.5" /></IconBtn>
          {canEdit && <IconBtn title="Clone" onClick={() => { const { _id: _drop, ...rest } = doc; onClone(toShell(rest)); }}><CopyPlus className="h-3.5 w-3.5" /></IconBtn>}
          {canEdit && <IconBtn title="Delete" danger onClick={() => setConfirmDelete(true)}><Trash2 className="h-3.5 w-3.5" /></IconBtn>}
        </div>
      )}
      <div className="py-1.5 pl-2 pr-3">
        {editing ? (
          <CodeEditor value={text} onChange={setText} onRun={save} minHeight="120px" maxHeight="60vh" />
        ) : mode === "json" ? (
          <div className="scrollbar-thin overflow-auto py-0.5 pl-1">
            <FoldProvider command={fold}><JsonView value={doc} /></FoldProvider>
          </div>
        ) : (
          <DocumentTree value={doc as Record<string, unknown>} />
        )}
      </div>
      {(editing || confirmDelete || !!err) && (
        <div className={cn("flex items-center gap-2 border-t px-3 py-2", confirmDelete ? "bg-danger-soft" : "bg-bg-subtle")}>
          <div className="min-w-0 flex-1">
            {err ? <ErrorBox error={err} /> : confirmDelete ? <span className="text-xs font-medium text-danger">Delete this document?</span> : <span className="text-[11px] text-fg-muted">Cmd/Ctrl+Enter to save · types are kept (Int32, Long, Date…)</span>}
          </div>
          {editing && (<><Button onClick={() => { setEditing(false); setErr(null); }}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Update</Button></>)}
          {confirmDelete && (<><Button onClick={() => setConfirmDelete(false)}>Cancel</Button><Button variant="danger" loading={busy} onClick={remove}>Delete</Button></>)}
          {!editing && !confirmDelete && err != null && <Button onClick={() => setErr(null)}>Dismiss</Button>}
        </div>
      )}
    </div>
  );
});

function IconBtn({ children, title, onClick, danger }: { children: React.ReactNode; title: string; onClick: () => void; danger?: boolean }) {
  return (
    <button title={title} onClick={onClick} className={cn("rounded p-1 text-fg-muted hover:bg-bg-muted", danger ? "hover:text-danger" : "hover:text-fg")}>
      {children}
    </button>
  );
}
