import { useEffect } from "react";
import { useSession } from "./session/SessionProvider.jsx";

const MIN_VISIBLE_MS = 1500;
const EXIT_MS = 560;

export function LaunchCurtain() {
  const session = useSession();

  useEffect(() => {
    const root = document.documentElement;
    const launch = document.getElementById("launch");

    if (!root.classList.contains("is-launching")) {
      launch?.remove();
      return undefined;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      launch?.remove();
      root.classList.remove("is-launching", "is-launch-out");
      return undefined;
    }

    if (session.status === "loading") return undefined;

    let cancel = false;
    let closed = false;
    let fallback = 0;

    const finish = () => {
      if (closed) return;
      closed = true;
      window.clearTimeout(fallback);
      launch.removeEventListener("animationend", onEnd);
      launch.remove();
      root.classList.remove("is-launching", "is-launch-out");
    };

    const onEnd = (event) => {
      if (event.target !== launch || event.animationName !== "launchFade") return;
      finish();
    };

    const started = Number(root.dataset.launchAt || performance.now());
    const delay = Math.max(0, MIN_VISIBLE_MS - (performance.now() - started));
    const timer = window.setTimeout(() => {
      if (cancel) return;
      root.classList.add("is-launch-out");
      launch.addEventListener("animationend", onEnd);
      fallback = window.setTimeout(finish, EXIT_MS + 180);
    }, delay);

    return () => {
      cancel = true;
      window.clearTimeout(timer);
    };
  }, [session.status]);

  return null;
}
