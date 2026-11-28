import type { Metadata } from "next";
import { Cormorant_Garamond, Figtree } from "next/font/google";
import "./globals.css";

// UI text: friendly and very legible.
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });
// Display: a stationery serif, used sparingly (wordmark, welcome, panel titles).
const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["500", "600"],
});

export const metadata: Metadata = {
  title: "Pure Invite",
  description: "Um design, todos os nomes: convites personalizados para cada convidado.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt" className={`${figtree.variable} ${cormorant.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
