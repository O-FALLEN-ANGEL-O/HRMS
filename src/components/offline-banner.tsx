"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/client";
import { isNetworkError, NETWORK_MESSAGE } from "@/lib/net-error";

/** Tells people when they've lost connection or a save didn't reach the server, so a failed save isn't a mystery. */
export function OfflineBanner() {
  const t = useT();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    // A button's save that never reached the server (no signal, blocked Wi-Fi) gets a clear toast
    // instead of failing silently.
    const lost = (e: PromiseRejectionEvent) => {
      if (!isNetworkError(e.reason)) return;
      e.preventDefault();
      toast.error(t(NETWORK_MESSAGE), { id: "network" });
    };
    const back = () => toast.success(t("Back online."), { id: "network" });
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    window.addEventListener("online", back);
    window.addEventListener("unhandledrejection", lost);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("online", back);
      window.removeEventListener("unhandledrejection", lost);
    };
  }, [t]);
  if (!offline) return null;
  return (
    <div role="status" className="bg-ink text-paper fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-2 px-4 py-2 text-sm">
      <WifiOff className="size-4" aria-hidden />
      {t("You're offline. Changes won't save until you're back online.")}
    </div>
  );
}
