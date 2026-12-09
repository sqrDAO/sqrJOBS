# Restyle the web app to sqrDES v2

Issue: https://github.com/sqrDAO/sqrJOBS/issues/16

## Goal

Make `web/` look like the new sqrdao.com (sqrDES v2): monochrome, Inter only, square corners, 1px rules, ink and outline buttons, light and dark themes. Styling and markup only.

## Changes

- `web/src/styles.css`: tokens become `light-dark()` pairs (sqrDES v2 values). Gold accent, rounded cards, hover lift and glow are gone. Controls are ink (primary) or outline (secondary), 4px radius; cards, tables and dialogs are square. Focus ring is 2px with a 4px offset, `#181818` on light and white on dark.
- Theme: follows the system by default. A Light/Dark switch in the header pins one in `localStorage` (`sqr-theme`, same key and model as sqrdao.com) by rewriting `<meta name="color-scheme">`; an inline script in `index.html` applies it before first paint. `web/src/lib/theme.ts`, `web/src/components/ThemeSwitch.tsx`.
- Type: Inter 400/600/700 replaces Instrument Sans, IBM Plex Mono and JetBrains Mono. Large tight headings, small uppercase eyebrows. Addresses use the system monospace.
- Header nav: 0.65 opacity at rest, current item marked with a 6px square, like sqrdao.com.
- Outline CTAs on the hero and For agents carry the `↗` arrow.
- Favicon and header mark: same shapes, monochrome.
- sqrJOBS has no BUIDL Stack color, so no accent is used.

## Out of scope

- Wallet, approval and transaction flows, routes, data, contract, CLI and skill: unchanged.

## Verify

- [x] Web lint, test and build are green.
- [x] Board, job page, Post a job, Leaderboard and For agents render in light and dark at 1440 and 375.
- [x] The switch pins the opposite theme, and switching back to the system's theme clears the pin.
- [x] Focus rings are visible in both themes.
- [x] Job cards, the job page (applicants, timeline, notices) and the submit, apply, drop and reject dialogs checked on a local Hardhat node with `dev-seed`, light and dark. The job number in a card header no longer wraps when a pick chip is present.
- [x] `docs/screenshots/` retaken in the new look.
