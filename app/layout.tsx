import type { ReactNode } from "react";
import { connection } from "next/server";
import "./globals.css";
import "./css/ui.css";
import "./css/layout.css";
import "./features/portal/styles/global/cores.css";
import TermsGate from "./features/portal/legal/TermsConsentModal.jsx";

type RootLayoutProps = {
  children: ReactNode;
};

export default async function RootLayout({
  children,
}: RootLayoutProps) {
  // A página precisa ser montada a cada pedido para receber o nonce da CSP
  // (proxy.ts). Página gerada no build ficaria sem nonce e não rodaria.
  await connection();

  return (
    <html lang="pt-BR">
      <body>
        <TermsGate>{children}</TermsGate>
      </body>
    </html>
  );
}