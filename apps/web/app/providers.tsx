
"use client";

import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useAuth } from "@clerk/nextjs";
import { type ReactNode, useEffect, useMemo } from "react";
import ChatWidget from "./_components/ChatWidget";

import { CartProvider } from "../lib/cart/cart-context";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

// TEMPORARY DEBUG: remove once login works. Logs only non-secret claims, never the token itself.
function AuthDebug() {
  const { isSignedIn, getToken } = useAuth();
  useEffect(() => {
    if (!isSignedIn) {
      console.log("[auth-debug] not signed in; convex url:", convexUrl);
      return;
    }
    getToken({ template: "convex" })
      .then((token) => {
        if (!token) return console.log("[auth-debug] no token returned for template 'convex'");
        const claims = JSON.parse(atob((token.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/")));
        console.log("[auth-debug]", { iss: claims.iss, aud: claims.aud, convexUrl });
      })
      .catch((e) => console.log("[auth-debug] getToken failed:", e));
  }, [isSignedIn, getToken]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const client = useMemo(() => {
    if (!convexUrl) return null;
    return new ConvexReactClient(convexUrl);
  }, []);

  if (!client) {
    return <CartProvider>{children}</CartProvider>;
  }

  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      <CartProvider>
        {children}
        <ChatWidget />
        <AuthDebug />
      </CartProvider>
    </ConvexProviderWithClerk>
  );
}