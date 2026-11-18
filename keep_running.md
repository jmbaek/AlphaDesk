# Keep Alpha Desk running

Alpha Desk is installed as a macOS **LaunchAgent** so it stays up without an open Terminal or Cursor window. It starts when you log in and restarts if the process crashes.

## What was set up

- Production server: `next start` on port **3001**, bound to `0.0.0.0` (this Mac and LAN).
- LaunchAgent label: `com.jbaek.alpha-desk`
- Job file in the repo: `scripts/com.jbaek.alpha-desk.plist`
- Installed copy: `~/Library/LaunchAgents/com.jbaek.alpha-desk.plist`
- Node binary: `/usr/local/bin/node`
- Working directory: `/Users/jbaek/Documents/AlphaDesk`
- `KeepAlive` and `RunAtLoad` are on, with a 10-second throttle so a crash does not tight-loop.

macOS would not let launchd execute a shell script from `Documents` (`Operation not permitted`). The agent therefore launches **Node directly** against `node_modules/next/dist/bin/next`. `scripts/alpha-desk-start.sh` is still there for a manual start.

## Open the app

- Local: [http://localhost:3001](http://localhost:3001)
- LAN: `http://<this-Mac’s-IP>:3001`

## After you change code

The LaunchAgent serves the last **production build**. Dev-mode `npm run dev` is not what stays running.

```bash
/Users/jbaek/Documents/AlphaDesk/scripts/alpha-desk-restart.sh
```

That runs `npm run build`, then `launchctl kickstart -k` to bounce the job.

Do not leave `npm run dev` on port 3001 at the same time. The agent needs that port.

## Logs

- `~/Library/Logs/AlphaDesk/stdout.log`
- `~/Library/Logs/AlphaDesk/stderr.log`

## Check that it is running

```bash
launchctl print gui/$(id -u)/com.jbaek.alpha-desk | grep "state ="
lsof -nP -iTCP:3001 -sTCP:LISTEN
curl -sS -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3001/
```

You want `job state = running`, a listener on 3001, and HTTP `200`.

## Reinstall / stop / start

Reinstall (copies the plist and kickstarts):

```bash
/Users/jbaek/Documents/AlphaDesk/scripts/alpha-desk-install.sh
```

Stop (until next login, or until you install again):

```bash
launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.jbaek.alpha-desk.plist
```

Start again after a stop:

```bash
w
```

## Daily universe score (7:00 AM)

A second LaunchAgent, `com.jbaek.alpha-desk.universe`, scores the full ~1,000-name Screener universe **once a day at 7:00 AM** local time.

It writes:

- `data/universe/universe-YYYY-MM-DDTHH-mm-ss.json` — timestamped snapshot
- `data/universe/latest.json` — pointer to the newest file

Screener, Top Rated, Market Quant lists, Watchlist Quant, Portfolio Quant, and Earnings use that snapshot when you open the page. They do not rescore Yahoo on every visit.

The Mac must be **on and awake at 7:00 AM**. If it is asleep, launchd usually runs the job after it wakes.

Run it now:

```bash
cd /Users/jbaek/Documents/AlphaDesk
npm run universe:daily
```

Logs:

- `~/Library/Logs/AlphaDesk/universe-stdout.log`
- `~/Library/Logs/AlphaDesk/universe-stderr.log`

Unload the daily job:

```bash
launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.jbaek.alpha-desk.universe.plist
```

## Limits

- The Mac must be **on**. Sleep pauses the server unless you prevent sleep.
- Logging out and back in starts it again. A reboot also starts it after you log in.
- `npm install` or moving Node off `/usr/local/bin/node` requires updating the plist and reinstalling the agent.
- Personal data stays in `data/store.json`. Cache stays in `data/cache/`. Daily ranks stay in `data/universe/`. None of these depend on Terminal being open.
