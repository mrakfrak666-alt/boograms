# Gifts: rules, odds and how to add more

The rules live in `gifts.py`, the list of gifts in `gifts_catalog.json`, the database work in `gift_api.py`. Every chance, price and value on screen comes from the server.

## What a player can do

| Action | What happens | Average return |
| --- | --- | --- |
| Upgrade | A regular gift gets a random model, backdrop, symbol and its own number | 95% of price + upgrade |
| Level up | +1 to +10, value ×1.06 to ×12.7. A miss costs the fee and one level; levels 3 and 7 are safe | 92% of the fee |
| New backdrop or symbol | One part is rolled again and always changes | looks only |
| Cauldron | 2 to 4 upgraded gifts become one. The only source of mythic models | 93% of what went in |
| Upgrader | 1 to 6 gifts, plus up to 10,000 Boo, for a chance at a chosen gift | 92% of the stake |
| Sell to the shop | 85% of the price for a regular gift, 80% of the value for an upgraded one | |
| Sell to people | Upgraded gifts go to Boogment for any price or to an auction, see [MARKET.md](MARKET.md) | 95% of the price paid |
| Wear, pin, hide, transfer | Show a gift next to your name, order the profile, pass a gift on | free |

No action pays off on average, so Boo cannot be produced by repeating one. Trading only moves Boo between people. `tests/test_gifts.py` checks this.

- **Upgrade price**: 40% of the gift price, at least 10 Boo.
- **Upgrader chance**: `0.92 × stake ÷ target`, from 1% to 80%. Mythic models cannot be targets.
- **Level chances**: 100, 95, 90, 80, 70, 60, 50, 45, 40, 35%.
- **Model weights** out of 1000: 200, 170, 150, 130, 110 (common), 90, 70 (uncommon), 45 (rare), 25 (epic), 10 (legendary). The mythic model has weight 0 outside the cauldron.
- **Free Boo**: `BOO_WELCOME` for a new account (300) and `BOO_DAILY` for seven days in a row (`25,35,45,60,80,100,150`).

## Gifts

| Gift | Price | Limit | Gift | Price | Limit |
| --- | --- | --- | --- | --- | --- |
| Sweet Donut | 15 | | Tiny UFO | 400 | 10,000 |
| Shroom Buddy | 25 | | Boo Console | 500 | 10,000 |
| Prickly Pal | 35 | | Crystal Heart | 750 | 8,000 |
| Plush Boo | 50 | | Hero Blade | 1,000 | 5,000 |
| Jack Lantern | 75 | | Dragon Egg | 1,500 | 3,000 |
| Cat Loaf | 100 | | Royal Crown | 2,500 | 2,000 |
| Jar of Storm | 150 | | Grand Diamond | 5,000 | 1,000 |
| Pocket Planet | 200 | | Black Hole | 10,000 | 500 |
| Lava Lamp | 300 | | | | |

Each has 11 models: 187 in total, with 21 backdrops and 21 symbols.

## Checking a result

1. Before a roll the server shows `sha256(server_seed)`.
2. The phone sends its own `client_seed` with the request.
3. The answer reveals `server_seed`. Roll number `n` (from 0) is the first 13 hex digits of `HMAC-SHA256(key = server_seed, message = "client_seed:n")` divided by 2^52.

The app repeats this for every roll and warns if anything differs. In levelling, roll 0 below the chance is a win.

In the upgrader the player may cut the green part of the wheel into 1 to 5 equal zones and turn them. The pointer stops at `roll 0 - chance / 2` of a turn (clockwise from the top), and zone `k` is centred at `turn + k / zones`. The zones always cover exactly `chance` of the wheel, so the layout never changes the odds. With one zone at the top this is the same as "roll below the chance". The server rule is `lands_in_zone` in `gifts.py`; the phone repeats it for the layout it sent.

## Safe repeats

Each action carries a random `key`. The result is stored in `gift_ops` in the same transaction that takes the payment, so a repeated request returns the saved result. The wallet row is locked first, which puts all actions of one player in a queue.

## Adding a gift

1. Draw it: `tools/gift3d/scenes/<id>.glsl` (a signed-distance scene) and its palettes in `tools/gift3d/models.js`. Copy a similar gift to start.
2. Add it to `gifts_catalog.json`: names in three languages, price, `supply` (or `null`), 11 models with the same weights as the others.
3. Build: `python tools/gift3d/build.py`, then `python tools/gift3d/render.py gifts <id>` for the still pictures.
4. Run the tests: they catch missing pictures, names and wrong weights.

Changing prices or weights changes the value of gifts people already own. A gift on sale is locked until it is sold or taken back.
