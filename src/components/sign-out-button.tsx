"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { createHubBridge, isEmbeddedInHub } from "@/lib/hub-bridge";

export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const embedded = useMemo(() => isEmbeddedInHub(), []);

  async function signOut() {
    if (embedded) {
      const bridge = createHubBridge();
      bridge.exitToHub();
      bridge.destroy();
      return;
    }
    setPending(true);
    try {
      await authClient.signOut();
    } finally {
      router.push("/");
      router.refresh();
      setPending(false);
    }
  }

  return (
    <button type="button" onClick={() => void signOut()} disabled={pending} className={className}>
      {embedded ? "Manage in Game Hub" : pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
