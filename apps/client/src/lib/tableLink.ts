const TABLE_PATH = /^\/(?:join|rejoin|cogm|a)\/[^/]+$/;

/** Pfad aus einem eingefügten Einladungs- oder Zugangslink dieses Servers, sonst null. */
export function tableLinkPath(text: string, origin: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  return url.origin === origin && TABLE_PATH.test(url.pathname) ? url.pathname : null;
}
