import App from "./App";
import { useEffect, useState } from "react";

export default function AppWithScrollAnimation() {
  const [showIntro, setShowIntro] = useState(() => {
    if (typeof window === "undefined") return false;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    try {
      return !window.sessionStorage.getItem("foundry-intro-seen");
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!showIntro) return undefined;

    try {
      window.sessionStorage.setItem("foundry-intro-seen", "true");
    } catch {
      // Storage may be unavailable; the animation should still run normally.
    }
    document.body.classList.add("intro-open");

    const exitTimer = window.setTimeout(() => {
      setShowIntro(false);
      document.body.classList.remove("intro-open");
    }, 2200);

    return () => {
      window.clearTimeout(exitTimer);
      document.body.classList.remove("intro-open");
    };
  }, [showIntro]);

  return (
    <>
      {showIntro && (
        <div className="site-intro" role="status" aria-label="Loading Foundry">
          <div className="site-intro__brand">
            <span className="site-intro__mark">W</span>
            <span className="site-intro__name">Foundry</span>
          </div>
          <div className="site-intro__line">
            <span />
          </div>
        </div>
      )}
      <App />
    </>
  );
}
