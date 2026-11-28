import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import SignInForm from "@/components/SignInForm";

export const metadata: Metadata = { title: "Entrar · Pure Invite" };

export default function SignInPage({ searchParams }: PageProps<"/entrar">) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-100 p-4 text-stone-900">
      <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-sm">
        <Link href="/" className="text-sm text-stone-500 hover:text-stone-800">
          ← Voltar ao editor
        </Link>
        <h1 className="mt-4 text-xl font-semibold">Entrar no Pure Invite</h1>
        <p className="mt-1 text-sm text-stone-600">
          Sem palavra-passe: enviamos um link para o seu email. A conta é criada na primeira vez.
        </p>
        <Suspense fallback={<SignInForm />}>
          <FormFromParams searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function FormFromParams({ searchParams }: Pick<PageProps<"/entrar">, "searchParams">) {
  const { erro } = await searchParams;
  return <SignInForm linkError={erro === "link"} />;
}
