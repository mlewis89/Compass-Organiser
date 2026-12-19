"use client";

import {
  ApolloClient,
  ApolloProvider,
  InMemoryCache,
  createHttpLink,
} from "@apollo/client";
import { setContext } from "@apollo/client/link/context";
import { useAuth } from "@clerk/nextjs";
import { type ReactNode, useRef } from "react";

type GetToken = () => Promise<string | null>;

function createApolloClient(getToken: { current: GetToken | null }) {
  const authLink = setContext(async (_, { headers }) => {
    const token = getToken.current ? await getToken.current().catch(() => null) : null;
    return {
      headers: {
        ...headers,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    };
  });

  const httpLink = createHttpLink({
    uri: "/api/graphql",
    credentials: "same-origin",
  });

  return new ApolloClient({
    link: authLink.concat(httpLink),
    cache: new InMemoryCache(),
    defaultOptions: {
      // Show cached data straight away on revisits, then refresh in the background.
      watchQuery: {
        errorPolicy: "all",
        fetchPolicy: "cache-and-network",
        nextFetchPolicy: "cache-first",
      },
      query: { errorPolicy: "all" },
    },
  });
}

/**
 * One Apollo client for the life of the tab. It renders immediately (no
 * blocking "Loading…" while Clerk boots), so public pages paint on the first
 * byte; signed-in queries skip until Clerk is ready.
 */
export default function ApolloProviderWithAuth({
  children,
}: {
  children: ReactNode;
}) {
  const { getToken } = useAuth();
  const tokenRef = useRef<GetToken | null>(null);
  tokenRef.current = getToken;
  const clientRef = useRef<ApolloClient<unknown> | null>(null);
  if (!clientRef.current) {
    clientRef.current = createApolloClient(tokenRef);
  }

  return <ApolloProvider client={clientRef.current}>{children}</ApolloProvider>;
}
