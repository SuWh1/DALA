# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Players reached through the Zcash Kazakhstan Telegram group and the Zcash Build Weekend Kazakhstan judges (December 2026). They open a link on a phone or laptop between other work, often without a Zcash wallet at first, and must understand what to click within seconds. Judges score functionality, use of Zcash, usefulness and creativity, privacy and security, code and docs.

## Product Purpose
DALA is a hidden-move land grab on a hex map of the Kazakh steppe. Each bell, riders secretly bid test coins (TAZ) on one tile; when the bell rings every bid opens at once and the biggest bid on each tile takes it. Most points at the last bell wins the pot, split 60 / 30 / 10. Success: a first-time visitor places a bid in the practice round without reading instructions, wants another round, and a judge sees why it needs Zcash.

## Positioning
Moves are shielded Zcash payments whose memos are time-locked to the next drand round, so nobody, not even the referee, can read a move before the bell; after the game the kazan publishes its viewing key and anyone can replay every bell. No other land-grab game hides simultaneous moves this way.

## Operating Context
A live game runs on testnet with a laptop referee (16 bells, 30 minutes each). A practice round runs entirely in the browser against four bots with 40 second bells (`?practice`, `?bell=` for speed). Real bids are paid from Zingo or any Zcash wallet through a ZIP-321 link or QR. Players see: the board, a countdown to the next bell, the pot, the standings, and a bid panel (tile, amount, banner name, prize address in real games).

## Capabilities and Constraints
- 37 hex tiles, radius 3: Altyn Tau peak in the centre worth 3, six auls worth 2, the rest 1; terrain kinds steppe, hills, mountain, lake, sand, aul, peak.
- Bid chips; a bid must beat a tile's strength; coins on your own tile make it stronger; ties at the top take nothing.
- Vite with plain TypeScript and SVG, no framework; strict CSP (`script-src 'self'`, `connect-src 'self' https://api.drand.sh`); fonts must be self-hosted (Fontsource).
- Terms in the UI: bell, bid, pot (kazan), banner, tile, test coins (TAZ). No em or en dashes anywhere.
- Playwright E2E tests select by `.hex[data-i]`, `.sheet`, `.banners li`, `.pouches .cta`, `.final`, button names "Ride", "Place bid", "See the map", link "Play again"; redesigns keep those hooks or update the tests.

## Brand Commitments
- Name DALA (Kazakh for steppe). Kazakh steppe setting, honest about testnet and practice.
- The user rejected: small caps serif (Alegreya SC), dashed stitched borders, gold pills on brown, a dashed-line leaderboard with square swatches, color-only theme variants, synthesized sounds. "Too AI slop."
- The user wants: simple like Dark Forest, no text where it does not belong, intuitive enough that a visitor wants to click, game-grade design that feels sexy, three genuinely different designs (look and interaction) to choose one from.

## Evidence on Hand
- A real testnet game r1 already played and verified (move and prize txids, viewing key in README.md).
- Trailer at docs/dala-trailer.mp4. No player testimonials or press exist; do not invent any.

## Product Principles
- The first click is obvious: the board itself invites it.
- Hidden until the bell: suspense and the reveal are the core moment.
- Every number on screen is something the player acts on.
- Privacy is shown by what the game cannot see, not by claims.

## Accessibility & Inclusion
Readable on a 390 px phone, keyboard reachable tiles, reduced motion respected.
