"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isSignup = mode === "signup";

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));

    try {
      if (isSignup) {
        const response = await fetch("/api/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password, name: form.get("name") }),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.error ?? "No pudimos crear la cuenta");
        }
      }

      const result = await signIn("credentials", { email, password, redirect: false });
      if (result?.error) throw new Error("Email o contraseña incorrectos");

      router.push(params.get("next") ?? "/");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Algo salió mal");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-8 px-6 py-16">
      <div className="flex flex-col items-center gap-3 text-center">
        <Logo className="size-9" />
        <h1 className="text-2xl font-semibold tracking-tight">
          {isSignup ? "Creá tu cuenta" : "Entrá a AI Notes"}
        </h1>
        <p className="text-sm text-muted-foreground">
          El cuaderno inteligente para Ingeniería.
        </p>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        {isSignup && (
          <Field label="Nombre (opcional)">
            <input name="name" autoComplete="name" className={FIELD} />
          </Field>
        )}

        <Field label="Email">
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            autoFocus
            className={FIELD}
          />
        </Field>

        <Field label="Contraseña">
          <input
            name="password"
            type="password"
            required
            minLength={isSignup ? 8 : undefined}
            autoComplete={isSignup ? "new-password" : "current-password"}
            className={FIELD}
          />
        </Field>

        {isSignup && (
          <p className="text-xs text-muted-foreground">Mínimo 8 caracteres.</p>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <Button type="submit" disabled={busy} className="mt-2 h-11 rounded-full text-[15px]">
          {busy ? "Un momento…" : isSignup ? "Crear cuenta" : "Entrar"}
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        {isSignup ? "¿Ya tenés cuenta? " : "¿Todavía no tenés cuenta? "}
        <Link
          href={isSignup ? "/login" : "/signup"}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {isSignup ? "Entrá" : "Creála"}
        </Link>
      </p>
    </div>
  );
}

const FIELD =
  "h-11 w-full rounded-xl border border-input bg-background px-3.5 text-[15px] outline-none transition focus:border-ring focus:ring-1 focus:ring-ring";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}
