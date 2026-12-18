# Talaia

**Un panel de estado autoalojado para tu homelab.** De un vistazo sabes si todo va bien y, si no, qué servicio te necesita.

[![CI](https://github.com/izakdev/talaia/actions/workflows/ci.yml/badge.svg)](https://github.com/izakdev/talaia/actions/workflows/ci.yml)
[![Última versión](https://img.shields.io/github/v/release/izakdev/talaia)](https://github.com/izakdev/talaia/releases/latest)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-blue)](LICENSE)

[Read in English](README.md)

![Panel de Talaia: un túnel está parado, así que el resumen de la columna y el bloque de la VPN se ponen en ámbar](docs/img/portada-es.png)

> **Estado:** `v0.10.0` publicada. La instalación, la actualización y el arranque automático en Proxmox VE están verificados en un servidor real.

*Talaia* significa «atalaya» en catalán: una torre desde la que se vigila el entorno.

## Por qué Talaia

- **Responde primero a una pregunta.** Una columna lateral resume todos los servicios de todas las páginas: «Los 12 servicios están en orden», o «Necesita atención» con cada servicio, su motivo y un enlace a su bloque. La luz del faro y cada bloque afectado se ponen en ámbar o en rojo.
- **Sirve de página de inicio.** Una docena de servicios caben en una pantalla ancha sin desplazarse, y la misma columna lleva accesos a cada servicio para abrirlo sin recordar su dirección, y tus propios enlaces a sitios que Talaia no vigila, en grupos con nombre.
- **Solo lectura, y se puede compartir.** Talaia solo lee de tus servicios. Las credenciales se guardan cifradas y nunca salen del servidor; el panel público no muestra URL, direcciones IP, claves ni nombres de peers.
- **Te avisa aunque no estés mirando.** Cuando un servicio se pone en ámbar o en rojo, y cuando vuelve a estar en orden, Talaia envía un aviso por Telegram, ntfy o un webhook JSON, con las mismas palabras que el panel.
- **En vivo.** Los bloques se actualizan solos, sin recargar. Si un servicio falla, su bloque conserva el último dato y dice su antigüedad.
- **Un comando en Proxmox VE.** El instalador crea un contenedor LXC no privilegiado, y al actualizar hace una copia de seguridad y vuelve atrás si la versión nueva no arranca.
- **Ligero.** Un único binario de Go con la web integrada y SQLite. Sin Docker ni base de datos externa.
- **A tu manera.** Varias páginas, bloques que se colocan arrastrando, tema claro y oscuro, colores de acento, y español e inglés.

## Servicios compatibles

| Servicio | Qué ves |
|---|---|
| Proxmox VE | Nodos, VM y LXC en marcha, CPU y RAM por nodo y, si quieres, el detalle de cada VM y LXC |
| Home Assistant | Recursos, resumen de luces, interruptores y automatizaciones, consumos y las entidades que elijas |
| AdGuard Home | Estado de la protección, consultas, porcentaje de bloqueo, tiempo de respuesta y, si quieres, los dominios más consultados |
| OPNsense | Gateways, tráfico y velocidad de la WAN, recursos y, si quieres, el estado de WireGuard y de OpenVPN |
| Portainer | Entornos, contenedores en marcha y con problemas, y stacks |
| WGDashboard | Túneles, peers conectados y tráfico |
| QNAP | Discos con su salud SMART y su temperatura, volúmenes, CPU, RAM y temperaturas, por SNMPv3 |
| SAI (NUT) | Si tiene red o tira de batería, carga de la batería y autonomía estimada, leídos de un servidor NUT (`upsd`) sin credenciales |
| Disponibilidad | Si responde cualquier equipo de red, por TCP o HTTP, y su latencia, sin credenciales: para switches sin API ni SNMP |
| Impresora | Estado, avisos y nivel de cada tóner o tinta con su color por IPP, sin credenciales: cualquier impresora AirPrint, Mopria o IPP Everywhere |
| Mosquitto | Si el broker MQTT funciona, clientes conectados, mensajes por minuto y tiempo encendido, sin publicar nunca un mensaje |
| Zigbee2MQTT | Si el puente funciona, cuántos dispositivos Zigbee responden, con aviso y recuento cuando alguno deja de responder, tiempo encendido y memoria |

## Instalación rápida en Proxmox VE

Como root, en un nodo de Proxmox:

```sh
curl -fsSL https://github.com/izakdev/talaia/releases/latest/download/talaia-proxmox.sh -o talaia-proxmox.sh
bash talaia-proxmox.sh install
```

El script descarga la última versión, comprueba su suma, crea el contenedor y muestra un enlace de un solo uso para crear el administrador. Para actualizar más adelante:

```sh
bash talaia-proxmox.sh update --ctid <id-del-contenedor>
```

Cada [versión](https://github.com/izakdev/talaia/releases/latest) incluye también los binarios para Linux amd64 y arm64, por si prefieres ejecutar Talaia en otro sitio. Más opciones en el [manual de usuario](docs/usuario/manual-de-usuario.md#instalación).

## Capturas

| Móvil, tema oscuro | Editor del panel | Catálogo de servicios |
|---|---|---|
| ![Panel en un móvil con tema oscuro](docs/usuario/img/10-movil-oscuro.png) | ![Editor del panel, con bloques que se arrastran](docs/usuario/img/15-editor-panel.png) | ![Catálogo de servicios compatibles](docs/usuario/img/04-catalogo.png) |

## Documentación

- [Manual de usuario](docs/usuario/manual-de-usuario.md): instalación, cada servicio y solución de problemas.
- [Documentación del proyecto](docs/README.md): requisitos, arquitectura, decisiones y plan de pruebas.

## Desarrollo

Requiere Go y Node.js 22.

```sh
make build   # compila la web y el binario en bin/talaia
make test    # ejecuta go vet y los tests
make e2e     # ejecuta las pruebas en el navegador, contra servicios simulados
./bin/talaia -listen :8080 -data ./data
```

Las incidencias y los pull requests son bienvenidos.

## Licencia

[MIT](LICENSE)
