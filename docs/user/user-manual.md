# Talaia user manual

Talaia is a dashboard that shows the status of your homelab services at a glance. It is meant to be your browser's start page.

> **Manual version:** `v0.12.0`. The panel has a side column with the summary, shortcuts to the services you choose and your own links to other sites, in groups. Each block shows its service's icon, which you can change. It shows data from AdGuard Home, Proxmox VE, Home Assistant, OPNsense, Portainer, WGDashboard, QNAP, a UPS through NUT, a printer over IPP and a Mosquitto broker, checks whether other network devices respond, and sends notifications through Telegram, ntfy or a webhook when a service changes state. See the [current limitations](#current-limitations).
>
> This manual is a translation of the [Spanish user manual](../usuario/manual-de-usuario.md), which is the reference. The project documentation is only in Spanish.

## Contents

1. [Installation](#installation)
2. [First start](#first-start)
3. [The dashboard](#the-dashboard)
4. [Administration](#administration)
5. [Adding a connection](#adding-a-connection)
6. [Editing and deleting connections](#editing-and-deleting-connections)
7. [Arranging the dashboard](#arranging-the-dashboard)
8. [Settings](#settings)
9. [Notifications](#notifications)
10. [Language and appearance](#language-and-appearance)
11. [Security and remote access](#security-and-remote-access)
12. [Backups](#backups)
13. [Troubleshooting](#troubleshooting)
14. [Current limitations](#current-limitations)

## Installation

### On Proxmox VE (recommended)

Run this as root in the shell of a Proxmox node:

```sh
curl -fsSL https://github.com/izakdev/talaia/releases/latest/download/talaia-proxmox.sh -o talaia-proxmox.sh
bash talaia-proxmox.sh install
```

It shows what it is going to create and asks for confirmation. It creates an unprivileged Debian container with 1 vCPU, 512 MB of RAM and 4 GB of disk, which starts with the node. The container does not need Internet access.

When it finishes, it shows **a link to create the administrator**. It works only once, and until it is used nobody else can create one.

**Most common options:**

| Option | Default | Purpose |
|---|---|---|
| `--ctid ID` | The next free one | Container ID |
| `--hostname NAME` | `talaia` | Container name |
| `--ip CIDR` and `--gateway IP` | DHCP | Static address, for example `--ip 192.0.2.50/24 --gateway 192.0.2.1` |
| `--bridge NAME` and `--vlan ID` | `vmbr0`, no VLAN | Network |
| `--storage NAME` | The first available one | Disk storage |
| `--port N` | `8080` | Talaia's port |
| `--cores`, `--memory` and `--disk` | 1, 512 and 4 | vCPUs, MB of RAM and GB of disk |
| `--yes` | | Don't ask for confirmation |

See them all with `bash talaia-proxmox.sh --help`.

> **If the node can't reach GitHub,** build the binary with `make dist`, copy `dist/talaia-linux-amd64` and `scripts/talaia-proxmox.sh` to the node, and run `bash talaia-proxmox.sh install --binary ./talaia-linux-amd64`.

### Updating

On the Proxmox node, with your container's ID:

```sh
curl -fsSL https://github.com/izakdev/talaia/releases/latest/download/talaia-proxmox.sh -o talaia-proxmox.sh
bash talaia-proxmox.sh update --ctid ID
```

It backs up the database and the binary, then updates. **If the new version doesn't start or a step fails, it goes back to the previous one on its own**, tells you which step failed and confirms which version is still running. Up to 3 backups are kept in `/var/lib/talaia/backups` inside the container.

To update the container's system:

```sh
pct exec ID -- bash -c "apt update && apt -y upgrade"
```

### From source

You need `git`, `make`, Go and Node.js 22 or later.

```sh
git clone https://github.com/izakdev/talaia.git
cd talaia
make build
./bin/talaia -listen :8080 -data ./data
```

Open `http://HOST_IP:8080`. Create the administrator right away: without the installer, anyone on your network could do it until then.

**Startup options:**

| Flag | Environment variable | Default | Purpose |
|---|---|---|---|
| `-listen` | `TALAIA_LISTEN` | `:8080` | Address and port |
| `-data` | `TALAIA_DATA_DIR` | `data` | Data folder |
| `-key-file` | `TALAIA_KEY_FILE` | `secret.key` in the data folder | Encryption key |
| `-setup-token-file` | `TALAIA_SETUP_TOKEN_FILE` | None | Code that protects the first start |

In the container, these variables are in `/etc/talaia/talaia.env`. If you change anything, restart with `pct exec ID -- systemctl restart talaia`.

## First start

The first time, Talaia asks you to create the administrator. If you used the installer, open its link, which already includes the **installation code**. If you lost it, it is in `/var/lib/talaia/setup.token` inside the container.

![Screen to create the administrator](img/01-primer-arranque.png)

1. Enter a username.
2. Enter a password of at least 12 characters.
3. Click **Create administrator**.

You can change it in **Settings**. If you forget it, see [Troubleshooting](#troubleshooting).

## The dashboard

The dashboard is the main page. By default it doesn't require signing in, unless you [require it in the settings](#settings). It updates on its own, without reloading the page.

If there are no services yet, it takes you to the administration to add them:

![Dashboard with no services](img/02-panel-vacio.png)

Once there are services, each one has its own block, with the service's icon next to its name; you can [change it](#changing-the-icon). The name is a link that opens the service in a new tab:

![Dashboard with an AdGuard service](img/07-panel.png)

**The left-hand column:** Talaia's lighthouse keeps watch from a fixed column, designed so the dashboard can be your browser's start page. From top to bottom it has:

- **The summary:** whether everything is fine, for example "All 12 services are fine", and when the data was last updated. If a service has a warning or is failing, it names it with its reason, even if it is on another page, for example "NAS: Volume almost full", and tells you how many are still fine. Click a name to go to its block. The lighthouse's light changes too: amber for warnings and red for failures. Those blocks also get a stripe of the same colour along their top edge.
- **The pages,** if you have more than one.
- **The services:** a link to each service on the dashboard, with its icon and the shape of its status, which opens it in a new tab. That way you don't need to remember their addresses. If you don't want one here, edit its connection and untick **Show in the sidebar shortcuts**; the service stays on the dashboard.
- **Your links:** sites Talaia doesn't monitor, like your router's web page or an external tool, each group in its own section. You create them in [Links](#saved-links). You can [collapse](#saved-links) the services and each group by clicking its title.
- **At the bottom,** administration, the language and Talaia's version.

**Fitting everything without scrolling:** in the [dashboard editor](#arranging-the-dashboard), set the blocks to a quarter of a row. On a screen about 2000 px wide, four then fit per row and a dozen services fit without scrolling. On a narrower screen, such as a laptop's, Talaia widens the blocks that would be too narrow and puts three per row; the column stays in view. With the keyboard, the first stop is **Skip to services**, which takes you straight to the blocks.

**AdGuard status:**

| Indicator | Meaning |
|---|---|
| Green circle: **Protection on** | Everything works and domains are being blocked |
| Amber triangle: **Protection off** | AdGuard responds, but it isn't filtering |
| Red square: **DNS server stopped** | AdGuard responds, but its DNS server isn't running |
| Red square: **Failing** | Talaia can't query the service |
| Empty circle: **Checking…** | No result yet |

**AdGuard data:**

| Figure | Meaning |
|---|---|
| Queries | DNS queries in the period shown. Hover to see the exact number |
| Blocked | Percentage blocked by filters, safe browsing and parental control |
| Average time | Average response time |

The percentage may be somewhat higher than AdGuard's "blocked by filters" figure, because it also includes the other two reasons.

**Proxmox status:**

| Indicator | Meaning |
|---|---|
| Green circle: **Cluster healthy** or **Node online** | All nodes respond |
| Amber triangle: **N of M nodes online** | Some node is offline |
| Red square: **Cluster without quorum** | There isn't a majority of nodes to make decisions |
| Red square: **Failing** | Talaia can't query the service |

**Proxmox data:**

![Dashboard with a Proxmox cluster](img/11-panel-proxmox.png)

| Figure | Meaning |
|---|---|
| Nodes | Online nodes out of the total |
| VMs and LXCs running | Running out of the total, not counting templates |
| CPU and RAM | Combined usage of the online nodes |
| Per node | CPU, RAM and disk usage. At 90 % or more, the value is highlighted |

If the detail is turned on, click a node to see its VMs and LXCs:

![Detail of a node's VMs and LXCs](img/12-proxmox-detalle.png)

**Home Assistant status:**

| Indicator | Meaning |
|---|---|
| Green circle: **Running** | It works and the chosen entities have data |
| Amber triangle: **Entities without data: N** | Some entity is unavailable, unknown or no longer exists |
| Amber triangle: **Starting** | Home Assistant hasn't finished starting, or is stopping |
| Amber triangle: **Safe mode** | It started with custom integrations disabled |
| Red square: **Recovery mode** | The configuration has errors and it runs with the bare minimum |
| Red square: **Failing** | Talaia can't query the service |

**Home Assistant data:**

![Dashboard with Home Assistant](img/14-panel-home-assistant.png)

| Section | Contents |
|---|---|
| Resources | Home Assistant's CPU and RAM, and the host's disk and last start. Requires [Supervisor and an administrator token](#home-assistant) |
| Summary | Lights, switches and other active items out of the total, and the number of entities, unavailable ones, pending updates and integrations |
| Consumption and Entities | The entities you choose |

CPU and RAM are Home Assistant's, not the whole host's.

Only the entities you choose appear. Power and energy sensors go in **Consumption** and the rest in **Entities**. Consumption figures aren't added up, so a main meter and its smart plugs aren't counted twice: if you want a total, create an aggregate sensor in Home Assistant and choose it here.

**If a service fails,** the summary and the lighthouse turn red, and its block shows the reason and keeps the last known data dimmed, with how old it is. It recovers on its own when the service comes back.

![Block of a failing service](img/09-panel-con-fallos.png)

If **Live updates lost** appears, the connection with Talaia has been lost. The dashboard retries on its own, and the data may be out of date until then.

## Administration

Open it with the **Administration** link on the dashboard or at `/admin`. If you aren't signed in, it asks for your username and password. The session lasts 30 days or until you click **Sign out**.

![Sign-in screen](img/03-inicio-de-sesion.png)

After 10 failed attempts from the same IP, you'll have to wait 15 minutes or restart Talaia.

In **Connections** you see your services, their configuration and whether they work:

![List of connections](img/06-conexiones.png)

## Adding a connection

1. In **Connections**, click **Add connection**.
2. Search for or choose the service.

   ![Service catalogue](img/04-catalogo.png)

3. Fill in the form.
4. Click **Test connection**. It doesn't save anything.
5. Click **Save**.

![AdGuard connection form](img/05-formulario-adguard.png)

**Common fields:**

| Field | What to enter |
|---|---|
| Name | How you want to see it on the dashboard |
| Icon | The service's own, unless you [choose another](#changing-the-icon) |
| URL | The service's address with `http://` or `https://` and its port |
| Refresh | How often it is queried, in seconds, from 5 to 3600 |
| Link to open the service | Optional. The address you use in the browser, if it differs from the URL. If empty, the URL is used |
| Don't verify the TLS certificate | Only for self-signed certificates on a trusted network |

It is Talaia, not your browser, that connects to the service. The URL must be reachable from the machine where Talaia runs.

### AdGuard Home

| Field | What to enter |
|---|---|
| URL | That of AdGuard's web interface, for example `http://adguard.local:3000` |
| AdGuard username | Your web interface username |
| AdGuard password | Its password |
| Show the most queried and blocked domains | Optional. Adds two lists to the dashboard |

The domain lists are off by default because they add detail to a quick view and can reveal browsing habits: **anyone who can open the dashboard will see them**.

![Dashboard with the top domains](img/08-panel-con-dominios.png)

### Proxmox VE

Talaia only needs read permissions. Create a dedicated user and token by running this on a node:

```sh
pveum user add talaia@pve
pveum acl modify / --users talaia@pve --roles PVEAuditor
pveum user token add talaia@pve dashboard --privsep 1
pveum acl modify / --tokens 'talaia@pve!dashboard' --roles PVEAuditor
```

The third command shows the token's value only once. Copy it.

| Field | What to enter |
|---|---|
| URL | That of any node, for example `https://proxmox.local:8006` |
| Proxmox API token | `talaia@pve!dashboard=VALUE`, with the value you copied |
| Show details of each VM and LXC | On by default. Turn it off to see only the usage per node |
| Don't verify the TLS certificate | Tick it if you use Proxmox's self-signed certificate |

**Cluster:** one connection to any of its nodes is enough. If that node goes down, Talaia won't be able to query the cluster.

**Standalone nodes:** add one connection per node.

**Visible data:** anyone who can open the dashboard will see the node names and, with the detail on, the names of the VMs and LXCs.

**If you update from an earlier version:** Proxmox connections saved before have the detail off until you turn it on when editing them.

### Home Assistant

Create the token in Home Assistant: open your profile, go to **Security** and, under **Long-lived access tokens**, click **Create token**. It is shown only once, so copy it.

| Field | What to enter |
|---|---|
| URL | That of your Home Assistant, for example `http://homeassistant.local:8123` |
| Long-lived access token | The one you copied |
| Entities on the dashboard | The ones you want to see |
| Show a summary of lights, switches and other items | On by default. It only counts items, without people, locks, alarms or doors |

**To choose the entities:**

1. Fill in the URL and the token, and click **Load entities**.
2. Search by name or identifier, or filter by **Consumption** or **Selected**.
3. Tick the ones you want to see, up to 200.

![Entity picker](img/13-selector-entidades.png)

**Visible data:** anyone who can open the dashboard will see the name and state of the chosen entities. Be careful with those that reveal personal information, such as a person's location or an alarm. The ones you don't choose never leave Talaia.

**CPU, memory and disk:** Home Assistant only provides them under these two conditions:

- An installation with Supervisor, such as Home Assistant OS.
- A token from an administrator user. Talaia only reads, but that token has every administration permission, so protect it.

If they aren't met, **Test connection** tells you and the rest of the block works the same. If you don't want to use an administrator token, or your installation has no Supervisor, enable the System Monitor integration in Home Assistant and choose its sensors as entities.

**If you update from an earlier version:** connections saved before have the summary off until you turn it on when editing them.

### OPNsense

| Field | What to enter |
|---|---|
| URL | That of the web interface, with `https://`, for example `https://opnsense.local` |
| API key | The `key` value in the file OPNsense downloads |
| API secret | The `secret` value in that file |
| Don't verify the TLS certificate | Turn it on if OPNsense uses its self-signed certificate |

Create a user just for Talaia, in *System > Access > Users*:

1. Tick the random password, so it can't sign in to the web interface.
2. Under **Effective Privileges**, add these privileges:

| Privilege | What for |
|---|---|
| `Diagnostics: System Activity` | CPU and uptime. Required |
| The gateway status one | Gateways. Required |
| `Reporting: Traffic` | WAN traffic |
| `Lobby: Dashboard` | RAM, disk and version |
| `VPN: WireGuard: Status` | WireGuard status, only if you turn its option on |
| `Status: OpenVPN` | OpenVPN status, only if you turn its option on |

3. Create an API key and copy each value into its field.

Names may vary between versions. **Test connection** warns you if data is missing because of the privileges.

![OPNsense block](img/19-panel-opnsense.png)

**OPNsense status:**

| Indicator | Meaning |
|---|---|
| Green circle: **Gateways online** | There are gateways with measurements and none is failing |
| Neutral: **Gateways not monitored** | OPNsense doesn't measure its gateways, so there's no way to know whether there is connectivity. To see it, turn on their monitoring in OPNsense, in *System > Gateways* (see the next note) |
| Amber triangle: **Gateway degraded** | There is packet loss or high latency |
| Red square: **Gateway down** | Some gateway is down |

**If a gateway goes Offline when you turn monitoring on:** many ISPs don't answer pings on the gateway IP, especially with PPPoE. Set a public IP as **Monitor IP**, such as `9.9.9.9`, different from your upstream DNS servers. Leave unmonitored the gateways with no real uplink, for example IPv6: otherwise **Gateway down** will appear.

WAN speed appears from the second reading on and is the average over the refresh interval. Resource data comes from OPNsense, and Talaia doesn't show its pending updates.

**WireGuard on OPNsense:** if you use WireGuard on OPNsense, turn on **Show WireGuard status** in the connection and give the user the `VPN: WireGuard: Status` privilege. That privilege also allows starting and stopping WireGuard; Talaia only uses it to read. The block adds a section with each instance, whether it is up or down, its connected peers out of the total, and its traffic. If an instance goes down, the status becomes **WireGuard tunnel down**, in amber, unless a gateway is failing. A peer counts as connected if it has made contact in the last 5 minutes, according to OPNsense. Peer names aren't shown.

![OPNsense block with WireGuard](img/22-panel-opnsense-wireguard.png)

**OpenVPN on OPNsense:** if you use OpenVPN on OPNsense, turn on **Show OpenVPN status** in the connection and give the user the `Status: OpenVPN` privilege. That privilege also allows starting, stopping and restarting OpenVPN and killing sessions; Talaia only uses it to read. It is independent of WireGuard: you can see both VPNs, just one or neither. The block adds a section with each instance, with its name, whether it is a server or a client, and whether it is up (or connected, for a client) or down; for servers, how many clients are connected, and below, the traffic. If an enabled instance isn't running or a client can't connect, the status becomes **OpenVPN instance down**, in amber, unless a gateway is failing or a WireGuard tunnel is down. Client names and addresses aren't shown, and OPNsense only reports connected clients, not the total.

![OPNsense block with OpenVPN and WireGuard](img/33-panel-opnsense-openvpn.png)

### Portainer

| Field | What to enter |
|---|---|
| URL | That of Portainer, for example `https://portainer.local:9443` |
| Access token | The one you create in *My account > Access tokens* |
| Don't verify the TLS certificate | Turn it on if Portainer uses its self-signed certificate |

Use a user just for Talaia, not an administrator, with access to the environments you want to see, in *Environments > Manage access*. In Community Edition, that token could also modify the resources it can access. Talaia only uses it to read, but keep it as sensitive data.

![Portainer block](img/20-panel-portainer.png)

**Portainer status:**

| Indicator | Meaning |
|---|---|
| Green circle: **Environments online** | All respond and no container has problems |
| Amber triangle: **Containers with problems** | Some container fails its health check |
| Red square: **Environment down** | Portainer can't reach some environment |
| Neutral: **No Docker environments** | There are none, or the user has no access. Check *Manage access* |

The counts are those Portainer keeps in its latest snapshot, so they may be several minutes old, as the block shows. A stopped container doesn't change the status, because it may be stopped on purpose. To see each container, open Portainer with the block's link.

### WGDashboard

| Field | What to enter |
|---|---|
| URL | That of WGDashboard, for example `http://wgdashboard.local:10086` |
| API key | A key created for Talaia in WGDashboard's settings |
| Don't verify the TLS certificate | Turn it on if WGDashboard uses a self-signed certificate |

First enable API keys in WGDashboard's settings and create one for Talaia. **That key gives full access to WGDashboard**, because there are no read-only keys. Talaia only uses it to read, but keep it as sensitive data. WGDashboard logs every query, so don't set a shorter refresh than you need.

If testing the connection shows **The service rejected the credentials**, the key doesn't exist or API keys are disabled.

![WGDashboard block](img/21-panel-wgdashboard.png)

**WGDashboard status:**

| Indicator | Meaning |
|---|---|
| Green circle: **Tunnels up** | All tunnels are running |
| Amber triangle: **Tunnel stopped** | Some tunnel is stopped. It may be on purpose |
| Neutral: **No tunnels** | WGDashboard has no tunnels |

A peer counts as connected if it has made contact in the last 3 minutes, according to WGDashboard. A disconnected peer doesn't change the status: a phone, for example, only connects while you use it. The block doesn't show peer names, so as not to publish who connects. To see them, open WGDashboard with the block's link. Traffic is the total since WGDashboard started recording it.

### QNAP

Talaia reads the NAS over **SNMPv3**, with authentication and encryption. It doesn't use any QTS account and can't change anything on the NAS. It works with QTS and QuTS hero.

**On the NAS:**

1. Open **Control Panel > Network Services > SNMP** and tick **Enable SNMP service**, with port 161.
2. Don't tick any **SNMP trap level**: Talaia asks the NAS, it doesn't receive alerts.
3. In **SNMP version**, choose **SNMP V3** and enter a user name for Talaia.
4. Tick **Use Authentication**, with **HMAC-SHA**, and enter a password.
5. Tick **Use Privacy**, with **CBC-DES**, and enter a different password. QTS only offers DES, a weak cipher: use long, random passwords of at least 8 characters, so nobody can guess them from network traffic.
6. Apply the changes.

Talaia's machine must reach the NAS on **UDP port 161**. If they are on different networks, open that port in the firewall.

| Field | What to enter |
|---|---|
| SNMP address | `snmp://` and the NAS address, for example `snmp://qnap.local`. Add `:port` if it isn't 161 |
| SNMPv3 user | The one in the SNMP settings |
| Authentication password | The one under **Use Authentication** |
| Privacy password | The one under **Use Privacy**. If you change either password, type both |
| Privacy protocol | CBC-DES, unless your NAS lets you choose AES |
| Link to open the service | The address of the NAS web interface, for example `https://qnap.local`. Without it, the block's name doesn't link anywhere |

If testing the connection shows **The service rejected the credentials**, check the user and the passwords. If it shows **The service did not respond in time**, check that SNMP is enabled, the privacy protocol and the firewall.

![QNAP block](img/23-panel-qnap.png)

The block shows CPU, memory and storage usage; each disk with its SMART health and temperature, as **Disk** and its bay or **USB** and its order; each volume with its status and how full it is; the CPU and system temperatures; and the firmware version. It doesn't show the NAS name, models, serial numbers or volume names. Many USB enclosures don't pass SMART on to the NAS: those disks show as **No SMART data**, in grey, and don't change the status.

**QNAP status:**

| Indicator | Meaning |
|---|---|
| Green circle: **Disks healthy** | There is no problem |
| Red square: **Disk failing** | Some disk's SMART is abnormal or failing. Back up and replace it |
| Red square: **Storage degraded** | A RAID has lost a disk and no longer has redundancy |
| Red square: **Storage error** | A pool or a volume isn't available |
| Red square: **Critical temperature** | The CPU, the system or a disk has reached its error threshold |
| Amber triangle: **SMART warning** | Some disk is starting to report warnings. Keep an eye on it |
| Amber triangle: **Synchronizing** | A RAID is rebuilding or synchronizing |
| Amber triangle: **Storage warning** | QTS marks a pool with a warning, or reports a status Talaia doesn't know |
| Amber triangle: **Volume almost full** | Some volume is at 90 % or more |
| Amber triangle: **High temperature** | The CPU, the system or a disk has reached its warning threshold |
| Amber triangle: **Fan failure** | QTS marks a fan as failed |

If there are several problems, the block shows the most serious one. The thresholds are QTS's defaults, because SNMP doesn't give yours: CPU, warning at 75 °C and error at 80 °C; system, at 60 °C and 70 °C; disks, at 60 °C and 70 °C.

### UPS (NUT)

Talaia reads the UPS status from the **NUT** (*Network UPS Tools*) server, `upsd`, which runs on the machine the UPS is plugged into over USB: a Proxmox node, a NAS, a Raspberry Pi… If you use PeaNUT or another web page to see the UPS, they read from that server too. Talaia only queries: it can't shut down the UPS or change anything, and it **needs no user or password**, because NUT only asks for them to send commands.

**On the machine with the UPS:**

1. Check that `upsd` listens on the network and not only on the machine itself. `/etc/nut/upsd.conf` must have a `LISTEN` line with its address or `LISTEN 0.0.0.0 3493`; after changing it, restart the service with `systemctl restart nut-server`. If other machines already watch the UPS with `upsmon`, or PeaNUT runs on another machine, it already listens on the network.
2. Talaia's machine must reach port **TCP 3493**. If there is a firewall between them, open it for Talaia's address.
3. To find the UPS name, look at the brackets in `/etc/nut/ups.conf`, for example `[ups]`, or run `upsc -l`. You only need it if the server has more than one.

If you don't know which machine has the UPS, look at the `MONITOR` line of `/etc/nut/upsmon.conf` on any machine that watches it: what comes after `@` is the server.

| Field | What to enter |
|---|---|
| NUT server address | `nut://` and the address of the machine with the UPS, for example `nut://ups.local`. Add `:port` if it isn't 3493, and `/name` if the server has several UPSs: `nut://ups.local/ups` |
| Link to open the service | Optional, for example PeaNUT's address. Without it, the block name doesn't link anywhere |

The form has no password field and no TLS certificate checkbox. If testing the connection shows **Can't connect to the service**, check the `LISTEN` line and the firewall. If it shows **The UPS can't be found**, the server has several UPSs or none with that name: put the right one in the address.

![UPS block](img/24-panel-nut.png)

The block shows the battery charge, with **Charging** while it charges, and the **runtime**: how long it would last on battery at the current load, as the UPS calculates it. The footer has the model and the NUT version. It doesn't show the UPS name in NUT, its serial number or the server address.

**UPS status:**

| Indicator | Meaning |
|---|---|
| Green circle: **On mains** | The UPS has mains power |
| Amber triangle: **On battery** | There's a power cut and your equipment runs on battery |
| Red square: **Low battery** | The battery is about to run out: the machines watching the UPS will start shutting down |
| Amber triangle: **Replace battery** | The UPS says its battery is worn out, even with mains power |
| Amber triangle: **Overload** | The connected equipment draws more than the UPS can supply |
| Neutral: **Unknown status** | The UPS reports a status Talaia doesn't know |

If the server answers but gets no data from the UPS, the block turns red with the message **The NUT server gets no data from the UPS**: check the USB cable and the driver on the machine it is plugged into.

### Availability

For devices with no API or SNMP, such as TP-Link switches in the Easy Smart range (TL-SG108PE and similar), Talaia only checks whether they **respond**. It asks for no user or password, doesn't log in to their web interface and changes nothing. Create **one connection per device**: each one has its own block and its own notifications.

| Field | What to enter |
|---|---|
| Device address | `tcp://` with the address and the port, for example `tcp://switch.local:80`: Talaia opens the connection and closes it. Or an `http://` or `https://` address, for example `http://switch.local`: Talaia requests that page and only looks at the response code |
| Link to open the service | Optional, for example the switch's web interface. Without it, the block name links nowhere, not even with an `http://` address |
| Don't verify the TLS certificate | Only has an effect with `https://` and a self-signed certificate |

Easy Smart switches serve their web interface on port 80, so `tcp://` with the switch address followed by `:80` is enough. With `http://` it also checks that the web interface answers, but if the page you give asks for a password with a 401 code, the block turns amber: use the main page or `tcp://`.

The form has no password field. If testing the connection shows **Can't connect to the service**, check the address and the port, and that the Talaia machine can reach that network.

![Availability block](img/27-panel-disponibilidad.png)

The block shows the **latency**, how long the device takes to accept the connection or to answer, and in the footer whether the check is **TCP** or **HTTP** with its code. It doesn't show the address, the port or the URL.

**Device status:**

| Indicator | Meaning |
|---|---|
| Green circle: **Responding** | It accepts the TCP connection, or the web interface answers with a 2xx or 3xx code (redirects aren't followed) |
| Amber triangle: **Responding with HTTP …** | The web interface answers, but with an error, for example 503: the device is on, but something is wrong |
| Red square: **Failing** | It doesn't respond within 10 seconds, refuses the connection or the TLS certificate isn't valid |

Talaia doesn't ping: in the unprivileged container the installer creates, that would require changing its network settings. A device with no open TCP port can't be watched.

### Printer

Talaia reads the printer's status and supplies over **IPP**, the protocol computers and phones print with (AirPrint, Mopria and IPP Everywhere). It only asks for the status: it doesn't print, changes nothing and **needs no user or password**. It works with most network printers, such as Brother, HP, Canon or Epson, and with a printer shared through CUPS.

IPP is usually on in the printer. On a Brother, check it in its web interface, under **Network** > **Network** > **Protocol**, with the **IPP** box ticked. The Talaia machine must reach the printer's **TCP 631** port.

| Field | What to enter |
|---|---|
| Printer IPP address | `ipp://` and the printer address, for example `ipp://printer.local`. It uses port 631 and the `/ipp/print` path; if yours are different, add them: in CUPS, `ipp://server:631/printers/name`. Use `ipps://` if the printer has IPP over TLS |
| Link to open the service | Optional, for example the printer's web interface. Without it, the block name links nowhere |
| Don't verify the TLS certificate | Only has an effect with `ipps://` and a self-signed certificate, the usual one on printers |

The form has no password field. If testing the connection shows **Can't connect to the service**, check the address and that IPP is on. If it shows **Unexpected response**, the path isn't your printer's IPP one.

![Printer block](img/30-panel-impresora.png)

The block shows a bar per toner or ink, with its colour and its level in %, or **Unknown** if the printer doesn't know it. The figure turns amber when the supply reaches its low level, the one the printer sets. Below, under **Alerts**, what the printer warns about, and **Not accepting jobs** if it refuses them. In the footer, the model and the firmware version. It doesn't show the printer name, its location, its serial number, the message on its display or its address.

IPP doesn't give the **drum**, the **transfer belt**, the **waste toner box** or the **page counter**: the block doesn't show them, though it does show the printer's alerts about them, such as **Drum near end of life** or **Waste toner box almost full**.

**Printer status:**

| Indicator | Meaning |
|---|---|
| Green circle: **Ready** | Idle and without alerts |
| Green circle: **Printing** | It is printing |
| Amber triangle: **Low level: yellow (8 %)** | A toner or ink has reached its low level; if several have, the most used one |
| Amber triangle: **Toner low**, **Paper low**, **Drum near end of life**… | The printer warns about something that doesn't stop it printing yet |
| Red square: **Paper jam**, **Cover open**, **Out of paper**, **Out of toner**… | An error that stops it printing |
| Red square: **Stopped** | The printer has stopped for another reason |
| Red square: **Failing** | The printer doesn't respond: switched off, off the network or with IPP turned off |

### Mosquitto

Talaia reads the status of the **Mosquitto** broker over **MQTT**, the same protocol your devices use. It only connects, reads its statistics and disconnects: it **never publishes messages**, so it can't trigger anything. The Talaia machine must reach the broker's **TCP 1883** port, or **8883** if it uses TLS.

| Field | What to enter |
|---|---|
| MQTT broker address | `mqtt://` and the broker address, for example `mqtt://mosquitto.local`. Use `mqtts://` if it has TLS. Add `:port` if it isn't 1883 or 8883 |
| User (optional) | The MQTT user, up to 256 characters, as in the other connections. Leave it empty if your broker doesn't ask for one |
| Password | That user's password. You can only type it if there is a user |
| Link to open the service | Optional. Without it, the block name links nowhere |
| Don't verify the TLS certificate | Only has an effect with `mqtts://` and a self-signed certificate |

If the broker asks for a user, create one for Talaia with `mosquitto_passwd`. If you already use a permissions file (`acl_file`), being able to read the statistics is enough:

```
user talaia
topic read $SYS/#
```

If you have no permissions file, don't create one just for this: as soon as it exists, the other users lose any access that isn't written in it. The reference is the [Mosquitto documentation](https://mosquitto.org/man/mosquitto-conf-5.html).

To remove the credentials from a connection, edit it and leave the user empty: the stored password is deleted.

![Mosquitto block](img/34-panel-mosquitto.png)

The block shows the connected clients, the messages it receives per minute and how long it has been up. In the footer, the version. Talaia may count itself among the clients. It doesn't show the address, the user or which clients they are. MQTT doesn't give the machine's CPU or memory: if it runs on Proxmox, see them in its block.

**Mosquitto status:**

| Indicator | Meaning |
|---|---|
| Green circle: **Running** | The broker accepts the connection. If it also says **No statistics**, it works but doesn't let Talaia's user read them |
| Red square: **Failing** | The broker doesn't respond or rejects the user or the password |

### Zigbee2MQTT

Talaia reads the status of **Zigbee2MQTT** from the same MQTT broker it publishes to, just like Mosquitto: it only connects, reads and disconnects, never publishing. It tells you if the bridge stops and if any Zigbee device stops responding, with how many, without their names.

| Field | What to enter |
|---|---|
| MQTT broker address | The broker's, as in Mosquitto: `mqtt://mosquitto.local`. If you changed Zigbee2MQTT's base topic (`base_topic`), add it as a path: `mqtt://mosquitto.local/my-base` |
| User and password | Optional, with the same rules as in Mosquitto |
| Link to open the service | Optional; for example, the address of Zigbee2MQTT's web interface |
| Don't verify the TLS certificate | Only has an effect with `mqtts://` and a self-signed certificate |

If you use a permissions file in Mosquitto, Talaia's user only needs to read Zigbee2MQTT's topics (`topic read zigbee2mqtt/#`, or your base topic).

To know which devices respond, Zigbee2MQTT must have **availability** turned on. It's turned on in its `configuration.yaml`:

```yaml
availability:
  enabled: true
```

Without it, or if Talaia's user can't read it, the block only shows the device total. If there are none to monitor, it shows "0/0". If a device is turned off on purpose, exclude it so it doesn't alert, with `availability: false` in its `devices` entry. The reference is the [Zigbee2MQTT documentation](https://www.zigbee2mqtt.io/guide/configuration/device-availability.html).

![Zigbee2MQTT block](img/35-panel-zigbee2mqtt.png)

The block shows the devices that respond out of those monitored ("4/5"), how long it has been up and the memory it uses; in the footer, the version. The coordinator, disabled devices, excluded ones and groups don't count. It doesn't show device names, addresses or battery: to know which one fails, look in Zigbee2MQTT.

A mains-powered device takes about 10 minutes to be considered down, and a battery one about 25 hours: those are Zigbee2MQTT's default timeouts.

**Zigbee2MQTT status:**

| Indicator | Meaning |
|---|---|
| Green circle: **Online** | The bridge works and no monitored device has stopped responding. One that hasn't published its status yet counts in the total, but not as down |
| Amber triangle: **2 not responding** | Those devices have stopped responding |
| Amber triangle: **Stale data** | Zigbee2MQTT hasn't sent its health report in more than 30 minutes: it may be stuck |
| Amber triangle: **Network open** | New devices are allowed to join. Close it when you finish pairing |
| Amber triangle: **Restart pending** | Zigbee2MQTT needs a restart to apply a change |
| Red square: **Stopped** | Zigbee2MQTT is stopped |
| Red square: **Failing** | The broker doesn't respond, rejects access or can't find Zigbee2MQTT |

## Editing and deleting connections

**Edit:** click **Edit** on the connection. Leave the credential empty to keep the current one. If you change the URL, you'll have to enter it again: this prevents sending it to another server by mistake.

**Delete:** click **Delete** and confirm on the same row. It can't be undone, and the service disappears from the dashboard.

### Changing the icon

Each block shows its service's icon. If you'd rather have another one (for example Pi-hole's for an AdGuard, or your router's brand), change it in the connection:

1. Edit the connection and click the **Icon** button.
2. Type the brand's name. Capitals, accents and hyphens don't matter: "pi hole" finds Pi-hole.
3. Pick the icon with the mouse, or with the arrow keys and Enter. **Esc** closes the search without closing the form.
4. Click **Save**.

![Choosing a connection's icon](img/28-icono-de-la-conexion.png)

- **No icon:** the first option in the search. The block shows just its name.
- **Reset:** goes back to the service's icon.

Talaia ships with the [Simple Icons](https://simpleicons.org) logos, over 3,400 brands, so it doesn't connect to the Internet to show them. If a logo is black or very dark and you use dark mode, it is drawn in the text colour so you can see it:

![Black icon on a phone in dark mode](img/29-icono-movil-oscuro.png)

The icon shows on the public dashboard: it's only a picture and says nothing about your service.

## Arranging the dashboard

In the administration, open **Dashboard**. Each new connection is added on its own to the first page, and here you decide what is shown and where.

![Dashboard editor](img/15-editor-panel.png)

**Placing the services:**
- **Move:** drag the block's top bar.
- **Change the width:** drag its right edge. You don't choose the height: it fits whatever the block shows.
- **Without dragging:** use **Earlier**, **Later**, **Narrower** and **Wider**. The buttons go through a quarter, a third, half a row, two thirds and the full row. A new service takes a third.
- **Remove:** stops showing it on that page. The connection isn't deleted, and you can add it again with **Add to this page**.

**Pages:** click **Add page**, give it a name and add its services. If there is more than one, the dashboard shows tabs. A service can be on several pages.

![Editor with several pages](img/16-editor-paginas.png)

**Click Save dashboard** to apply the changes, or **Discard** to undo them.

**How it looks afterwards:** the dashboard uses the whole width of the screen. Each block sits right below the previous one in its columns, according to how much its content takes up: so two short blocks one above the other fit next to a long one, with no gaps. If a block grows with the data, the ones below move on their own. On medium screens, blocks narrower than half a row are shown at half a row, and on narrow ones, in a single column.

**Privacy:** a service that isn't on any page doesn't go out through the public API, although Talaia keeps querying it.

### Saved links

To keep sites Talaia doesn't monitor at hand (your router's web page, a camera's, some documentation…), open **Links** in administration.

1. Click **Add group** and give it a name, for example "Network".
2. In the group, click **Add link** and enter its **Name** and **URL**, which must start with `http://` or `https://`. If you like, choose an **Icon** with the same search as connections.
3. Reorder with **Up** and **Down**, both the groups and the links in each group. To move a link to another group, choose it in **Group**.
4. Click **Save links**, or **Discard** to undo your changes.

![Links editor with two groups](img/31-editor-enlaces.png)

In the column, below **Services**, each group gets its own section with its name, in the order you chose. A group with no links isn't shown. On a phone they go in the same row as the services, with each group's name before its links.

**Collapsing groups:** in the column, click a group's title, or **Services**, to collapse it, and again to open it. The triangle points right when it's collapsed and down when it's open. Each browser remembers its own, so every computer can be different. If you collapse **Services** and one of them needs attention, you'll see an amber triangle or a red square next to the title. If you rename a collapsed group, it opens again. On a phone they don't collapse.

![Column with the services and two groups of links](img/32-panel-con-enlaces.png)

You can have up to 20 groups and 100 links. Links are visible on the public dashboard, like each service's link: don't save addresses you don't want to show, nor ones with a username or password inside, which Talaia rejects.

## Settings

In the administration, open **Settings**.

![Settings screen](img/17-ajustes.png)

- **Theme and accent color:** they apply to everyone who opens the dashboard.

  ![Dashboard with the dark theme and the teal accent](img/18-tema-oscuro.png)

- **Require sign-in to view the dashboard:** the data stops being public, and anyone who had the dashboard open stops seeing it. Turn it on if the dashboard is reachable from outside your trusted network.
- **Password:** enter the current one and the new one twice, with at least 12 characters. Other sessions are signed out.

## Notifications

Talaia can alert you on your phone when a service on the dashboard turns amber or red, and again when it's back to normal. It works without any browser open. The alert carries each service's name and its status as shown in its block, with no addresses or passwords:

```
🟠 Talaia · Needs attention
AdGuard: Protection off
VPN: Tunnel stopped
```

In ntfy, the app puts the emoji in front of the title and the list of services goes below it.

In the administration, open **Settings** and scroll down to **Notifications**.

![Notifications section in the settings](img/26-ajustes-notificaciones.png)

**Adding a channel:** press **Add channel**, choose the type and fill in its details. **Send test** sends a test message without saving anything, so you can check it arrives. If the channel takes too long to reply, an amber message says it may have arrived: check your phone before sending the test again. You can have several channels, and every active one receives each alert.

![Adding a Telegram channel](img/25-canal-telegram.png)

- **Telegram:**
  1. Open a chat with [@BotFather](https://t.me/BotFather), send `/newbot` and follow the steps. It gives you the **bot token**.
  2. Write anything to your new bot; if you want the alerts in a group, add the bot to the group.
  3. Get the **chat ID**: [@userinfobot](https://t.me/userinfobot) gives you yours, or open `https://api.telegram.org/botTOKEN/getUpdates` in the browser and look for `"chat":{"id":…}`. In a group, the number is negative.
- **ntfy:** leave the server empty to use [ntfy.sh](https://ntfy.sh), or enter your own. The **topic** is the channel's name in ntfy: subscribe to it in the ntfy app. On ntfy.sh, anyone who knows the topic can read your alerts, so pick one that's hard to guess. The access token is only needed if your server requires signing in.
- **Webhook:** Talaia sends a `POST` with this JSON to the URL you enter, for example a Home Assistant or n8n webhook:

  ```json
  {
    "event": "change",
    "language": "en",
    "text": "🟠 Talaia · Needs attention\nAdGuard: Protection off",
    "services": [
      { "name": "AdGuard", "type": "adguard", "tone": "warn", "previous": "good", "label": "Protection off" }
    ],
    "sent_at": "2026-11-19T10:00:00Z"
  }
  ```

  `tone` and `previous` are `good`, `warn` or `bad`. The test message has `"event": "test"` and an empty list of services.

The token, the topic and the URL are stored encrypted and never shown again. When you edit a channel, leave them blank to keep them; if you change the ntfy server, you'll have to enter the topic and the token again.

**When it alerts:**
- **Alert if the change lasts:** the new status has to hold for that long, 2 minutes by default. That way, an outage of a few seconds doesn't alert you. **No wait** alerts as soon as Talaia sees the change.
- If several services change at once, you get a single message.
- There are no reminders: one alert when it changes and another when it's back to green.
- Only services on some dashboard page alert. A grey status, such as "Checking…" or "No tunnels", doesn't alert.
- Restarting Talaia doesn't repeat alerts already sent.
- **Silencing a service:** edit its connection and untick **Alert on its changes**. It stays on the dashboard, and the connection list shows "No alerts". When you tick it again, you don't get any late alerts.

**Alert language:** Spanish or English. Adding the first channel picks the administration's language; change it and press **Save alert settings**.

**Recent sends:** the table shows the last 50 alerts and tests, through which channel, and whether they were sent or why they failed. If the channel can't be reached or replies with an error, Talaia retries twice over the next two minutes. If the message went out but the channel doesn't reply within 30 seconds, **Unconfirmed: it may have arrived** appears in amber and it isn't retried, so you don't get it twice.

Telegram and ntfy.sh need the Talaia machine to have Internet access. If it doesn't, use your own ntfy server or a webhook on your network.

## Language and appearance

- **Language:** Talaia uses your browser's language if it is Spanish, and English otherwise. The **English** or **Español** button switches it, and the choice is remembered in that browser and applied to its other open tabs.
- **Light or dark mode:** by default it follows your system. You can fix it in [Settings](#settings).
- **Phone:** the interface adapts to small screens. On the dashboard, the column becomes a bar at the top, with the summary and the shortcuts in a row you swipe with your finger; the blocks follow, one after another.

![Dashboard on a phone in dark mode](img/10-movil-oscuro.png)

## Security and remote access

- **The dashboard is public by default:** anyone who reaches its port can see the status of your services. **To publish it on the Internet**, require sign-in in [Settings](#settings) and use HTTPS, or protect it with a VPN.
- **Links:** anyone who opens the dashboard sees each service's address. If you don't want to show the internal URL, set a custom link in the connection.
- **Credentials:** they are stored encrypted and never shown.
- **HTTPS:** Talaia serves HTTP. To use HTTPS, put it behind a reverse proxy, such as Nginx Proxy Manager, that sends the `X-Forwarded-Proto` header.
- **Behind a proxy:** Talaia sees the proxy's IP, so failed sign-ins count for every client.

## Backups

**On Proxmox,** the container backup (`vzdump`) includes everything.

**By hand,** all the configuration is in the data folder, which in the container is `/var/lib/talaia`:

| File | Contents |
|---|---|
| `talaia.db` and the `talaia.db-*` files | Administrator and connections |
| `secret.key` | Key to decrypt the credentials |

1. Stop Talaia.
2. Copy the whole data folder somewhere safe.
3. Start it again.

**Protect the backup:** it holds the key next to the encrypted credentials, so whoever has it can read them. Without `secret.key`, the credentials can't be recovered and you'll have to enter them again in each connection.

## Troubleshooting

**Messages from a service:**

| Message | What to do |
|---|---|
| The service rejected the credentials | Check the username and the credential. On Proxmox, also check that the token has the `PVEAuditor` role on `/`: with privilege separation, both the user and the token need it |
| The service did not respond in time | Check that the service works and isn't overloaded |
| Can't connect to the service | Check the URL and the port, and that Talaia's machine has access, including firewall rules between networks |
| TLS error | Check whether the URL uses `http` or `https`. If the certificate is self-signed, tick **Don't verify the TLS certificate** |
| Unexpected response | Check that the URL belongs to the right service. Some proxies redirect: use the final URL |
| The credential can't be decrypted | `secret.key` has changed or been lost. Restore it or enter the credential again |
| Unexpected error reading the service | Check Talaia's logs, on its standard error output |
| The UPS can't be found | The NUT server has several UPSs, or none with that name. Name it in the address: `nut://machine/ups` |
| The NUT server gets no data from the UPS | Check the USB cable and the NUT driver on the machine the UPS is plugged into |

**Other problems:**

| Problem | Cause and solution |
|---|---|
| Talaia doesn't start and mentions the key's permissions | `secret.key` is readable by other users. Run `chmod 600` on that file |
| "Too many failed attempts" | Wait 15 minutes or restart Talaia |
| I forgot the password | On the Proxmox node, run `pct exec ID -- runuser -u talaia -- talaia reset-password -data /var/lib/talaia`. Without a container: `talaia reset-password -data DATA_FOLDER`. It shows a new password, which you can change in **Settings**, and signs out open sessions. Your data is kept |
| The installer can't download | Check that the node has Internet access. If it can't get out, use `--binary` |
| The installer says there is no storage | Set it with `--storage`. List the available ones with `pvesm status` |
| The service doesn't start in the container | Check `pct exec ID -- journalctl -u talaia -n 50`. If installing fails, the installer deletes the container and shows this log first |
| I can't reach the dashboard | Check the address with `pct exec ID -- hostname -I` and that your firewall allows that port |
| A service doesn't appear on the dashboard | Check in **Dashboard** that it is on that page. A new connection is added to the first one |
| The dashboard doesn't update behind a proxy | Check that the proxy doesn't buffer the responses of `/api/dashboard/events` |
| CPU, memory and disk don't appear | Click **Test connection**. They require Supervisor and an administrator token |
| A service's link doesn't open | Talaia uses the connection URL, which may not be reachable from your browser. Set a custom link in the connection |
| An entity shows as **Not found** | It no longer exists in Home Assistant or its identifier changed. Edit the connection and update the selection |
| Home Assistant is slow or times out | In very large installations, increase the refresh, for example to 60 seconds |
| QNAP doesn't respond in time | Check that SNMP is enabled with version SNMP V3, that the privacy protocol matches and that the firewall lets UDP 161 through |
| An availability device shows amber with HTTP 401 or 404 | The page you gave asks for a password or doesn't exist. Use the main page or a `tcp://` address with the port of its web interface |
| The printer doesn't connect | Check that IPP is on in the printer and that the firewall lets TCP 631 through. With IPPS, the port may be another one, such as 443 |
| Zigbee2MQTT: "Zigbee2MQTT can't be found on the broker" | Check that Zigbee2MQTT is running, that the base topic in the address is its own (`zigbee2mqtt` if you didn't change it) and, if you use a permissions file, that Talaia's user can read its topics |
| Mosquitto doesn't connect or doesn't respond in time | Check that the port is MQTT's and not a web one: with a web port, the broker seems not to respond. Also check that the firewall lets TCP 1883 through, or 8883 with TLS, from the Talaia machine, and that the broker listens on the network (`listener 1883` in `mosquitto.conf`) |
| The UPS doesn't connect | Check the `LISTEN` line of `upsd.conf` on the machine with the UPS and that the firewall lets TCP 3493 through |
| An alert says "the channel rejects the token or key" | Check the Telegram bot token or the ntfy token. If you revoked it in @BotFather, enter the new one |
| An alert says "the channel rejected the message" | In Telegram, check the chat ID and that you wrote to the bot first or that the bot is still in the group. In ntfy, check the topic and whether your server lets you publish to it |
| An alert says "can't connect to the server" | Check that the Talaia machine has Internet access (Telegram, ntfy.sh) or can reach your ntfy server or your webhook |
| No alerts arrive | Check that the channel is active, that the service is on the dashboard and that its connection has **Alert on its changes** ticked. **Send test** tells you whether the channel works |

## Current limitations

- The Proxmox view doesn't include storage.
- A connection has a single content: if it is on two pages, it looks the same on both.
- It doesn't update itself: you have to run the update command.
- The OPNsense block doesn't show its pending updates.
- The Portainer and WGDashboard blocks, and OPNsense's WireGuard and OpenVPN, don't detail each container or peer: they only give counts.
- The QNAP block uses QTS's default temperature thresholds, not yours, and doesn't tell which volume is on a USB disk.
- The UPS block shows a single UPS, without voltages or load, and the connection to NUT isn't encrypted; no password travels over it.
- Availability checks one device per connection, only over TCP or HTTP, without ping, and only an HTTP 2xx or 3xx code counts as a response.
- The printer block doesn't show the drum, the belt, the waste toner box or the page counter, because IPP doesn't give them, and with `ipp://` the query isn't encrypted; no password travels over it.
- The Mosquitto block doesn't show its machine's CPU or memory, and with `mqtt://` the password, if there is one, travels unencrypted.
- The Zigbee2MQTT block gives counts, not names or battery. If the block is already amber, because a device is not responding or for another reason, such as the open network, another one going down changes the number but sends no new alert.
- Notifications alert on colour changes, without reminders: a label change within the same colour doesn't alert, and every active channel receives every alert.

The status of each item is in [Status and changes](../proyecto/06-estado-y-cambios.md), in Spanish.
