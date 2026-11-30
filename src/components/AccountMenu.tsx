"use client";

import { LayoutGrid, LayoutTemplate, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { isAdmin } from "@/lib/remoteTemplates";
import { createClient } from "@/lib/supabase/client";
import { Menu, MenuItem } from "./ui";

/**
 * The round account button and its menu: the page's own items first (`children`), then
 * «Os meus eventos», the admin area for admins, and «Sair».
 */
export default function AccountMenu({
  email,
  onSignOut,
  children,
}: {
  email: string | null;
  /** After signing out (default: stay on the page, which shows its signed-out state). */
  onSignOut?: () => void;
  children?: (close: () => void) => ReactNode;
}) {
  const router = useRouter();
  // The admin area is only offered to accounts in public.admins.
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let live = true;
    if (email) isAdmin().then((a) => live && setAdmin(a));
    return () => {
      live = false;
    };
  }, [email]);

  return (
    <Menu
      label="Conta"
      triggerProps={{ "data-account": email ?? "", className: "rounded-full" }}
      trigger={
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-wine text-sm font-semibold uppercase text-white">
          {(email ?? "?").slice(0, 1)}
        </span>
      }
    >
      {(close) => (
        <>
          <div className="border-b border-hairline px-3 pb-2.5 pt-1.5">
            <p className="text-xs text-muted">Entrou como</p>
            <p className="truncate text-sm font-medium">{email}</p>
          </div>
          <div className="pt-1.5">
            {children?.(close)}
            <MenuItem icon={<LayoutGrid size={16} />} onClick={() => (close(), router.push("/eventos"))}>
              Os meus eventos
            </MenuItem>
            {admin && (
              <MenuItem icon={<LayoutTemplate size={16} />} onClick={() => (close(), router.push("/admin/modelos"))}>
                Administração: modelos
              </MenuItem>
            )}
            <MenuItem
              icon={<LogOut size={16} />}
              onClick={() => {
                close();
                void createClient()
                  .auth.signOut()
                  .then(() => onSignOut?.());
              }}
            >
              Sair
            </MenuItem>
          </div>
        </>
      )}
    </Menu>
  );
}
