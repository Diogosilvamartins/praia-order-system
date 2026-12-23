import { useEffect } from "react";
import { hexToHsl, readableOn } from "@/lib/brand";

const VARS = ["--primary", "--ring", "--accent", "--coral", "--coral-light"];

/** Pinta botões e destaques com a cor do estabelecimento enquanto a tela do cliente está aberta. */
export function useBrandColor(hex: string | null | undefined) {
  useEffect(() => {
    const hsl = hexToHsl(hex);
    if (!hsl || !hex) return;
    const root = document.documentElement;
    VARS.forEach((name) => root.style.setProperty(name, hsl));
    root.style.setProperty("--primary-foreground", readableOn(hex));
    root.style.setProperty("--accent-foreground", readableOn(hex));
    return () => {
      [...VARS, "--primary-foreground", "--accent-foreground"].forEach((name) => root.style.removeProperty(name));
    };
  }, [hex]);
}
