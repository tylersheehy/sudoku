# Draft privacy policy and store answers for 1.2.0

**Not published.** Tyler agreed on 2026-12-23 to the 14 days and the server being in the United States. Only the date and the contact line are left. Once he approves the whole text, copy the first part over `privacy.md` and the second into `CHROMEWEBSTORE.md`, before 1.2.0 is released. The policy must be live before the update is sent for review.

---

# Privacy Policy for Sudoku for Fun

Last updated: [date]

You can play Sudoku for Fun without an account. Unless you choose to sign in, everything stays on your device and nothing is sent to us.

## What is saved on your device

Your games in progress, high scores, play statistics (such as games started and won), completed lessons and choice of theme are saved in the browser's extension storage.

## If you sign in

Signing in is optional. It adds a leaderboard for daily puzzles and keeps your progress the same on each computer you sign in on. When you sign in, our server stores:

- **An account number from Google**, so we recognize you next time. We do not ask Google for your name, email address or profile picture, and we do not receive them. Your browser sends us a short-lived code from Google, which we check with Google once and do not keep.
- **The leaderboard name you choose.** Other people can see it.
- **Your daily puzzle results:** when you started and finished, your time, hints, mistakes and each move you made. Moves are used to check that a result is real. Your name, time and number of hints can appear on the public leaderboard.
- **Your saved games, high scores, play statistics and completed lessons**, so they can follow you to another computer.
- **Names you report**, and that you reported them.

Our server also uses your internet address (IP address) for a short time to limit how many requests one connection can make. It is held in memory and not saved in our database. We do not keep a log of visits. If something goes wrong, an address can appear in a small technical error log on the server, which is overwritten as it fills up.

## How it is used and shared

This information is used only to run the leaderboard and keep your progress in step. It is not sold, used for advertising or used to track you. There are no analytics or ads. The extension does not read or change the websites you visit.

- **Google** handles the sign-in, under its own privacy policy.
- **Oracle Cloud** provides the computer our server runs on, in the United States. The information is stored there.
- Leaderboard names and results are public.

Our use of information received from Google follows the Chrome Web Store User Data Policy, including its Limited Use requirements.

Information is encrypted while it travels between your browser and our server.

## Deleting your data

- **Your account:** open Daily puzzles and choose to delete your account. This removes your account number, name, results, reports and saved games from the server straight away. It also disappears from our backup copies within 14 days.
- **Signing out** stops sending anything, but keeps your account.
- **Your device:** removing the extension from Chrome deletes what is saved on that device. It does not delete your account, so delete that first if you want both gone.

## Changes to this policy

If these practices change, this policy will be updated and the "Last updated" date changed.

## Contact

[Keep the contact line from the current policy.]

---

# Store answers

## Permission reasons

| Permission | Reason |
|---|---|
| `storage` | Saves the player's games, scores, statistics, completed lessons and theme, so a puzzle can be resumed later. |
| `identity` | Lets a player choose to sign in with Google, for the daily leaderboard and to keep progress the same on several computers. Used only after clicking "Sign in with Google". Asks for the `openid` scope only, not a name or email address. |
| `alarms` | Sends saved progress and finished daily puzzles again later if the first try fails, for example while offline. Used only when signed in. |

## Data collection form

Tick these, because the data leaves the device after signing in:

- **Personally identifiable information:** an account number from Google and a chosen public name.
- **Authentication information:** the sign-in code from Google and our own sign-in token.
- **User activity:** moves and times in daily puzzles, saved games, scores and statistics.
- **Location:** the form counts an IP address as location. Tick it, because request limits use the address, even though it is not stored.

The three certifications (no selling, no unrelated use, no use for lending) still hold.

## Also change

- Remove "Nothing is synced or transmitted", "never leaves the device" and "There are no network requests" from `CHROMEWEBSTORE.md`, and the matching privacy lines in the store description.
