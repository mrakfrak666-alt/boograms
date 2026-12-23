# Mini-games, Bootown and playing without a network

## Mini-games

| Game | What to do | Points for 1 Boo |
| --- | --- | --- |
| The Run | Run the streets, swipe to change lanes, jump and duck, collect coins and boosters | 40 |
| The Jar | Drop gifts; two of a kind melt into the next one, up to the black hole | 80 |
| The Tower | Tap to stack gift boxes; what hangs over is cut off | 12 |
| Match 3 | 75 seconds to line up three or more gifts | 160 |

One round brings up to 40 Boo. All games and walks share one allowance: it grows by `BOO_GAMES_DAILY` Boo a day (100), little by little, and holds two days' worth. When it is empty, records still count.

Every game has records of the week, of all time, and among the people you chat with. The week starts on Monday (UTC).

The numbers live in `games.py`; the app shows what the server tells it.

### Why the server does not trust a result

A round is played on the phone, so a result can be made up. The server cannot see that, but it can keep it from paying off:

- a round pays at most 40 Boo, and all rounds of a day at most the allowance;
- the score must fit the time: every game has a limit of points per second;
- the time of all rounds together cannot be longer than the time that has passed, a week at most;
- every round has a key of its own, so repeating a request pays once.

Someone who sends invented results gets what a person who plays every day gets, and a place in the table of records. Remove such a line from `arcade_scores` by hand if it bothers people.

## Bootown

A town on an island: a square with a fountain, streets with cars, a beach, a pier with a lighthouse, a big wheel. Up to five upgraded gifts walk along, and a collectible username hangs over the head in 3D letters.

- Coins on the streets are 1 Boo each. Three hidden boxes a day bring 10 Boo each and are marked on the map. When the allowance is empty, the coins disappear and the boxes wait.
- Doors lead to the gift shop, Boogment, the upgrader and the cauldron; machines in the arcade start the games.
- Toadstools throw you onto the roofs, scooters are free to take, the lighthouse starts fireworks for everybody.
- Up to 60 people see each other at once: names, gifts, stickers over the head. The server checks that the gifts belong to them. Nothing about walks is stored.
- The picture gets simpler by itself when the phone is too slow. A day in the town takes 12 minutes; the map lets everyone pick the time of day.

## Without a network

The service worker (`templates/sw.js`) keeps all files of the app, about 5 MB. An update loads only the files that have changed.

To put the app on a phone, open **Settings**, **Boogram on your phone**: it shows how much is downloaded and the steps for this phone. On an iPhone the icon on the home screen has storage of its own, so it has to be opened once while online.

**With an account**: the app opens with the chats, gifts and the newest messages as they were. Messages, photos and voice messages written without a network wait in the outbox and leave in the same order later. Rounds of the mini-games wait in the same way. Anything that needs the server, such as an upgrade or a bid, asks for a network. Signing out erases everything that was kept.

**Without an account**: "Play without internet" on the sign-in page starts a game of its own on the phone (`static/js/local.js`). It has 300 Boo, a gift, eight characters who chat, trade and walk in the town, and the same rules and chances as the server (`/offline.json`; `tests/test_frontend.js` compares both sides). Its Boo and gifts never reach an account.

**Without a server at all**: `python tools/build_offline.py` writes that game into `dist/` as plain files. See [DEPLOYMENT.md](DEPLOYMENT.md).
