"use client";

import { type ReactNode } from "react";
import ApolloProviderWithAuth from "@/components/ApolloProviderWithAuth";
import { CompassProvider } from "@/lib/client/CompassContext";
import Nav from "@/components/Nav";
import InstallPrompt from "@/components/InstallPrompt";
import { ToastProvider } from "@/components/work/Toast";

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <ApolloProviderWithAuth>
      <CompassProvider>
        <ToastProvider>
          <Nav />
          <main className="app-main">{children}</main>
          <InstallPrompt />
        </ToastProvider>
      </CompassProvider>
    </ApolloProviderWithAuth>
  );
}
