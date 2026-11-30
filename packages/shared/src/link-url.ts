export function validLinkUrl(value: string): boolean {
  if (!value || value.length > 2000 || /[\s\\\u0000-\u001f\u007f]/.test(value)) return false;
  if (value.startsWith("#")) return value.length > 1;
  try {
    const url = new URL(value, "https://croebet.invalid");
    if (value.startsWith("/")) return !value.startsWith("//") && url.origin === "https://croebet.invalid";
    return /^[a-z][a-z0-9+.-]*:/i.test(value) && ["http:", "https:", "mailto:", "tel:"].includes(url.protocol)
      && !url.username && !url.password && Boolean(url.pathname || url.hostname);
  } catch { return false; }
}
