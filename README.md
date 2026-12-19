# Talaia

**A self-hosted status page for your homelab.** One glance tells you whether everything is fine, and if it isn't, which service needs you.

[![CI](https://github.com/izakdev/talaia/actions/workflows/ci.yml/badge.svg)](https://github.com/izakdev/talaia/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/izakdev/talaia)](https://github.com/izakdev/talaia/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Leer en español](README.es.md)

![Talaia dashboard: one tunnel is stopped, so the column's summary and the VPN block turn amber](docs/img/portada-en.png)

> **Status:** `v0.11.0` released. Installing, updating and starting on boot in Proxmox VE are verified on a real server.

*Talaia* is Catalan for "watchtower": a tower from which you keep an eye on your surroundings.

## Why Talaia

- **Answers one question first.** A side column sums up every service on every page: "All 12 services are fine", or "Needs attention" with each service, its reason and a link to its block. The lighthouse's light and each affected block turn amber or red.
- **Works as a start page.** A dozen services fit on a wide screen without scrolling, and the same column has shortcuts to open each service without remembering its address, plus your own links to sites Talaia doesn't monitor, in named groups.
- **Read-only and safe to share.** Talaia only reads from your services. Credentials are stored encrypted and never leave the server; the public dashboard shows no URLs, IP addresses, keys or peer names.
- **Tells you, even when you're not looking.** When a service turns amber or red, and when it's back to normal, Talaia sends an alert through Telegram, ntfy or a JSON webhook, with the same words as the dashboard.
- **Live.** Blocks update on their own, without reloading. If a service fails, its block keeps the last data and says how old it is.
- **One command on Proxmox VE.** The installer creates an unprivileged LXC container, and updates make a backup and roll back if the new version doesn't start.
- **Light.** A single Go binary with an embedded web app and SQLite. No Docker, no external database.
- **Yours to arrange.** Several pages, drag-and-drop layout, light and dark themes, accent colours, and Spanish and English.

## Supported services

| Service | What you see |
|---|---|
| Proxmox VE | Nodes, VMs and LXCs running, CPU and RAM per node, optional guest detail |
| Home Assistant | Resources, a summary of lights, switches and automations, power and energy, chosen entities |
| AdGuard Home | Protection status, queries, block rate, response time, optional top domains |
| OPNsense | Gateways, WAN traffic and speed, resources, optional WireGuard and OpenVPN status |
| Portainer | Environments, running and unhealthy containers, stacks |
| WGDashboard | Tunnels, connected peers and traffic |
| QNAP | Disks with SMART health and temperature, volumes, CPU, RAM and temperatures, over SNMPv3 |
| UPS (NUT) | Mains or battery, battery charge and estimated runtime, read from a NUT server (`upsd`) with no credentials |
| Availability | Whether any network device responds, over TCP or HTTP, and its latency, with no credentials: for switches with no API or SNMP |
| Printer | Status, alerts and the level of each toner or ink with its colour over IPP, with no credentials: any AirPrint, Mopria or IPP Everywhere printer |
| Mosquitto | Whether the MQTT broker is up, connected clients, messages per minute and uptime, without ever publishing a message |
| Zigbee2MQTT | Whether the bridge is up, how many Zigbee devices respond, with an alert and a count when any stops responding, uptime and memory |

## Quick start on Proxmox VE

As root, on a Proxmox node:

```sh
curl -fsSL https://github.com/izakdev/talaia/releases/latest/download/talaia-proxmox.sh -o talaia-proxmox.sh
bash talaia-proxmox.sh install
```

The script downloads the latest release, checks its checksum, creates the container and prints a one-time link to create the administrator. To update later:

```sh
bash talaia-proxmox.sh update --ctid <container-id>
```

Binaries for Linux amd64 and arm64 are also attached to every [release](https://github.com/izakdev/talaia/releases/latest), if you prefer to run Talaia elsewhere.

## Screenshots

| Phone, dark theme | Panel editor | Service catalogue |
|---|---|---|
| ![Dashboard on a phone in dark mode](docs/user/img/10-movil-oscuro.png) | ![Drag-and-drop panel editor](docs/user/img/15-editor-panel.png) | ![Catalogue of supported services](docs/user/img/04-catalogo.png) |

## Documentation

- [User manual](docs/user/user-manual.md): installation, every service, troubleshooting.
- [Project documentation](docs/README.md), in Spanish: requirements, architecture, decisions and test plan.

## Development

Requires Go and Node.js 22.

```sh
make build   # builds the web app and the binary in bin/talaia
make test    # go vet and the Go tests
make e2e     # end-to-end tests in a browser, against simulated services
./bin/talaia -listen :8080 -data ./data
```

Issues and pull requests are welcome.

## License

[MIT](LICENSE)
