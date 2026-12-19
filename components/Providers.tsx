"use client";

import { type ReactNode } from "react";
import ApolloProviderWithAuth from "@/components/ApolloProviderWithAuth";
import { CompassProvider } from "@/lib/client/CompassContext";
import Nav from "@/components/Nav";
import InstallPrompt from "@/components/InstallPrompt";

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <ApolloProviderWithAuth>
      <CompassProvider>
        <Nav />
        <main className="app-main">{children}</main>
        <InstallPrompt />
      </CompassProvider>
    </ApolloProviderWithAuth>
  );
}
