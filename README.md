# Mind the Gap

A head-to-head guessing duel. Both players get the same question, name a number, then call how sure they are.

| Call | Lands if the answer is within | Points |
| --- | --- | --- |
| Ballpark | half to double your guess (years: 25 either way) | 1 |
| Close | 25% (years: 10) | 2 |
| Dead on | 10% (years: 3) | 3 |

Miss your call and your rival gets 1. The last of seven rounds counts double.

- **Today's seven:** one solo try a day at the same seven questions as everyone else, with a score to share. A miss costs a point. The date comes from the player's own device.
- **Play live on two phones:** one player opens a room and sends the link or code. Both get each question at the same moment, and once one locks in, the other has 10 seconds. There is no sabotage.
- **Party:** 2 to 8 phones. One player hosts and sends the code. A miss costs a point, half the players locking in starts a 10-second clock, and there is a leaderboard after each round. Phones that drop out rejoin with their score; the host's phone runs the match, so it has to stay open.
- **Play on one screen:** pass it back and forth. Each player can sabotage once per match by choosing the question.
- **Challenge by link:** play first, then send a link. Your friend plays the same questions and can send the result back. The match lives in the link, so there is no server.

Open `index.html` to play. Add questions at the **end** of `questions.js`; existing links refer to them by position.

After changing `style.css`, `questions.js` or `game.js`, change the matching `?v=` value in `index.html`. It makes browsers load the new file instead of mixing old and new ones from their cache.

The daily draws from the first `DAILY_POOL` questions (see `game.js`). Questions added after that only appear in matches until you raise it (in steps of 14), which reshuffles the schedule.

Answers were checked against web sources in December 2026. The national park count and the records can change.

Live mode (`live.js`) and party mode (`party.js`) use PeerJS 1.5.5, loaded from a public CDN when a room is opened. PeerJS's free public service introduces the phones, then they connect directly and exchange names and answers. Some networks block direct connections; link challenges work everywhere.
