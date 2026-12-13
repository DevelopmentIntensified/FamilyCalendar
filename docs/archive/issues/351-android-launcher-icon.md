# 351 — Android launcher icon: production mark, inside the safe zone

Status: done

Owner ask (2026-12-13): "Fix the app icon for familyplanz app."

## Done

- Found: the installed Android icon (`res/drawable/ic_launcher_foreground.xml`) was
  a hand port of `brand/test-icon.svg` (the TEST-environment teal tile, `#2D5866`),
  while the F-Droid listing icon, web manifest and favicon all use the production
  orange mark. There are no build flavors, so every release APK shipped the test
  tile.
- The hand port was also broken: the page spanned 60dp of the 72dp visible area
  (brand: 63% of the tile), its corners and bottom edge sat outside the 66dp safe
  circle so round/teardrop launcher masks clipped it, the 12×10dp date cells on a
  10dp row pitch overlapped, the cell grid sat 1dp off-centre and the ring paths
  were malformed (bottom half narrower than the top).
- New generator `scripts/build-android-launcher-icon.mjs` (`--check` for drift)
  builds the icon from the brand geometry (`static/brand/icon.svg`, 512 grid),
  scaled ×0.1449 about the content centre so the farthest drawn point sits at
  r=32.5 inside the r=33 safe circle:
  - `ic_launcher_foreground.xml`: page, blue-ink header, 4×3 cells with "today",
    rings, production colours;
  - `ic_launcher_background.xml`: the brand tile gradient `#C45E38 → #A14D32`
    (shape drawable; replaces the flat `@color/ic_launcher_background`, which is
    now `#C45E38` for anything else that reads it);
  - `ic_launcher_monochrome.xml`: Android 13+ themed icon with the date cells cut
    out of the page (evenOdd); it previously reused the foreground, which themes
    to a blank slab.
- `mipmap-anydpi-v26/ic_launcher{,_round}.xml` point at the new background and
  monochrome drawables.
- Verified by rendering the drawables under circle, squircle and teardrop masks,
  the themed icon, and at 48px; matches the F-Droid listing icon.

## Needs doing

- Owner: confirm on-device after the next F-Droid release (launcher icons are
  cached; a reinstall or launcher restart may be needed to see the change).
