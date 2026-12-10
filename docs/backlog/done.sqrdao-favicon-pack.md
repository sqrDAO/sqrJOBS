# Use the sqrDAO favicon pack

Issue: https://github.com/sqrDAO/sqrJOBS/issues/20

## Change

- Copy the favicon pack from sqrdao.com (`landing/public/favicon/`) into `web/public/favicon/`, image files byte-identical: `favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `apple-touch-icon.png`, `android-chrome-192x192.png`, `android-chrome-512x512.png`.
- Copy `site.webmanifest` with `name` and `short_name` set to `sqrJOBS`; the rest unchanged.
- In `web/index.html`, replace the SVG icon link with the same tags sqrdao.com uses: `favicon.ico` (`sizes="any"`), the 32x32 and 16x16 PNGs, `apple-touch-icon`, `manifest`.
- Browser notifications (`web/src/updates/UpdatesProvider.tsx`) use `/favicon/android-chrome-192x192.png` instead of `/favicon.svg`.
- Delete `web/public/favicon.svg`; nothing else uses it.

Nothing restricts static paths: there is no CSP, service worker or auth on the web app, and Vercel serves files from `dist/` before the SPA rewrite in `web/vercel.json`.

## Verify

- [ ] Web lint, typecheck, test and build are green.
- [ ] `vite preview`: the page head has the five links, and every `/favicon/*` file answers 200 with its image or manifest type.
- [ ] On the Vercel preview, the tab shows the sqrDAO icon.
