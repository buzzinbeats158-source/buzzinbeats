import { useEffect } from "react";
import { useRouter } from "next/navigation";

const interval = 30_000;

// Keep health data fresh during use without rebuilding an unattended route.
export function useActiveRefresh(enabled: boolean) {
  const router = useRouter();

  useEffect(() => {
    if (!enabled) return;

    let lastRefresh = Date.now();
    let active = false;
    function resume() {
      if (document.hidden) return;
      active = true;
      if (Date.now() - lastRefresh >= interval) refresh();
    }

    function refresh() {
      lastRefresh = Date.now();
      active = false;
      router.refresh();
    }

    function tick() {
      if (active && !document.hidden && Date.now() - lastRefresh >= interval) refresh();
      active = false;
    }

    const timer = window.setInterval(tick, interval);
    window.addEventListener("focus", resume);
    window.addEventListener("pointerdown", resume);
    window.addEventListener("keydown", resume);
    window.addEventListener("scroll", resume, true);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
      window.removeEventListener("scroll", resume, true);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [enabled, router]);
}
