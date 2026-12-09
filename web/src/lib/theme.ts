// Color theme, following the system by default (see styles.css and the inline script in
// index.html). Data model: no stored value follows the system; "sqr-theme" = "light" | "dark"
// pins a theme, same key and model as sqrdao.com. The pin lives in <meta name="color-scheme">,
// which styles.css maps to the color-scheme property.

type Theme = "light" | "dark";

const KEY = "sqr-theme";

const meta = () => document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
const systemTheme = (): Theme => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

/** The theme the page renders in right now: the pinned one, else the system's. */
function shownTheme(): Theme {
  const content = meta()?.content;
  return content === "light" || content === "dark" ? content : systemTheme();
}

function apply(pin: Theme | null) {
  const el = meta();
  if (el) el.content = pin ?? "light dark";
}

/**
 * Switch to the opposite of what is shown. Going back to the system's theme clears the pin,
 * so the page follows the system again instead of pinning that theme.
 */
export function toggleTheme() {
  const target: Theme = shownTheme() === "dark" ? "light" : "dark";
  const pin = target === systemTheme() ? null : target;
  try {
    if (pin) localStorage.setItem(KEY, pin);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: the theme still changes for this page view.
  }
  apply(pin);
}

/** Keep other tabs in sync. Returns the unsubscribe function. */
export function syncThemeAcrossTabs() {
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) apply(storedTheme());
  };
  addEventListener("storage", onStorage);
  return () => removeEventListener("storage", onStorage);
}
