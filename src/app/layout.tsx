import type { Metadata } from "next";
import { Geist } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { ClerkProvider, Show, SignInButton, UserButton } from "@clerk/nextjs";
import ConvexClientProvider from "./ConvexClientProvider";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "LendLoop",
  description: "Borrow what you need. Lend what you don't.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <ClerkProvider>
      <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
        <body className="min-h-full flex flex-col">
          <ConvexClientProvider>
            <header className="border-b border-line">
              <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
                <Link href="/" className="text-lg font-semibold tracking-tight">
                  Lend<span className="text-accent">Loop</span>
                </Link>
                <nav className="flex items-center gap-3 text-sm">
                  <Suspense fallback={null}>
                  <Show when="signed-in">
                    <Link href="/app" className="hover:underline">
                      Dashboard
                    </Link>
                    <UserButton />
                  </Show>
                  <Show when="signed-out">
                    <SignInButton mode="modal">
                      <button className="btn btn-primary">Sign in</button>
                    </SignInButton>
                  </Show>
                  </Suspense>
                </nav>
              </div>
            </header>
            <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
          </ConvexClientProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
