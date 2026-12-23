// O Stripe não abre dentro de uma janela embutida, e o navegador só deixa abrir
// uma aba nova no próprio clique. Por isso a aba é aberta antes de pedir o link.

/** Abre a aba do pagamento no clique. `always` = sempre em aba nova; senão só quando embutido. */
export function openPayTab(always = false): Window | null {
  const embedded = window.self !== window.top;
  return always || embedded ? window.open("", "_blank") : null;
}

export function goToPay(tab: Window | null, url: string) {
  if (tab && !tab.closed) tab.location.href = url;
  else window.location.assign(url);
}

export function closePayTab(tab: Window | null) {
  if (tab && !tab.closed) tab.close();
}

/** Cardápio público aberto por último neste aparelho, para as telas de confirmação voltarem a ele. */
export const MENU_PATH_KEY = "public-menu-path";
export function lastMenuPath(): string {
  const saved = localStorage.getItem(MENU_PATH_KEY);
  return saved && /^\/menu(\/[a-z0-9-]+)?$/.test(saved) ? saved : "/menu";
}
