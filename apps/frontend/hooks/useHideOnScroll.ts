"use client";

import { useEffect, useState } from "react";

/**
 * true mentre si scorre verso il basso: i pulsanti sospesi si fanno da parte
 * per non coprire il contenuto, e tornano appena si risale (o in cima).
 */
export function useHideOnScroll(threshold = 12): boolean {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y < 80) setHidden(false);
        else if (y - last > threshold) setHidden(true);
        else if (last - y > threshold) setHidden(false);
        if (Math.abs(y - last) > threshold) last = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, [threshold]);

  return hidden;
}
