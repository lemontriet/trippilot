import { createContext, useContext, useEffect, useState } from "react";
import type { Lang } from "./types.ts";
import { translator, type Translate } from "./i18n.ts";
import { formatNumber } from "./format.ts";

export interface I18nValue {
  lang: Lang;
  t: Translate;
  num: (n: number, digits?: number) => string;
}

export const I18nContext = createContext<I18nValue>({
  lang: "en",
  t: translator("en"),
  num: (n, d) => formatNumber("en", n, d),
});

export const useI18n = () => useContext(I18nContext);

/** Animate a number from 0 to `target`. Jumps straight to the value when the user prefers reduced motion. */
export function useCountUp(target: number, ms = 1100): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      setValue(target * (1 - Math.pow(1 - p, 3))); // ease-out
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

/** Money text that keeps its digits and currency code in one left-to-right run, also inside Arabic text. */
export function Money({ amount, cur, digits = 2 }: { amount: number; cur: string; digits?: number }) {
  const { num } = useI18n();
  return (
    <span className="num" dir="ltr">
      {num(amount, digits)} {cur}
    </span>
  );
}
