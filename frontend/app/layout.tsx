import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import '@mysten/dapp-kit/dist/index.css'; // Import Sui Wallet styles

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "IBT Bridge",
  description: "Centralized Bridge Project",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
