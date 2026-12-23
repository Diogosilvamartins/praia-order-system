// Address customers reach: links and QR Codes made inside a preview must not
// carry the preview host, which only opens for people signed in to Lovable.
export const PUBLISHED_ORIGIN = "https://beachserve.lovable.app";

const PREVIEW_SUFFIXES = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"];

export function isPreviewHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1") return true;
  if (host.endsWith(".lovableproject.com") || host.endsWith(".lovableproject-dev.com")) return true;
  if (!PREVIEW_SUFFIXES.some((s) => host.endsWith(s))) return false;
  const first = host.split(".")[0];
  return (
    /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(first) ||
    /^live--[0-9a-f-]{36}(?:-thr[_-][a-z0-9]+)?$/.test(first) ||
    /^project--.+-dev$/.test(first)
  );
}

export function publicOrigin(loc: { hostname: string; origin: string } = window.location): string {
  return isPreviewHost(loc.hostname) ? PUBLISHED_ORIGIN : loc.origin;
}
