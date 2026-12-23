# Putting the server on Oracle's free machine

About Oracle's side of this: menus change, so a button may have a slightly different name. Never share passwords, card details, the private key file or the server's `.env` file with anyone, including AI tools.

## Know this first

- **Oracle may take back a machine that is mostly idle.** Its rule covers machines that use under 20% of their processor and network for 7 days. A small Sudoku server will be that quiet, so expect it could happen. Download backups regularly (step 6). The game and daily puzzles keep working without the server.
- Oracle asks for a card to confirm who you are. Stay on the free account and don't upgrade it. Choose only things marked **Always Free-eligible**.
- Always Free has no guaranteed uptime and no support beyond forums.

## 1. Oracle account (you)

Sign up at [oracle.com/cloud/free](https://www.oracle.com/cloud/free/). Pick the home region nearest to most players. **It can't be changed later**, and free machines only exist there.

## 2. The machine (you)

In the Oracle console open **Compute > Instances > Create instance**.

1. Name: `sudoku`.
2. Image: **Canonical Ubuntu 24.04** (not "Minimal").
3. Shape: **VM.Standard.E2.1.Micro**, marked Always Free-eligible.
4. Networking: create a new virtual cloud network with a public subnet, and assign a public IPv4 address.
5. SSH keys: choose **Generate a key pair** and download the **private key**. Keep it outside the project folder, for example `C:\Users\tyler\.ssh\sudoku-oracle.key`. This is the only chance to download it.
6. Create, wait for **Running**, and write down the public IP address.

## 3. Let web traffic in (you)

On the instance's page open its subnet, then the **Default Security List**, and choose **Add Ingress Rules**. Add two rules, both with source `0.0.0.0/0` and protocol TCP: destination port `80`, and destination port `443`. Leave the existing rule for port 22.

## 4. A free address (you)

Sign in at [duckdns.org](https://www.duckdns.org), pick a name such as `sudoku-for-fun`, and enter the machine's public IP address as its "current ip". Players never see this address.

## 5. Install (you, or an AI tool with your permission)

In PowerShell on your PC, with your own IP address:

```powershell
icacls $HOME\.ssh\sudoku-oracle.key /inheritance:r /grant:r "${env:USERNAME}:R"
ssh -i $HOME\.ssh\sudoku-oracle.key ubuntu@YOUR-IP
```

Then on the server:

```bash
git clone https://github.com/tylersheehy/sudoku.git
cd sudoku
sudo server/deploy/setup.sh YOUR-NAME.duckdns.org
```

The first build is slow on a machine this small. Afterwards `https://YOUR-NAME.duckdns.org/health` should show `{"ok":true}` in a browser.

## 6. Looking after it

- **Backups:** the server makes one every night and deletes them before they are 14 days old. Copy the newest to your PC every week. The script also deletes your older copies, which the privacy policy depends on:
  `powershell -ExecutionPolicy Bypass -File tools/download-backup.ps1 -Address YOUR-NAME.duckdns.org -Key $HOME\.ssh\sudoku-oracle.key`
- **Updating:** on the server, `cd sudoku && git pull && sudo server/deploy/setup.sh`. Players' data and sign-ins are kept.
- **Reported names:** `cd sudoku/server/deploy && sudo docker compose exec server server reports`, then `hide NUMBER` or `restore NUMBER` in place of `reports`.
- **Restoring a backup** (also after moving to a new machine), from `sudoku/server/deploy`:

  ```bash
  sudo docker compose stop server
  sudo docker compose cp /path/to/sudoku-DATE.db server:/data/restored.db
  sudo docker compose run --rm --no-deps -u 0 --entrypoint sh server -c \
    'mkdir -p /data/old && mv /data/sudoku.db* /data/old/ ; mv /data/restored.db /data/sudoku.db && chown -R 10001:10001 /data'
  sudo docker compose start server
  ```

  The replaced database stays in `/data/old`. Delete it within 14 days, once the restored one works. Players sign in again if the new machine has a new key.
