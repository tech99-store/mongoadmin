"use client";
import { LeafMark } from "@/components/brand-mark";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { ErrorBox } from "@/components/ui/misc";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await api("/api/auth/login", { body: { email, password } });
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-bg-subtle p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-fg">
            <LeafMark className="h-5 w-5" />
          </div>
          <span className="text-lg font-semibold tracking-tight">Mongo Admin</span>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-xl border bg-panel p-6 shadow-sm">
          <div>
            <h1 className="text-base font-semibold">Sign in</h1>
            <p className="mt-0.5 text-xs text-fg-muted">Use the account your admin gave you.</p>
          </div>
          <Field label="Email">
            <Input type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
          </Field>
          <Field label="Password">
            <div className="relative">
              <Input type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="pr-10" />
              <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} title={show ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground">
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </Field>
          <ErrorBox error={error} />
          <Button type="submit" variant="primary" size="md" className="w-full" loading={loading}>
            <Lock className="h-3.5 w-3.5" /> Sign in
          </Button>
        </form>
        <p className="mt-4 text-center text-[11px] text-fg-subtle">Every action is recorded in the audit log.</p>
      </div>
    </main>
  );
}
