# ZentrixHosting

A self-hosted web panel for running Minecraft servers with your friends, in the spirit of PufferPanel. Install a modpack from **Modrinth** or **CurseForge** in a few clicks, add mods, and manage everything from your browser.

## Features

- **Modpacks from Modrinth and CurseForge**: search, pick a version, install. CurseForge packs use the author's official server pack when there is one. Client-only files in Modrinth packs are skipped.
- **Plain servers**: Vanilla, Paper, Fabric, Forge and NeoForge, any version.
- **Mods and plugins**: search both sites, install with dependencies, turn mods on and off, check for updates and update in one click. Mods you uploaded yourself are recognised on Modrinth and CurseForge where possible.
- **Java handled for you**: the right Eclipse Temurin version (8, 17, 21 or 25) downloads automatically.
- **Live console** with Tab completion (commands, arguments, online players, typo fixes), CPU and memory use, and who is online.
- **File manager**: browse, edit, upload, download, rename and delete.
- **Players**: whitelist, operators, kick, ban.
- **Backups**: on demand or scheduled, with restore and download.
- **Schedules**: daily restarts with a chat warning, backups every few hours, stop when nobody is online, or any command.
- **Friends**: invite links, a register page where you approve each person, and four roles (Owner, Admin, Moderator, Player). Every account can make one server of its own, which only that account, the owner and admins can see.
- **Discord notifications** for crashes, backups and players joining.
- Insights for the owner: who visits, from which country and device, how long they stay, and how fast the panel answers. All of it stays on your machine.
- Sign-in codes by email, optional two-factor sign-in with an authenticator app, lockout after wrong passwords, and optional HTTPS with your own domain.

## Install

You need a machine running **Ubuntu 22.04 or 24.04** (Debian 12 also works) with at least 4 GB of RAM. Big modpacks like Divine Journey 2 want 8 GB or more for the server alone.

```bash
curl -fsSL https://raw.githubusercontent.com/kappader4/zentrixhosting/main/install.sh | sudo bash
```

When it finishes, open the address it prints (for example `http://192.168.1.40:8080`) and create your owner account with the **setup code** the installer shows. To see the code again: `sudo cat /var/lib/zentrixhosting/setup-code`.

The installer sets up Node.js, a `zentrix` system user, a systemd service, and opens ports 8080 and 25565–25600 if the `ufw` firewall is on.

### Options

Pass options after `bash -s --`:

```bash
# Use another port for the panel
curl -fsSL https://raw.githubusercontent.com/kappader4/zentrixhosting/main/install.sh | sudo bash -s -- --port 9000

# Serve the panel on https://panel.example.net (point the domain at your server first)
curl -fsSL https://raw.githubusercontent.com/kappader4/zentrixhosting/main/install.sh | sudo bash -s -- --domain panel.example.net
```

### Servers on the SSD, backups on a hard drive

Game servers live in `/var/lib/zentrixhosting-games`, on the drive Ubuntu is installed on. That should be your fastest one. To keep backups on another drive, mount it (for example at `/mnt/hdd`) and run the installer with:

```bash
sudo bash install.sh --backups /mnt/hdd
```

It moves the backups you already have, and later updates remember the choice. If that drive is not connected, the servers still run and only backups stop.

### Update

Run the install command again. Your servers, worlds and settings stay.

### Uninstall

```bash
sudo bash /opt/zentrixhosting/uninstall.sh          # keeps servers and backups
sudo bash /opt/zentrixhosting/uninstall.sh --purge  # deletes everything
```

## Getting started: Divine Journey 2 with friends

1. **Add a CurseForge API key.** CurseForge requires one, and it is free: sign in at [console.curseforge.com](https://console.curseforge.com), create a key, and paste it in **Settings → Mod sources**. Modrinth needs no key.
2. **New server → CurseForge modpack**, search "Divine Journey 2", pick the newest version, give it 8–10 GB of memory, accept the EULA, and install. Java 8 is installed for you.
3. Watch the console. The first start of a big pack takes a few minutes.
4. **Let friends in.** On your router, forward TCP port 25565 to this machine. The dashboard shows your public IP, which the panel looks up through api.ipify.org. To show a domain instead, enter it in **Settings → Address friends use**. No router access? See the [playit.gg](https://playit.gg) and [Tailscale](https://tailscale.com) notes on the Node page.
5. **Invite friends to the panel** (optional) from **Friends & users**. Each friend can make one server of their own, with up to 4 GB of memory (change this in Settings). With the Player role they can also start the servers you share with them.

### If a CurseForge pack has mods that need a manual download

Some mod authors block downloads through other apps. The panel never works around that. After the install, the Mods tab lists those mods with links: download each file and upload it into the `mods` folder in the Files tab.

## Sign-in codes by email

Every account has an email address. Accounts from before this version are asked for one at their next sign-in. To have the panel send a code to it at each sign-in, it needs a mail account to send from:

1. Make an app password for your mail account. Gmail: [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) (needs 2-step verification). iCloud: [account.apple.com](https://account.apple.com), App-Specific Passwords.
2. In the panel, open Settings, Email codes at sign-in, pick your provider and fill in the form.
3. Type in the test code you get. The codes are on for everyone from then on.

If the mail account ever stops working and nobody can sign in, run `sudo touch /var/lib/zentrixhosting/no-email-codes` on the server. Codes are off while that file exists.

## Where things live

| What | Where |
| --- | --- |
| Panel code | `/opt/zentrixhosting` |
| Servers and worlds, one folder per Linux user | `/var/lib/zentrixhosting-games` |
| Settings and users | `/var/lib/zentrixhosting` |
| Backups | `/var/lib/zentrixhosting/backups` |
| Java runtimes | `/var/lib/zentrixhosting/java` |
| Service settings | `/etc/zentrixhosting.env` |
| Logs | `journalctl -u zentrixhosting -u 'zentrix-game@*' -f` |

## Security notes

- The register page only creates a request. Nobody gets in until the owner approves them, and you can turn the page off in **Settings → Security**.
- Sign-in, registration and two-factor codes are rate limited. Passwords are stored as scrypt hashes and session tokens as SHA-256 hashes.
- **Every game server runs as its own Linux user**, locked in with systemd. A malicious mod, plugin or modpack cannot read the panel's accounts, the CurseForge key, the backups or the other servers. The panel treats everything a game server sends as untrusted.
- **Game servers cannot open connections to your home network** or to other programs on the same machine, only to the internet (over IPv4). Players can still join from both. A plugin that needs a database on this machine or on your network will not work.
- **A malicious mod can still do harm inside its own server**: damage its world, or use your internet connection. The panel and Ubuntu keep 1 GB of memory and go first on the CPU, and when less than 5 GB of disk space is left, the server that wrote the most is stopped. Game servers also cannot send email or UDP traffic of their own, or open floods of connections. Only install mods from sources you trust, and keep backups.
- **The panel itself cannot open connections to your home network either.** A separate network for the server is still safer.
- **An older account without a confirmed email** can only get one after the owner confirms it, so a stolen password is not enough to take it over.
- **Everyone with an account can run code inside their own server**, because mods, plugins and JVM flags are code. It stays inside that server, with the limits above, but only approve people you know. Admins can do this on every server.
- With `--domain`, the panel has no open port of its own. Only Caddy reaches it, and Caddy's control port is off.
- Without `--domain`, the panel uses plain HTTP. That is fine on your home network. Do not forward port 8080 to the internet; use `--domain` for HTTPS, or Tailscale, if you want to reach the panel from outside.

## Development

```bash
npm install
npm run dev     # http://localhost:8080, data in ./data
npm test        # attacks a throwaway panel on this machine
```

Set `ZENTRIX_DATA`, `ZENTRIX_PORT` and `ZENTRIX_HOST` to change where it stores data and listens. On Windows the `java` on your PATH is used; on Linux, Temurin is downloaded per Minecraft version.

## License

MIT

Countries are looked up in a list from [DB-IP](https://db-ip.com) (CC BY 4.0).
