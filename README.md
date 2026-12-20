# DALA

A hidden-move land grab on the Kazakh steppe, played with private Zcash payments.

**Play:** https://dala-steppe.vercel.app  ·  **Practice round, no wallet needed:** https://dala-steppe.vercel.app/?practice

**Category:** V, Games & Entertainment

Every bell, riders secretly bid on regions of the map. When the bell rings, every bid opens at the same moment and the biggest bid takes each region. Hold the most land at the last bell and you win the kazan, the prize pot.

Three promises make it work:

1. **Every move is a real private payment.** A bid is a shielded Zcash payment to the game's address. The chain does not show who sent it.
2. **Bids stay locked until the bell.** The move rides in the encrypted memo, time-locked to the drand round of the next bell. Nobody can open it early: not the other players, not the referee.
3. **Anyone can re-check the result.** Every bid is listed once its bell rings. At the end the game publishes its viewing key, and one command rebuilds every bell and every prize from the chain.

![Live game d1 on Zcash testnet, three bots holding land before bell 4](docs/board.png)

**Video (88 s):** [docs/dala-trailer.mp4](docs/dala-trailer.mp4). A real bid placed from the public site, paid on testnet, locked until the bell and then checked.

## A real game, already played

Game **r1** ran on Zcash testnet on 20 December 2026, 04:15 to 04:47 Astana time: 6 bells, 5 minutes each, two bot riders and one human banner paying through the site's own payment link.

| Place | Banner | Points | Prize |
|---|---|---|---|
| 1 | Bot Saiga | 5 | 0.00582 TAZ |
| 2 | Aru | 3 | 0.00291 TAZ |
| 3 | Bot Burkit | 2 | 0.00097 TAZ |

- A move paid from the site's QR link: `7a74aa3c9c015b7baae75de3cf78bb622eb37c925ba92cfcc7509601ba5a9e50`
- The prize payment, all three winners in one shielded transaction: `742f11827ec2f9f6353d93043c1f30887ba1a37215006418c9e1ebaa896d77d4`
- The kazan's viewing key, birthday `4763720`:

```
uviewtest182fetdnq8h8ygs4lu9zqz3dha0qc2tqjjuqwe2wc690ly4aq7h8esjzzzakde4x7m522738ujt7lga6ph20u7su8zmy86qvg92kvj32cs2xzk368y4nhl44lus4sk9rr3y2p6pmfrudq6eh8a93vz58ky99uqsz4k7ugwlyrejg9y6jql7k23ujxcvnwpdumms9dpx2gnl5uf72svuac6l4juk8ly4r9xd73u7wh9p5zxum5hp9l42e7xeghglnlpm459nzspqkfl3wmgqr67al4jz9hexp3s82746vnxmscnpr5cwgmvss5e4mf509h4depcrrsuj8zusvez5c8847fm8d48aq9ngarp2uf0amxhh5vwlkhnrt4glg65ujskju50ufgthqy9l5zkqhazhheey3asy6ajqxqck2jw6ywfpxkesjkhd6a0ucu4fsluacj2x8gvpe7gm4t079lmfhq0l7jwprgtgr039tyxraegavm9srm9mhv
```

Anyone can replay it:

```bash
npm run verify -- uviewtest182fetdnq8h8ygs... 4763720
```

```
6 bids over 6 bells, kazan 0.01 TAZ
prizes the rules give vs. prizes the kazan sent:
  Bot Saiga      owed 0.00582      sent 0.00582  MATCH
  Aru            owed 0.00291      sent 0.00291  MATCH
  Bot Burkit     owed 0.00097      sent 0.00097  MATCH
Every prize matches the public rules.
```

## Live game, Sunday 20 December

Game **d1** is announced on chain: 16 bells, one every 30 minutes, from 13:00 to 21:00 Astana time (08:00 to 16:00 UTC), minimum bid 0.001 TAZ. Three bot riders play from the start. Open https://dala-steppe.vercel.app, get test coins from https://faucet.testnet.valargroup.dev and ride.

At 14:39 Astana time a bid of 0.005 TAZ on Altyn Tau was placed from the public site and paid from a Zcash wallet (txid `e9202a9b8255d8f783fcedb73957e0a33ae60e5a5fde7177e338e61b729dd710`). It stayed hidden as bid `5MW4` until bell 4 at 15:00, then opened, counted, and took the region. You can see it in the bell 4 table on the site's check page.

## How to play

1. **Pick a region. Bid in secret.** Tap a region on the map of Kazakhstan, add coins, name your banner and paste the address where winnings should go. The game seals your move in the browser and gives you a payment link and QR code for Zingo or any Zcash wallet.
2. **The bell rings.** All moves of that bell open at once.
3. **Highest bid takes it.** To take a region you must bid more than its strength, and your flag goes up there. Coins you add to your own region make it stronger. If two challengers tie at the top, nobody takes it.

Altyn Tau in the middle is worth 3 points, the six cities are worth 2, every other region 1. Every coin goes into the kazan, and the top three banners split it 60 / 30 / 10 when the last bell rings.

Open the practice round with `?practice`. The start screen lets you pick 2 to 8 bots, their level (easy, normal or hard) and the bell length, or set them in the link: `?practice&bots=6&level=hard&bell=20`. Everyone, you included, gets a purse of 0.02 TAZ for the whole game, so going all in on one region leaves you nothing for the rest. Hard bots chase the leader's land and guard their own best regions. In practice the bell rings early as soon as you and every bot have moved: practice moves skip the time-lock, since there is nothing to hide from bots. Live games always wait for the bell, because nobody can open a time-locked move before its drand round.

## Why this needs Zcash

A game of simultaneous hidden moves needs two things that ordinary chains do not give you:

- **A sealed channel nobody can read early.** Each move is a shielded payment with a 512-byte encrypted memo. The memo itself is time-locked to the drand round of the coming bell, so it cannot be opened before the bell by anyone, including the referee that receives it.
- **Payments that do not reveal the player.** Shielded inputs hide who sent each move. Players are known only by the banner they choose and a payout address they control.

Zcash already has both: shielded payments with memos, and viewing keys for after-the-fact audits. DALA is built on exactly those pieces and nothing else on chain.

## How a move travels

```
browser                       Zcash testnet                    referee (laptop)
-------                       -------------                    ----------------
tile + banner + payout addr
  -> tlock to drand round R
  -> memo DALA1|turn|tag|seal
  -> ZIP-321 link / QR  ----->  shielded payment to the kazan
                                (sender hidden, memo encrypted)  sees a sealed bid,
                                                                 counts it, cannot open it
                     bell rings, drand publishes round R
                                                                 opens every bid of
                                                                 the bell, applies rules,
                                                                 shows the new map
last bell:                                                       pays the top three in one
                                                                 shielded transaction and
                                                                 publishes its viewing key
```

### Formats

- **Move memo:** `DALA1|<turn>|<tag>|<sealed>`. The tag is 4 random characters so a player can spot their own bid. `<sealed>` is base64url of a compact tlock envelope: `[version][drand round][age header body][mac][ciphertext]`. The constant age header and the quicknet chain hash are stripped and rebuilt on open, which takes a sealed move from about 360 to about 200 bytes.
- **Inside the seal:** `[tile u8][receiver typecode][43-byte shielded receiver][banner, up to 14 characters]`. A full Unified Address does not fit next to the seal, so the browser keeps only its newest shielded receiver and the referee rebuilds a one-receiver Unified Address from it (ZIP-316, F4Jumble included).
- **Game announcement:** the kazan sends itself `DALAG|<id>|<start>|<seconds per bell>|<bells>|<min bid>`, so the rules sit on chain under the same viewing key as the moves.

### Which moves count

A move counts for its bell when it was mined in a block timestamped before that bell, was sealed to that bell's drand round, and paid at least the minimum bid. In the last minutes before a bell the game seals new moves for the following bell, so a payment still in flight does not miss. A move that does not count still pays into the kazan.

## What stays private, what becomes public

| | During the game | After the last bell |
|---|---|---|
| Who sent a move | hidden (shielded) | hidden (shielded) |
| Which tile, how much | hidden until its bell, then public | public |
| Banner | public after its bell | public |
| Payout address | known to the referee after the bell, never shown on the site | visible to anyone holding the viewing key |
| Player wallet balance and history | never touched | never touched |

Use a fresh address from your wallet as the payout address. It is the only link between your wallet and the game.

## Trust model

**The referee cannot** read a move before its bell (time-lock), see who sent it (shielded), invent moves (every move is a payment to the kazan), or change the result without being caught (the viewing key lets anyone replay every bell).

**The referee can** hold the kazan until the end, go offline, or refuse to pay. All three are visible: the site, the viewing key and the verifier show exactly what was owed. This is a custodial game on testnet coins, and it says so.

**You also trust** the drand quicknet network (a threshold network run by the League of Entropy) to publish rounds on time and not early, and Zcash block timestamps to be roughly honest about when a move was mined.

## Try to cheat

Every row is a way to cheat and the test that shows it fails.

| Who cheats | How | What happens | Test |
|---|---|---|---|
| A player | Sees other bids, then bids after the bell | A move mined after its bell stays off the board (its coins still go to the pot) | `test/game.test.ts`: should keep a move mined after its bell off the board but in the pot |
| A player | Seals a bid to another bell's drand round to open it early | The move is ignored | `test/game.test.ts`: should ignore a move sealed to the wrong drand round |
| A player | Bids below the minimum | It never takes land | `test/game.test.ts`: should ignore a move below the minimum bid on the board |
| A player | The same payment shows up twice | It counts once | `test/game.test.ts`: should count a payment the wallet lists twice only once |
| The referee | Opens a bid before its bell | Impossible: drand has not published the key yet | `test/seal.test.ts`: should open a move after its round and refuse before |
| The referee | Re-posts an old game to pay it twice | The game that starts last always wins | `test/rotation.test.ts`: should not switch back when an older game is posted again later |
| The referee | Changes a result | `npm run verify` rebuilds every bell from the chain with the viewing key and shows the difference | `src/cli/verify.ts` |

## Check a game yourself

When the last bell is settled, the site's "Check it yourself" page shows the kazan's viewing key. Then:

```bash
npm run verify -- <viewing key> <birthday>
```

The verifier syncs a watch-only copy of the kazan, opens every bid with drand, replays every bell with the same code the referee runs, and compares the prizes the rules give with the prize payment the kazan actually sent. It prints MATCH or MISMATCH for each winner.

## Run it yourself

Requirements: Node 22, and for the testnet referee a build of [zingolib-cli](https://github.com/zingolabs/zingolib).

```bash
git clone https://github.com/SuWh1/DALA && cd DALA
npm ci
npm test
```

**Practice locally** with a simulated referee (real time-lock, fake chain):

```bash
SIMULATE=1 PORT=8788 npm run referee   # terminal 1
npm run dev                             # terminal 2, open http://localhost:5173
```

Or open any deployed copy with `?practice` to play a full round against bots inside the browser.

**Run a real testnet game:**

```bash
export ZINGO_BIN=/path/to/zingolib-cli DALA_DATA=../DALA-data   # wallets live outside the repo
npm run vault -- address              # creates the kazan wallet and prints its address
# send it test coins, for example from https://faucet.testnet.valargroup.dev
npm run bot -- create Kulan Burkit    # optional bot riders, each with its own wallet
npm run vault -- fund 0.006 5 <bot addresses...>

ANNOUNCE="d1|2026-12-20T13:00:00+05:00|30|16|0.001" npm run referee
npm run bot -- run Kulan Burkit       # in another terminal
cloudflared tunnel --url http://localhost:8787
```

Put the tunnel URL in the `rewrites` of `vercel.json` and deploy (`npx vercel --prod`). The referee posts the game announcement once, opens the bids after every bell, pays the winners and publishes the viewing key on its own.

Settings (environment): `LAST_CALL` seconds before a bell when new moves go to the next bell (default 180), `REVEAL_DELAY` seconds the referee waits after a bell before opening the bids (150), `PAYOUT_FEE` zatoshis kept for the prize transaction fee (30000), `FAUCET_CAP` daily claims for the built-in coin tap (0, which keeps it off), `WALLET_MAX_AGE_MS` how long one zingolib-cli process may run before the referee restarts it and waits for a fresh sync (900000), because zingolib can stop syncing after a network outage while it keeps answering. `ROTATE` (`bells|minutes|minTaz|breakMinutes|untilISO`, off by default) makes the referee announce the next game once a game is over, paid and the break has passed, until the last day; run the bots with `BOT_STAY=1` so they keep riding from game to game.

## Project layout

```
src/core      rules, board, memo format, time-lock seal, replay. Shared by the referee, the verifier and the browser.
src/referee   zingolib-cli session, engine, HTTP server, simulator, coin tap
src/cli       vault, bot and verify commands
web/          the game: Vite and plain TypeScript, an SVG map of Kazakhstan as a floating island, sampled sound effects
scripts/      gen-map.ts cuts the map into the 37 regions of the board
e2e/          Playwright tests that play practice rounds on desktop and phone, plus a real-game flow with a mocked referee
test/         node:test suites, including ZIP-316 test vectors and a real drand round trip
```

The core is pure: `replay()` rebuilds a whole game from the payments the kazan received, so the referee, the verifier and the in-browser practice round all run the same rules.

## Tests

```bash
npm test            # 120 unit tests
npm run e2e         # 67 Playwright tests in Chrome: full practice rounds on desktop and phone, plus a real-game flow
npm run typecheck
npm run build
```

## Limitations

- Testnet coins only. Real-money play is out of scope.
- The kazan is custodial until the last bell.
- During the event the referee runs on a laptop behind a Cloudflare quick tunnel. If it sleeps, the map stops updating, but moves keep arriving on chain and are counted when it wakes.
- The cut-off uses block timestamps, which miners can skew by a few minutes.
- One game at a time per kazan wallet.
- The payment link follows ZIP-321. It was tested by paying it with zingolib-cli, the engine inside Zingo. A wallet that drops the memo from a payment link sends coins that cannot count.
- The built-in coin tap is off by default and keeps its limits in memory.

## Credits

Map outline from Natural Earth (public domain). Sound effects from uisfx (CC0). Fonts: Lilita One and Rubik (SIL Open Font License).

## Team

- Name: [SuWh1](https://github.com/SuWh1)
- Role: solo builder (game design, code, tests, video)

Built for Zcash Build Weekend Kazakhstan, December 2026. The code was written during the event: the first commit is from 20 December 2026, 03:43 Astana time. Reused open-source parts: zingolib by Zingo Labs (wallet), tlock-js with the drand quicknet network (time-lock), qrcode, bech32 and @noble/hashes, Vite and Playwright, plus the map, sounds and fonts listed under Credits.

## AI disclosure

The code, tests, design and docs were written with Claude Code (Anthropic) as a coding agent, directed and reviewed by the author. The trailer voice is Kokoro-82M, an open-source text-to-speech model.

## License

MIT
