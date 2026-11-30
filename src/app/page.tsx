import { Check, CircleHelp, FileSpreadsheet, FileText, QrCode, Send, ShieldCheck, Smartphone, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import InviteStack from "@/components/landing/InviteStack";
import StartButtons from "@/components/landing/StartButtons";
import { ui } from "@/components/ui-classes";

export const metadata: Metadata = {
  title: "Pure Invite · Convites personalizados para cada convidado",
  description:
    "Traga o seu convite e a lista de convidados. Criamos um convite com o nome de cada pessoa, um QR code para confirmar presença e a contagem ao vivo de quem vem.",
};

const STEPS = [
  {
    icon: <FileText size={22} />,
    title: "O seu design",
    text: "Use o convite que já tem, em PDF ou imagem, feito por si ou pela sua gráfica.",
  },
  {
    icon: <FileSpreadsheet size={22} />,
    title: "A sua lista",
    text: "Escreva, cole ou importe o Excel, com a mesa de cada um. Depois põe o nome no convite e vê como fica com os nomes reais.",
  },
  {
    icon: <Send size={22} />,
    title: "Um convite por pessoa",
    text: "Um PDF com o nome de cada convidado, pronto para o WhatsApp ou para imprimir, e um link pessoal para responder.",
  },
];

const FAQ = [
  ["Quanto custa?", "Durante o período de testes é grátis, com todas as funções. Os preços vão ser simples e pensados para um casamento ou uma festa, não uma assinatura cara."],
  ["Os convidados precisam de instalar alguma coisa?", "Não. Abrem o link ou leem o QR code com a câmara do telemóvel e respondem numa página, em menos de um minuto. Sem conta e sem app."],
  ["Posso usar o meu próprio design?", "Sim. Qualquer convite em PDF, PNG ou JPG, feito em qualquer programa (Canva, Photoshop, Word…) ou pela sua gráfica. Para imprimir com a melhor qualidade, prefira PDF."],
  ["E se o nome for muito comprido?", "O texto ajusta-se sozinho à caixa: reduz a letra ou passa para outra linha. Antes de gerar, vê o convite de cada convidado."],
  ["O que acontece aos dados dos meus convidados?", "Ficam na sua conta e só você os vê. Cada convite tem um link privado que não aparece em pesquisas, e pode substituir um link que foi partilhado por engano."],
  ["Funciona no telemóvel?", "A página dos convidados foi feita para o telemóvel. Para criar os convites, recomendamos um computador: há mais espaço para o design e para a lista."],
];

export default function Home() {
  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* Navigation */}
      <header className="sticky top-0 z-30 border-b border-hairline/70 bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-6">
          <Link href="/" className="font-display text-[24px] font-semibold leading-none tracking-tight">
            Pure Invite
          </Link>
          <nav className="ml-auto hidden items-center gap-1 text-sm sm:flex" aria-label="Página">
            <a href="#como-funciona" className={ui.ghost}>
              Como funciona
            </a>
            <a href="#convidados" className={ui.ghost}>
              Para os convidados
            </a>
            <a href="#perguntas" className={ui.ghost}>
              Perguntas
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:ml-0">
            <Link href="/entrar" className={ui.ghost}>
              Entrar
            </Link>
            <Link href="/eventos/novo" className={ui.primary}>
              Criar convites
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="overflow-hidden bg-linen">
          <div className="mx-auto grid max-w-6xl items-center gap-14 px-6 py-16 md:grid-cols-[1.1fr_1fr] md:py-24">
            <div>
              <h1 className="font-display text-[52px] font-semibold leading-[1.02] sm:text-[68px]">Um design, todos os nomes.</h1>
              <p className="mt-6 max-w-lg text-[18px] leading-relaxed text-ink/75">
                Traga o seu convite e a lista de convidados. Criamos um convite com o nome de cada pessoa, e um QR code para confirmarem a
                presença. Você vê quem vem, ao vivo.
              </p>
              <div className="mt-9">
                <StartButtons />
              </div>
              <p className="mt-5 flex items-center gap-2 text-sm text-muted">
                <ShieldCheck size={16} className="text-emerald-700" /> Grátis durante os testes. Sem instalar nada.
              </p>
            </div>
            <div className="py-6">
              <InviteStack />
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-24">
          <h2 className="max-w-2xl font-display text-[40px] font-semibold leading-tight sm:text-[48px]">
            Do seu design aos convites prontos, em poucos minutos
          </h2>
          <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-muted">
            Sem duplicar o design 150 vezes, sem escrever nome a nome, sem refazer tudo por causa de um erro na morada.
          </p>
          <ol className="mt-14 grid gap-10 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-wine text-sm font-semibold text-white">{i + 1}</span>
                  <span className="text-wine">{s.icon}</span>
                </div>
                <h3 className="mt-5 text-xl font-semibold">{s.title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* What guests see, and what the host sees */}
        <section id="convidados" className="scroll-mt-16 bg-linen">
          <div className="mx-auto grid max-w-6xl items-center gap-16 px-6 py-24 md:grid-cols-2">
            <div className="flex justify-center gap-6">
              {/* Guest's phone */}
              <div className="w-[230px] rounded-[34px] border-[6px] border-ink bg-linen p-3 shadow-paper" aria-hidden>
                <div className="rounded-[20px] bg-paper px-4 pb-5 pt-6 text-center">
                  <p className="text-[11px] text-muted">Querido(a)</p>
                  <p className="font-display text-[24px] font-semibold leading-tight">Ana Machava</p>
                  <p className="mt-2 text-[11px] text-muted">Tem um convite para</p>
                  <p className="font-display text-[16px] font-semibold">Casamento Ana &amp; João</p>
                </div>
                <div className="mt-2.5 rounded-[20px] bg-paper px-3 pb-4 pt-4 text-center">
                  <p className="font-display text-[16px] font-semibold">Vai poder estar presente?</p>
                  <div className="mt-3 grid grid-cols-3 gap-1.5 text-[11px] font-semibold">
                    <span className="flex flex-col items-center gap-1 rounded-xl bg-wine py-2.5 text-white">
                      <Check size={14} strokeWidth={3} /> Vou
                    </span>
                    <span className="flex flex-col items-center gap-1 rounded-xl border border-hairline py-2.5">
                      <CircleHelp size={14} /> Talvez
                    </span>
                    <span className="flex flex-col items-center gap-1 rounded-xl border border-hairline py-2.5">
                      <X size={14} strokeWidth={3} /> Não vou
                    </span>
                  </div>
                  <span className="mt-3 block rounded-xl bg-wine py-2 text-[11px] font-semibold text-white">Enviar resposta</span>
                </div>
              </div>
              {/* Host's live count */}
              <div className="mt-16 hidden w-[210px] self-start rounded-3xl bg-paper p-5 shadow-paper sm:block" aria-hidden>
                <p className="flex items-center gap-1.5 text-[11px] text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" /> Ao vivo
                </p>
                <p className="mt-2 font-display text-[44px] font-semibold leading-none text-wine [font-variant-numeric:lining-nums]">86</p>
                <p className="text-sm font-medium">pessoas confirmadas</p>
                <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-linen">
                  <span className="w-[58%] bg-wine" />
                  <span className="w-[10%] bg-[#a8834a]" />
                  <span className="w-[12%] bg-[#b9aeb2]" />
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-muted">96 de 120 convites responderam</p>
              </div>
            </div>

            <div>
              <h2 className="font-display text-[40px] font-semibold leading-tight sm:text-[48px]">Cada convidado responde num minuto</h2>
              <p className="mt-4 text-[17px] leading-relaxed text-muted">
                As respostas deixam de chegar espalhadas pelo WhatsApp e por chamadas. Ficam todas num só sítio, e a contagem atualiza-se sozinha.
              </p>
              <ul className="mt-8 space-y-4">
                {[
                  [<QrCode key="q" size={20} />, "Um QR code diferente em cada convite, que abre a página pessoal do convidado."],
                  [<Smartphone key="s" size={20} />, "Vou, talvez ou não vou, com acompanhantes e uma mensagem. Sem conta e sem app."],
                  [<Send key="w" size={20} />, "Envie o link por WhatsApp a quem quiser, com a mensagem já escrita."],
                  [<FileSpreadsheet key="x" size={20} />, "Veja quem vem, quem ainda não abriu o convite, e exporte tudo para Excel."],
                ].map(([icon, text], i) => (
                  <li key={i} className="flex gap-3">
                    <span className="mt-0.5 shrink-0 text-wine">{icon}</span>
                    <span className="leading-relaxed">{text}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Questions */}
        <section id="perguntas" className="mx-auto max-w-3xl scroll-mt-20 px-6 py-24">
          <h2 className="font-display text-[40px] font-semibold leading-tight sm:text-[48px]">Perguntas</h2>
          <div className="mt-10 divide-y divide-hairline border-y border-hairline">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                  {q}
                  <span className="text-2xl font-normal leading-none text-wine transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="mt-3 max-w-2xl leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Closing call to action */}
        <section className="bg-wine text-white">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-6 py-20 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-display text-[40px] font-semibold leading-tight sm:text-[48px]">Os seus convites, prontos hoje.</h2>
              <p className="mt-3 max-w-lg text-[17px] leading-relaxed text-white/80">
                Experimente com o nosso convite de exemplo, ou traga já o seu design.
              </p>
            </div>
            <Link href="/eventos/novo" className="inline-flex items-center gap-2 rounded-xl bg-paper px-6 py-3.5 text-base font-semibold text-wine transition-colors hover:bg-white">
              Criar convites
            </Link>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-10 text-sm text-muted">
        <span className="font-display text-[20px] font-semibold text-ink">Pure Invite</span>
        <span>© 2026 Pure Invite</span>
      </footer>
    </div>
  );
}
