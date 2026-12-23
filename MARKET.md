# Usernames, the wallet and Boogment

The rules live in `market.py`, the list of finishes and the names Boogram sells in `names_catalog.json`, the database work in `market_api.py`. Every price and chance on screen comes from the server.

**These collectibles are not on a blockchain.** The app calls an upgraded username an NFT because it is one of a kind, has a number and an owner, and can be sold. The record of that lives in Boogram's own database. It cannot be moved to TON, Fragment or any other place, and Boo cannot be paid out as money. The page of every collectible username says where the record is kept.

## Usernames

| Kind | How to get one | What can be done with it |
| --- | --- | --- |
| Free | One per person, 5 to 25 characters. Taking another one releases the old one | Change it any time |
| Collectible | Upgrade the free one, or win one at an auction, from 3 characters | Hide, make it the main one, give away, sell |

- A person can be found by the main username and by every collectible that is not hidden. `/@name` opens a profile, `/@name?boo` offers to send Boo.
- The main username cannot be given away. The app asks for a replacement first.
- After an upgrade the free place is empty again, so another free username can be taken.
- Reserved, blocked and impersonating names follow `username_policy.json`. Names with a protected brand in them cannot be upgraded or auctioned.

**Price of an upgrade**, which is also the first bid for a name nobody has: 3 characters 3,000 Boo, 4: 1,000, 5: 400, 6: 250, 7 to 9: 150, longer: 100.

**Finishes** out of 1000: Chalk 190, Bubblegum 170, Jelly 150, Candy Cane 120, Polka Dot 100 (common), Copper 80, Foil 70 (uncommon), Glass 40, Neon 35 (rare), Gold 20, Lava 13 (epic), Galaxy 7, Hologram 5 (legendary). Ectoplasm is mythic: 4 out of 1000, and only at auctions. The backdrop and symbol are the same as for gifts. An upgrade is a provably fair roll, like every roll in [GIFTS.md](GIFTS.md).

## Boogment

Upgraded gifts and collectible usernames can be sold in two ways.

| | Fixed price | Auction |
| --- | --- | --- |
| Length | until it is sold | 1, 6, 24 hours, 3 or 7 days |
| Price | 10 to 1,000,000 Boo | a starting price, and a buy-now price if the seller wants one |
| Taking it back | any time | only before the first bid |

- **Fee**: 5% of the final price, paid by the seller. It leaves the game.
- **Next bid**: at least 5% more than the last one. The Boo of a bid leave the wallet at once and come back when someone bids more.
- **Last minutes**: a bid in the last 5 minutes moves the end to 5 minutes later.
- **Offers**: anything collectible that is not on sale can get an offer of at least 30% of its estimate. The Boo are held for up to 72 hours. A sale, a refusal or the end of the time returns them.
- **Free names**: a name nobody has can be claimed with a first bid. That starts a 24 hour auction.
- **Names of the house**: Boogram keeps `BOOGMENT_LOTS` auctions of its own open (8), starting at 40% of the usual price. They show the better of two random looks. A name nobody wanted becomes free again.
- A thing on sale is locked: it cannot be levelled, melted, staked, given away or sold twice.

The estimate next to a thing is a hint for the wallet. The shop never buys usernames, so no Boo can be made out of an estimate.

Auctions close on time by a timer that sleeps until the next one ends. If the service was asleep or restarted, the first visit to Boogment closes everything that is overdue.

## History of owners

Every upgrade, gift, sale and win adds a line to `deeds`. Its fingerprint is SHA-256 of the previous fingerprint and the new line, so an old line cannot be changed without breaking all the later ones. The app recomputes the whole history on the phone, and remembers the last fingerprint it saw. This shows careless or quiet edits; it is not a blockchain and does not protect from someone who controls the server and rewrites everything.

## Wallet

- `POST /api/wallet/send` passes Boo to another person: 1 to 100,000 at a time, with a note. It arrives as a card in the chat.
- The balance card turns over and shows a QR code with the link `/@name?boo`.
- The bar shows what everything is worth: free Boo, gifts, Boo in bids and offers, usernames.

Boo can now pass from person to person. If you sell Boo for money, that makes it easier to trade them outside the app. Think about limits and rules before turning purchases on.

## Safe repeats and two people at once

Actions use the same request keys as gifts. Everything that touches two people first locks one shared row (`market_state`), so deals run one after another, a thing cannot be sold twice and two deals cannot block each other.

## Settings

| Name | Meaning | Default |
| --- | --- | --- |
| `BOOGMENT_LOTS` | How many auctions of its own Boogram keeps open. `0` turns them off | `8` |

## Adding a finish

1. Describe it in `names_catalog.json`: names in three languages, tier, weight. The weights must add up to 1000.
2. Draw it: the material in `tools/gift3d/models.js` (gift `name`), and the flat version in `PAINT` in `static/js/letters.js`.
3. Run `python tools/gift3d/build.py` and the tests.

Letters are in `static/js/letters.js`, each one a few lines and arcs. They look the same on every phone because no font is involved.
