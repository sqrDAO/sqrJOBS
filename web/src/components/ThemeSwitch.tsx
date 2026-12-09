import { useEffect } from "react";
import { syncThemeAcrossTabs, toggleTheme } from "../lib/theme.ts";

// Both labels are in the markup and CSS hides the inactive one (.only-dark / .only-light),
// so the label stays right when the system theme changes, without any React state.
export function ThemeSwitch() {
  useEffect(syncThemeAcrossTabs, []);

  return (
    <button type="button" className="theme-switch" onClick={toggleTheme}>
      <span className="only-dark">
        <span className="visually-hidden">Switch to </span>Light<span className="visually-hidden"> mode</span>
      </span>
      <span className="only-light">
        <span className="visually-hidden">Switch to </span>Dark<span className="visually-hidden"> mode</span>
      </span>
    </button>
  );
}
