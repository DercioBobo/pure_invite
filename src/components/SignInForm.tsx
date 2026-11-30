"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ui } from "./ui";

type State = { kind: "idle" } | { kind: "sending" } | { kind: "sent"; email: string } | { kind: "error"; text: string };

/** Turns Supabase auth errors into messages a host understands. */
function explain(error: { code?: string; status?: number; message: string }): string {
  if (error.status === 429 || error.code === "over_email_send_rate_limit")
    return "Já enviámos um email há pouco. Espere um minuto e tente de novo.";
  if (error.code === "email_address_invalid" || error.code === "validation_failed")
    return "Esse email não parece válido.";
  if (error.code === "email_address_not_authorized")
    return "Por enquanto só os membros da equipa podem entrar (o envio de emails ainda não está configurado).";
  return "Não foi possível enviar o email. Tente de novo daqui a pouco.";
}

/** `linkError`: the visitor arrived from an expired or already-used sign-in link. */
export default function SignInForm({ linkError = false, next }: { linkError?: boolean; next?: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<State>(
    linkError ? { kind: "error", text: "O link expirou ou já foi usado. Peça um novo." } : { kind: "idle" },
  );

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const value = email.trim();
    if (!value) return;
    setState({ kind: "sending" });
    // Where the email's link should lead back to (read by /auth/confirm in this browser).
    document.cookie =
      next && next.startsWith("/") && !next.startsWith("//")
        ? `pi_next=${encodeURIComponent(next)}; path=/; max-age=3600; samesite=lax`
        : "pi_next=; path=/; max-age=0";
    const { error } = await createClient().auth.signInWithOtp({
      email: value,
      options: { emailRedirectTo: `${window.location.origin}/auth/confirm` },
    });
    setState(error ? { kind: "error", text: explain(error) } : { kind: "sent", email: value });
  }

  if (state.kind === "sent") {
    return (
      <div className="mt-6 rounded-2xl bg-wine-soft p-4 text-sm leading-relaxed text-wine">
        <p className="font-medium">Enviámos um link para {state.email}.</p>
        <p className="mt-1">
          Abra o email <strong>neste navegador</strong> e clique no link para entrar. Se não o encontrar, veja na pasta de
          spam.
        </p>
        <button className="mt-3 underline" onClick={() => setState({ kind: "idle" })}>
          Usar outro email
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={send} className="mt-6 space-y-4">
      <label className={ui.label}>
        Email
        <input
          type="email"
          required
          autoComplete="email"
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={`${ui.input} mt-1.5 py-2.5 text-[15px]`}
          placeholder="nome@exemplo.com"
        />
      </label>
      {state.kind === "error" && <p className="text-sm text-danger">{state.text}</p>}
      <button
        type="submit"
        disabled={state.kind === "sending"}
        className={`${ui.primary} w-full py-2.5 text-[15px]`}
      >
        {state.kind === "sending" ? "A enviar…" : "Enviar link para entrar"}
      </button>
    </form>
  );
}
