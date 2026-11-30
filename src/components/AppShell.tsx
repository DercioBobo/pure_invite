"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import AccountMenu from "./AccountMenu";
import { Wordmark } from "./TopBar";
import { ui } from "./ui";

export type Account = { userId: string; email: string | null } | null;

/** The signed-in account (undefined while it is being read, null when signed out). */
export function useAccount(): Account | undefined {
  const [account, setAccount] = useState<Account | undefined>(undefined);
  useEffect(() => {
    const db = createClient();
    db.auth.getUser().then(({ data }) => setAccount(data.user ? { userId: data.user.id, email: data.user.email ?? null } : null));
    const { data } = db.auth.onAuthStateChange((_e, session) =>
      setAccount(session ? { userId: session.user.id, email: session.user.email ?? null } : null),
    );
    return () => data.subscription.unsubscribe();
  }, []);
  return account;
}

/**
 * The frame of the account's pages (events, an event's answers, gifts, settings…): the
 * wordmark, a way back, the page's title and actions, and the account menu.
 */
export function Shell({
  children,
  actions,
  title,
  back = { href: "/eventos", label: "Os meus eventos" },
  signIn = false,
}: {
  children: ReactNode;
  actions?: ReactNode;
  title?: string;
  /** null: no way back (the events page itself). */
  back?: { href: string; label: string } | null;
  /** Offer «Entrar» in the header when signed out (pages that explain signing in themselves don't). */
  signIn?: boolean;
}) {
  const account = useAccount();
  return (
    <div className="min-h-screen bg-linen text-ink">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-hairline bg-paper px-5">
        <Wordmark />
        {back && (
          <Link href={back.href} className={ui.ghost} data-back>
            <ArrowLeft size={16} /> {back.label}
          </Link>
        )}
        {title && <span className="hidden truncate font-display text-[22px] font-semibold text-ink/80 sm:block">{title}</span>}
        <div className="ml-auto flex items-center gap-2">
          {actions}
          {account === undefined ? (
            <span className="h-9 w-9" />
          ) : account ? (
            <AccountMenu email={account.email} />
          ) : signIn ? (
            <Link href="/entrar" className={ui.ghost}>
              Entrar
            </Link>
          ) : null}
        </div>
      </header>
      {children}
    </div>
  );
}
