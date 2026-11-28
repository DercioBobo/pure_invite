"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** "Entrar" when signed out; the account's email and "Sair" when signed in. */
export default function AccountMenu() {
  const [email, setEmail] = useState<string | null | undefined>(undefined); // undefined = still checking

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setEmail(session?.user.email ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  if (email === undefined) return <span className="w-16" />;

  if (!email) {
    return (
      <Link
        href="/entrar"
        className="rounded-lg px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100"
        title="Entre para guardar os eventos na sua conta e receber respostas dos convidados"
      >
        Entrar
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-2 text-sm" data-account={email}>
      <span className="max-w-44 truncate text-stone-600" title={email}>
        {email}
      </span>
      <button
        onClick={() => createClient().auth.signOut()}
        className="rounded-lg px-2 py-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
      >
        Sair
      </button>
    </div>
  );
}
