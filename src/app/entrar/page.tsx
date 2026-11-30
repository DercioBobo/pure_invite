import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import SignInForm from "@/components/SignInForm";

export const metadata: Metadata = { title: "Entrar · Pure Invite" };

export default function SignInPage({ searchParams }: PageProps<"/entrar">) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-linen p-4 text-ink">
      <Link href="/" className="font-display text-[26px] font-semibold">
        Pure Invite
      </Link>
      <div className="mt-6 w-full max-w-sm rounded-3xl bg-paper p-7 shadow-paper">
        <h1 className="font-display text-[30px] font-semibold leading-tight">Entrar</h1>
        <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
          Sem palavra-passe: enviamos um link para o seu email. Na primeira vez, a conta é criada.
        </p>
        <Suspense fallback={<SignInForm />}>
          <FormFromParams searchParams={searchParams} />
        </Suspense>
      </div>
      <Link href="/criar" className="mt-5 text-sm text-muted hover:text-ink">
        Voltar ao editor
      </Link>
    </main>
  );
}

async function FormFromParams({ searchParams }: Pick<PageProps<"/entrar">, "searchParams">) {
  const { erro, next } = await searchParams;
  return <SignInForm linkError={erro === "link"} next={typeof next === "string" ? next : undefined} />;
}
