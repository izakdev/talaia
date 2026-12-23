# Arquitectura

## Visión general

Talaia es un único binario de Go que incluye la web de React y una base de datos SQLite embebida. El navegador solo habla con Talaia, y Talaia consulta los servicios en segundo plano. Si hay canales de notificación, el notificador avisa de los cambios de color sin necesidad de ningún navegador.

```mermaid
flowchart LR
    B[Navegador]
    subgraph T[Talaia: un binario]
        W[Web React embebida]
        A[API HTTP]
        C[Recolectores con caché en memoria]
        N[Notificador]
        S[(SQLite)]
    end
    K[/secret.key/]
    AG[AdGuard Home]
    PX[Proxmox VE]
    HA[Home Assistant]
    OP[OPNsense]
    PT[Portainer]
    WG[WGDashboard]
    QN[QNAP]
    NU[Servidor NUT del SAI]
    EQ[Equipos de red, p. ej. switches]
    IM[Impresora]
    MQ[Broker Mosquitto y Zigbee2MQTT]
    CH[Telegram, ntfy o webhook]

    B -->|HTTP y SSE| A
    B --> W
    A --> C
    A --> S
    C --> S
    C -.->|descifra con| K
    C -->|solo lectura| AG
    C -->|solo lectura| PX
    C -->|solo lectura| HA
    C -->|solo lectura| OP
    C -->|solo lectura| PT
    C -->|solo lectura| WG
    C -->|SNMPv3, solo lectura| QN
    C -->|protocolo de NUT, solo lectura| NU
    C -->|TCP o HTTP, sin credenciales| EQ
    C -->|IPP, solo consulta| IM
    C -->|MQTT, sin publicar| MQ
    C -->|cambios de estado| N
    N --> S
    N -->|avisos, sin direcciones ni secretos| CH
```

## Tecnologías

| Área | Tecnología | Motivo |
|---|---|---|
| Backend | Go, `chi` | Binario único y bajo consumo |
| Base de datos | SQLite con `modernc.org/sqlite` | Sin CGO ni servicios externos |
| Criptografía | AES-256-GCM, Argon2id con `golang.org/x/crypto` | Algoritmos actuales |
| Frontend | React, TypeScript, Vite, TanStack Query | Ecosistema actual, con tipado |
| Editor | `react-grid-layout`, cargado solo al abrir el editor | Arrastrar y redimensionar sin cargar el panel |
| WebSocket | `coder/websocket` | Sin dependencias; necesario para consultar Supervisor |
| SNMP | `gosnmp/gosnmp` | Go puro, con SNMPv3; necesario para consultar QNAP (DEC-42) |
| Iconos | `simple-icons` | Incluidos en la aplicación, sin depender de Internet. La compilación web copia cada uno a `dist/icons/` y genera su índice; ver DEC-56 |
| Tipografía | Schibsted Grotesk, servida por Talaia | Sin peticiones a terceros |
| CI | GitHub Actions | Pruebas completas en cada cambio de código, solo `docs-check` si solo cambia documentación (DEC-52), y publicación por etiqueta |

Los motivos detallados están en [Decisiones](05-decisiones.md).

## Estructura del código

| Ruta | Responsabilidad |
|---|---|
| `cmd/talaia` | Arranque, configuración y parada ordenada |
| `internal/api` | Rutas HTTP, validación, sesiones y SSE |
| `internal/auth` | Contraseñas y tokens de sesión |
| `internal/secrets` | Clave de cifrado y cifrado de credenciales |
| `internal/store` | SQLite, migraciones y consultas |
| `internal/icons` | Índice de iconos (`icons/index.json` de la web), icono por defecto de cada tipo y resolución del de cada conexión |
| `internal/collector` | Un recolector por conexión, caché de estado (con el color de cada servicio) y avisos de cambio |
| `internal/notify` | Notificador: retardo, agrupación, último color avisado, mensaje y emisores de Telegram, ntfy y webhook |
| `internal/integrations` | Interfaz común, estado de un servicio (`State`), cliente HTTP y códigos de error |
| `internal/integrations/adguard` | Integración con AdGuard Home |
| `internal/integrations/proxmox` | Integración con Proxmox VE |
| `internal/integrations/homeassistant` | Integración con Home Assistant |
| `internal/integrations/opnsense` | Integración con OPNsense |
| `internal/integrations/portainer` | Integración con Portainer |
| `internal/integrations/wgdashboard` | Integración con WGDashboard |
| `internal/integrations/qnap` | Integración con QNAP por SNMPv3 |
| `internal/integrations/nut` | Integración con un SAI a través de su servidor NUT (`upsd`), con un cliente propio del protocolo de red de NUT |
| `internal/integrations/availability` | Disponibilidad de un equipo de red por TCP o HTTP, sin credenciales |
| `internal/integrations/printer` | Estado y consumibles de una impresora por IPP, con un codificador propio de `Get-Printer-Attributes` |
| `internal/integrations/mqtt` | Cliente MQTT 3.1.1 propio y solo de lectura, común a las integraciones que leen de un broker; `mqtttest` es el broker simulado de sus pruebas |
| `internal/integrations/mosquitto` | Estado y estadísticas de un broker Mosquitto |
| `internal/integrations/zigbee2mqtt` | Estado de un puente Zigbee2MQTT y de sus dispositivos, leído del broker MQTT |
| `web` | Frontend; `web/embed.go` lo incluye en el binario y `web/states.go`, los textos de estado |
| `web/src/i18n/states.json` | Textos de estado de los servicios en español e inglés, compartidos por el panel y los avisos |
| `web/src/widgets` | Contenido y pie del bloque de cada integración |
| `web/src/Dashboard.tsx` | Panel: resumen de estados, accesos y bloques de la página |
| `web/src/Lookout.tsx` | Carcasa del panel: columna lateral desde 1100 px de ventana, barra superior por debajo (DEC-59), con los servicios y los grupos de enlaces guardados (DEC-60) |
| `web/src/folds.ts` | Grupos plegados de la columna, guardados en `localStorage` (`talaia.folded`) y compartidos entre pestañas (DEC-68) |
| `web/src/status.tsx` | Piezas compartidas del estado: forma de cada tono, etiqueta, antigüedad y tipos del resumen y los accesos |
| `web/src/stack.ts` | Colocación de los bloques según el ancho real del área y la altura de su contenido |
| `web/src/IconPicker.tsx` | Buscador de iconos del formulario de conexión |
| `web/scripts/icons.mjs` y `web/icons` | Copia los iconos de `simple-icons` y los propios (`talaia-nut`, `talaia-availability` y `talaia-printer`, que el buscador nombra como su tipo) a `dist/icons/`, con su índice |
| `web/src/PanelEditor.tsx` | Editor de páginas y bloques |
| `web/src/LinksEditor.tsx` | Editor de los enlaces guardados: grupos, enlaces, orden e icono (DEC-60) |
| `web/src/Settings.tsx` | Tema, acento, acceso y contraseña |
| `web/src/Notifications.tsx` | Ajustes de avisos, canales y últimos envíos |
| `e2e` | Pruebas de extremo a extremo y generación de capturas |
| `scripts/talaia-proxmox.sh` | Instalador y actualizador para Proxmox VE, en un solo archivo |
| `scripts/test` | Prueba del instalador con systemd real y comandos de Proxmox simulados |
| `scripts/check_docs.py` | Comprobaciones de la documentación |

## Flujos principales

### Recolección y actualización en vivo

```mermaid
sequenceDiagram
    participant S as Servicio
    participant C as Recolector
    participant M as Caché
    participant A as API
    participant B as Navegador

    B->>A: GET /api/dashboard/events
    A-->>B: estado completo
    loop cada intervalo de la conexión
        C->>S: consulta autenticada
        alt respuesta correcta
            S-->>C: datos
            C->>M: guarda datos y fecha
        else fallo
            C->>M: guarda el código de error y conserva el último dato
        end
        M-->>A: aviso de cambio
        A-->>B: evento snapshot con el estado completo
    end
```

- **Sin carga adicional:** abrir más navegadores no aumenta las consultas a los servicios.
- **Avisos agrupados:** si llegan varios cambios seguidos, se envía un solo evento con el estado actual.
- **Reconexión:** `EventSource` reconecta por sí solo y el evento inicial restablece el estado completo.
- **Límite:** se admiten hasta 256 suscriptores simultáneos; a partir de ahí, la API responde `503`.

### Avisos de cambios de estado

El notificador (`internal/notify`) se suscribe al recolector, igual que la API para el SSE, y revisa los servicios con cada lectura y cada 5 s.

```mermaid
sequenceDiagram
    participant C as Recolector
    participant N as Notificador
    participant S as SQLite
    participant K as Canal

    C-->>N: aviso de cambio
    N->>S: ajustes, panel, conexiones, canales y último color avisado
    N->>N: color actual distinto del avisado y estable durante el retardo
    N->>S: guarda el color avisado
    par cada canal activo
        N->>K: aviso (hasta 3 intentos)
        N->>S: entrada en el registro
    end
```

- **Qué se vigila:** solo las conexiones que están en alguna página del panel, como la cabecera. Al quitar una del panel se olvida su color avisado.
- **Qué avisa:** un cambio de color verde, ámbar o rojo. El gris (`muted`) no avisa ni reinicia el plazo, y un servicio sin color guardado parte de verde.
- **Retardo:** el color nuevo debe durar `notify_delay_seconds` (0, 60, 120, 300, 600 o 900; 120 por defecto). El candidato vive en memoria: tras reiniciar, el plazo empieza de nuevo.
- **Agrupación:** los cambios que maduran en el mismo ciclo van en un mensaje. Al madurar uno, se adelantan los que lleven al menos el retardo menos la mitad de este, con un máximo de 30 s, porque cada servicio se consulta a su ritmo.
- **Silencio y sin canales:** el color avisado se actualiza igual, para que al activar el aviso o el primer canal no llegue nada atrasado.
- **Envío:** cada canal en su propia goroutine, para que uno lento no retrase a los demás. Cada envío espera 30 s como máximo. Reintentos a los 30 s y a los 2 min con errores de red o tiempo agotado antes de enviar la petición, `5xx` o `429`; antes de cada uno se comprueba que el canal sigue activo. Si la petición salió entera en el último intento del transporte (`httptrace`: `GetConn` lo reinicia y `WroteRequest` lo marca) y luego falla o se agota el tiempo, el resultado es `unconfirmed` y no se reintenta (DEC-53). El color se guarda al decidir el envío, de modo que un canal caído no provoca repeticiones.
- **Mensaje:** primero los problemas, del más grave al menos grave, y después las vueltas a verde, con el nombre de la conexión y su etiqueta traducida desde `states.json`. Los saltos de línea del nombre se cambian por espacios y se recorta a 80 caracteres.

| Canal | Petición |
|---|---|
| Telegram | `POST {api}/bot{token}/sendMessage` con `{chat_id, text}` en texto plano |
| ntfy | `POST {servidor}/` con `{topic, title, message, priority, tags}` (publicación en JSON, que admite tildes y emojis en el título) y `Authorization: Bearer` si hay token. El título va sin emoji, porque ntfy pone delante el de la etiqueta, y el mensaje no repite el título: en un aviso, las líneas que siguen al título; en la prueba, «Si lo ves, este canal funciona.». Prioridad 4 con rojo, 3 con ámbar o prueba y 2 con vueltas a verde |
| Webhook | `POST` con `{event, language, text, services: [{name, type, tone, previous, label}], sent_at}`; `event` es `change` o `test` |

Los errores del envío son códigos públicos: los de las integraciones más `rejected` (otro `4xx`) y `secret_unreadable`. Ni el registro ni los logs guardan la URL, el token ni la respuesta del servicio.

### Cambios en una conexión

Al crear, editar o eliminar una conexión, la API reinicia su recolector. Si cambian la URL, el usuario o las opciones, se descarta el dato en caché. Así, un dato de otro destino nunca se muestra como actual, y una opción desactivada deja de exponer datos de inmediato.

## Interfaz de integraciones

```go
type Integration interface {
    Collect(ctx context.Context) (any, error)
}
```

`Collect` devuelve los datos que se enviarán al dashboard público, por lo que no debe incluir credenciales ni direcciones internas. Esos datos implementan además `Stater`, que da el color (`good`, `warn`, `bad` o `muted`) y la clave del texto de estado con sus parámetros. El recolector lo publica en el campo `state` de cada conexión: el panel lo traduce y el notificador lo usa para avisar (DEC-48). Con un error, el estado es `bad` y `status.noResponse`; sin datos, `muted` y `status.checking`. Una integración con entidades que elegir implementa además `EntityLister`, que alimenta el selector de la administración. Los errores se clasifican en códigos públicos con `integrations.Code`:

| Código | Causa |
|---|---|
| `unauthorized` | El servicio responde `401` o `403`, o el token no ve ningún nodo de Proxmox |
| `timeout` | Se agota el tiempo de espera |
| `unreachable` | Error de red o conexión rechazada |
| `tls` | Certificado no válido, protocolo incompatible o URL `https` contra un servidor HTTP |
| `bad_response` | Estado HTTP inesperado, redirección o contenido que no corresponde al servicio |
| `secret_unreadable` | La credencial no se puede descifrar |
| `internal` | Cualquier otro error |

### Cómo añadir una integración

1. Crear el paquete en `internal/integrations/<nombre>`, implementar `Integration` y, en sus datos, `Stater`, con los textos de estado en `web/src/i18n/states.json`.
2. Registrarla en `registry`, en `cmd/talaia/main.go`.
3. Declarar el tipo y sus opciones en `connectionTypes`, en `internal/api/api.go`.
4. Añadir la entrada y su icono en `web/src/catalog.ts`, y sus textos en `web/src/i18n.tsx`.
5. Crear su widget en `web/src/widgets` y registrarlo en `WIDGETS`, en `web/src/Dashboard.tsx`.
6. Actualizar las pruebas y la documentación.

**Deuda técnica conocida:** los tipos de conexión y sus opciones están repetidos entre backend y frontend.

### Home Assistant

| Aspecto | Detalle |
|---|---|
| Autenticación | Cabecera `Authorization: Bearer` con un token de larga duración |
| Consultas | `/api/config`; `/api/states` si hay entidades elegidas o resumen; y `/core/stats` y `/host/info` por WebSocket |
| Recursos | El proxy REST de Supervisor no permite esas rutas: se usa `supervisor/api` por `/api/websocket`, que exige administrador. Si falla, el bloque sigue funcionando sin recursos, y **Probar conexión** lo indica |
| Resumen | Cuenta por dominio y excluye grupos, entidades sin datos, y puertas, garajes y verjas |
| Nunca se publica | Personas, cerraduras, alarmas y nombre del equipo |
| Selección | Lista de `entity_id` por conexión, en la columna `entities` |
| Datos públicos | Identificador, nombre, estado, unidad y clase de las entidades elegidas; versión y estado del servicio; recursos y resumen |
| Excluido | Ubicación de `/api/config`, atributos y el resto de entidades |
| Consumos | Entidades con clase `power` o `energy`, sin sumar: un medidor general y sus enchufes contarían dos veces |
| Entidad eliminada | Se publica con estado `missing` para que se vea en el panel |

### Proxmox VE

| Aspecto | Detalle |
|---|---|
| Autenticación | Cabecera `Authorization: PVEAPIToken=usuario@reino!nombre=valor` |
| Permisos | Rol `PVEAuditor` en `/`; `/cluster/status` exige `Sys.Audit` |
| Consultas | `/api2/json/version`, `/cluster/status` y `/cluster/resources` |
| Clúster o nodo | Sin entrada `cluster` en el estado, se trata como nodo independiente |
| CPU agregada | Media ponderada por CPU de los nodos en línea |
| Excluido | Plantillas y almacenamiento |
| Valores booleanos | La API los puede devolver como `0` y `1`, y se aceptan ambas formas |

Proxmox filtra `/cluster/resources` según los permisos. Una lista sin nodos se interpreta como falta de permisos.

### OPNsense

| Aspecto | Detalle |
|---|---|
| Autenticación | HTTP Basic con la clave y el secreto de API |
| Imprescindibles | `GET /api/diagnostics/activity/get_activity`, de cuyas cabeceras salen CPU y tiempo encendido, y `GET /api/routes/gateway/status` |
| Opcionales | `GET /api/diagnostics/system/system_information`, `system_resources` y `system_disk`, y `GET /api/diagnostics/traffic/interface`. Un `401` o `403` omite el dato y añade el aviso `limited_privileges` |
| Velocidad WAN | Diferencia de los contadores de la interfaz `wan` entre dos lecturas. Vive en memoria, así que falta en la primera lectura y si los contadores bajan |
| WireGuard | Solo con la opción `show_wireguard`: `GET /api/wireguard/service/show`, que es la salida de `wg show all dump` preparada por OPNsense, sin claves privadas ni precompartidas. Necesita el privilegio «VPN: WireGuard: Status». Un `401` o `403` omite la sección y añade el aviso `limited_privileges`; sin la opción, no se consulta. Un peer cuenta como conectado si OPNsense lo da por `online`: contacto en los últimos 5 minutos |
| OpenVPN | Solo con la opción `show_openvpn`: `GET /api/openvpn/service/search_sessions`, la misma lista que la página *VPN › OpenVPN › Estado de conexión*. Necesita el privilegio «Status: OpenVPN». Un servidor con clientes da una fila por cliente (`is_client`), cuyo `id` empieza por el de la instancia seguido de `_`; un servidor sin clientes da una fila; una instancia activada que no está en marcha, una fila con los campos a `null`. Talaia agrupa por papel e instancia: un servidor está activo si su `status` es `ok` y un cliente, si es `connected`; suma el tráfico (`bytes_received`, `bytes_sent`, en texto). Un `401` o `403` omite la sección y añade el aviso `limited_privileges`; sin la opción, no se consulta. Es independiente de WireGuard (DEC-61) |
| Datos públicos | Nunca incluyen el nombre del equipo, direcciones de gateway, procesos, dispositivos de red ni sistemas de archivos. De WireGuard, solo el nombre y el estado de cada instancia, los recuentos de peers y el tráfico; nunca claves, endpoints, IP permitidas, puertos ni nombres de peers. De OpenVPN, solo el nombre, el papel y el estado de cada instancia, los clientes conectados y el tráfico; nunca el nombre común de los clientes, su usuario, sus direcciones reales ni virtuales, el socket ni el cifrado |

### Portainer

| Aspecto | Detalle |
|---|---|
| Autenticación | Cabecera `X-API-Key` con un token de acceso |
| Consultas | `GET /api/status`, para la versión, y `GET /api/endpoints`, para los entornos y su última instantánea |
| Entornos | Solo Docker: tipos 1, 2 y 4. En el tipo 4, agente Edge, el estado sale de `Heartbeat` |
| Antigüedad | Los recuentos son de la última instantánea de Portainer, no del momento de la consulta. Se publica su fecha |
| Datos públicos | Nunca incluyen la URL del entorno, sus claves ni el identificador de la instancia |

### WGDashboard

| Aspecto | Detalle |
|---|---|
| Autenticación | Cabecera `wg-dashboard-apikey` con una clave de API. WGDashboard no tiene claves de solo lectura; ver DEC-34 |
| Consultas | `GET /api/getDashboardVersion`, sin clave, y `GET /api/getWireguardConfigurations`, con ella. Una sola petición con clave por ciclo, porque WGDashboard anota cada una en su registro junto con la clave |
| Respuesta | Sobre `{status, message, data}`. Con `status` falso, la respuesta no es válida; con `401`, la clave se ha rechazado |
| Peers conectados | Los cuenta WGDashboard: los que han contactado hace menos de 3 minutos |
| Tráfico | Acumulado y visto desde el servidor. WGDashboard lo da en GiB y se publica en bytes |
| Datos públicos | Solo nombre, protocolo y estado del túnel, recuentos de peers y tráfico. La respuesta trae la clave privada del servidor, que nunca se decodifica; tampoco se publican direcciones, puerto, reglas ni nombres de peers |

### QNAP

| Aspecto | Detalle |
|---|---|
| Protocolo | SNMPv3 por UDP, puerto 161 salvo que la dirección `snmp://host:puerto` diga otro. Solo authPriv: HMAC-SHA y DES, o AES con la opción `privacy_aes`; ver DEC-42 y DEC-43 |
| Credenciales | Usuario SNMPv3 en `username`; clave de autenticación y de cifrado juntas en el secreto cifrado, separadas por un salto de línea. La API recibe la segunda en `privacy_secret`, exige las dos a la vez y de al menos 8 caracteres, y nunca las devuelve |
| Consultas | Un GET de valores sueltos, que QNAP no da al recorrer el árbol: de NAS-MIB `systemInfoEx` (`1.3.6.1.4.1.24681.1.3`) CPU, memoria total y libre y temperaturas de CPU y sistema; de QTS-MIB (`1.3.6.1.4.1.55062.1.12`) firmware y memoria disponible, opcionales. Después, walk de columnas concretas de NAS-MIB `storageSystemEx` (`1.3.6.1.4.1.24681.1.4.1.1.1`): discos (bahía, caja, SMART y temperatura), ventiladores, grupos RAID, pools y volúmenes. Nunca se recorren las columnas de modelo, serie ni nombre |
| Errores | Firma, usuario o cifrado rechazados (`wrong digest`, `unknown username`, `decryption error`) dan `unauthorized`; sin respuesta, `timeout`; sin CPU ni memoria, `bad_response` |
| Memoria usada | Total menos la disponible de QTS-MIB, que descuenta la caché; sin QTS-MIB, total menos la libre |
| Volúmenes | Capacidad y libre en KiB, aunque el MIB diga bytes: comprobado con la API web del NAS del cliente. Se numeran por orden, sin nombre |
| Discos | Los de la caja 0 se nombran por su bahía y los de otras cajas, que son USB, por orden. SMART: `0` bien, `1` aviso, `2` anómalo o `-1` error. Una temperatura de 0 o negativa es que no hay sensor. Un disco USB sin temperatura no pasa el SMART al NAS: se publica sin datos de salud (`unknown`); ver DEC-45 |
| Almacenamiento | El peor estado de los grupos RAID (texto: «Ready», «Degraded», «Rebuilding»…) y de los pools (`0` listo, `-1` aviso, `-2` no listo, `-3` error) |
| Umbrales | Fijos, los de QTS por defecto; ver DEC-44 |
| Enlace | Una dirección `snmp://` no se publica como enlace: sin enlace propio, el nombre del bloque no enlaza |
| Datos públicos | Cifras, estados, números de bahía y de volumen, temperaturas y versión. No incluyen nombre del equipo, modelo, números de serie, nombres de volúmenes ni la dirección |

### SAI (NUT)

| Aspecto | Detalle |
|---|---|
| Protocolo | Protocolo de red de NUT, texto por TCP, puerto 3493 salvo que la dirección `nut://host:puerto` diga otro; sin TLS. Cliente propio, sin dependencias; ver DEC-46 |
| Credenciales | Ninguna: NUT no tiene control de acceso para leer y `upsd.users` solo hace falta para enviar órdenes. El tipo de conexión no pide usuario ni secreto y guarda un secreto vacío; ver DEC-47 |
| SAI | El nombre que da `ups.conf`, opcional en la ruta: `nut://host/sai`. Solo se admiten letras, cifras, `.`, `_` y `-`, lo que impide colar otra orden. Sin nombre, `LIST UPS`: si hay uno, se usa; si hay ninguno o varios, `ups_not_found` |
| Consultas | `VER` (versión de `upsd`, opcional), `LIST UPS` si hace falta, `LIST VAR <sai>` y `LOGOUT`. Nunca `USERNAME`, `PASSWORD`, `LOGIN`, `SET` ni `INSTCMD` |
| Datos | `ups.status`, partido en banderas, solo las conocidas (`OL`, `OB`, `LB`, `RB`, `CHRG`, `OVER`…); `battery.charge` en %; `battery.runtime` en segundos; `ups.model` o, si falta, `device.model`. Los que faltan se publican como nulos |
| Errores | `ERR ACCESS-DENIED` da `unauthorized`; `ERR UNKNOWN-UPS`, `ups_not_found`; `ERR DATA-STALE` y `ERR DRIVER-NOT-CONNECTED`, `ups_stale`; otra respuesta, `bad_response`. Sin conexión, `unreachable`, y sin respuesta, `timeout` |
| Límites | 5 s para conectar y 10 s para toda la consulta; líneas de 4096 bytes y listas de 2000 líneas como máximo; el modelo y la versión se recortan a 128 caracteres |
| Enlace | Una dirección `nut://` no se publica como enlace: se puede poner como enlace propio la de PeaNUT u otra interfaz |
| Datos públicos | Banderas de estado, carga, autonomía, modelo y versión de NUT. No incluyen el nombre del SAI en NUT, su descripción, el número de serie, el driver ni la dirección |

### Disponibilidad

| Aspecto | Detalle |
|---|---|
| Uso | Equipos sin API ni SNMP, como los switches TP-Link Easy Smart. Una conexión y un bloque por equipo; ver DEC-54 |
| Dirección | `tcp://host:puerto`, con el puerto obligatorio y sin ruta, o `http(s)://host[/ruta]`. Sin usuario, consulta ni fragmento; si no, `invalid_availability_url` |
| Prueba TCP | Abre la conexión al puerto y la cierra sin enviar nada |
| Prueba HTTP | Un `GET` con el cliente de las integraciones, sin proxy y sin seguir redirecciones. Solo se lee el código; el cuerpo no se lee. «No verificar TLS» solo se guarda en `https://` |
| Sin ICMP | Un ping necesita sockets ICMP, que en un LXC sin privilegios exigen ampliar `net.ipv4.ping_group_range`; ver DEC-55 |
| Credenciales | Ninguna. El tipo no pide usuario ni secreto y guarda un secreto vacío, como NUT |
| Latencia | Desde el inicio hasta la conexión TCP o hasta recibir las cabeceras HTTP, en milisegundos y redondeada hacia arriba (mínimo 1) |
| Estado | Verde con TCP o un código 2xx o 3xx; ámbar con otro código (`availability.state.httpError`); un fallo de conexión, de plazo o de TLS es un error de la consulta y sale en rojo |
| Límites | 10 s para toda la prueba |
| Enlace | La dirección nunca se publica como enlace, tampoco la `http(s)://`: solo el enlace propio, si se pone |
| Datos públicos | Tipo de prueba (`tcp` o `http`), latencia y código HTTP. No incluyen el host, el puerto ni la URL |

### Impresora (IPP)

| Aspecto | Detalle |
|---|---|
| Protocolo | IPP 2.0 (RFC 8010 y 8011): un `POST` con `Content-Type: application/ipp` y la operación `Get-Printer-Attributes` (`0x000B`), con el cliente HTTP de las integraciones, sin proxy y sin seguir redirecciones. Codificador y lector propios, sin dependencias; ver DEC-57 |
| Dirección | `ipp://host[:puerto][/ruta]` o `ipps://…`, con el puerto 631 y la ruta `/ipp/print` (AirPrint e IPP Everywhere) por defecto. `ipp` va por HTTP e `ipps` por HTTPS; «No verificar TLS» solo se guarda en `ipps://`. Sin usuario, consulta ni fragmento; si no, `invalid_printer_url` |
| Credenciales | Ninguna: las impresoras responden a esta consulta sin autenticación. El tipo no pide usuario ni secreto y guarda un secreto vacío, como NUT |
| Atributos pedidos | `printer-state`, `printer-state-reasons`, `printer-is-accepting-jobs`, `printer-make-and-model`, `printer-firmware-string-version`, `marker-names`, `marker-colors`, `marker-types`, `marker-levels` y `marker-low-levels`. Los demás no se piden, y si llegan no se leen; los miembros de las colecciones se saltan |
| Estado | `printer-state` 3, 4 y 5 son `idle`, `processing` y `stopped`; otro valor, o sin él, `bad_response` |
| Motivos | De `printer-state-reasons` se descartan `none`, los `-report` y `fuser-under-temp` (el fusor calentándose al salir del reposo). El sufijo `-warning` es aviso; `-error`, o sin sufijo, error (RFC 8011, 5.4.12). Un motivo que no está en la lista conocida (RFC 8011 y PWG 5100.9) se publica como `other`. Como mucho 16, sin repetir |
| Consumibles | Uno por valor de `marker-names`, hasta 16: nombre, color si es `#RRGGBB`, tipo si es conocido (`toner`, `ink`…, si no `other`), nivel de 0 a 100 o nulo (`-2` y `-3` son «desconocido» y «queda algo») y nivel bajo, el de la impresora o el 10 % si no lo da |
| Regla del color | Rojo con un motivo que impide imprimir como error (atasco, tapa o puerta abierta, sin papel, sin tóner, caja de residuos llena, bandeja ausente, salida llena, tambor agotado) y con la impresora detenida; ámbar con cualquier otro motivo, o el mismo como aviso, y con un consumible en su nivel bajo o por debajo; verde «Lista» o «Imprimiendo». Ver DEC-58 |
| Errores | HTTP `401` o `403`, o IPP `0x0401` a `0x0403`, dan `unauthorized`; otro código HTTP, una respuesta que no es `application/ipp`, un status-code de IPP de error o una respuesta cortada, `bad_response` |
| Límites | 10 s por consulta y respuestas de 1 MiB como máximo; el modelo, el firmware y el nombre de cada consumible se recortan a 128 caracteres |
| Enlace | Una dirección `ipp://` no se publica como enlace: se puede poner como enlace propio la de la web de la impresora |
| Datos públicos | Estado, motivos, si acepta trabajos, consumibles, modelo y firmware. No incluyen el nombre de la impresora, su ubicación, su UUID, su `printer-device-id` (lleva el número de serie), el mensaje de su pantalla ni la dirección |

### Mosquitto (MQTT)

| Aspecto | Detalle |
|---|---|
| Protocolo | MQTT 3.1.1 por TCP, con un cliente propio sin dependencias que solo envía `CONNECT`, `SUBSCRIBE` y `DISCONNECT`; ver DEC-62. Sesión limpia, QoS 0 y un identificador aleatorio en cada conexión (`talaia-` y 8 cifras hexadecimales), para que dos conexiones al mismo broker no se expulsen |
| Dirección | `mqtt://host[:1883]` o `mqtts://host[:8883]`, sin credenciales, ruta, consulta ni fragmento; si no, `invalid_mqtt_url`. «No verificar TLS» solo se guarda en `mqtts://` |
| Credenciales | Opcionales (`optionalSecret`). Sin usuario se guarda un secreto vacío y no se envía nada. Con usuario, la contraseña es obligatoria al crear, al cambiar la dirección y al añadir el usuario a una conexión que no lo tenía; no se le quitan los espacios. Ver DEC-64. El usuario de cualquier conexión admite hasta 256 caracteres; si no, `username_too_long` |
| Lectura | En cada refresco abre una conexión, se suscribe a cuatro tópicos exactos de `$SYS/broker/` (`version`, `uptime`, `clients/connected` y `load/messages/received/1min`), recibe sus valores retenidos y se desconecta; ver DEC-63. Si falta alguno, espera 1 s sin mensajes desde la confirmación |
| Datos que faltan | Un tópico denegado o que no llega se omite, igual que un valor que no es un número. Si no llega ninguno, o ninguno es válido, `limited` y el aviso `mosquitto_no_stats`; el bloque sigue en verde |
| Errores | `CONNACK` 4 o 5, `unauthorized`; otro rechazo, un servidor que responde otra cosa o un paquete mal formado, `bad_response`. Una web no contesta a MQTT, así que un puerto de una web da `timeout` |
| Límites | 5 s para conectar, 5 s por lectura y 8 MiB por paquete; la versión se recorta a 128 caracteres |
| Enlace | Una dirección `mqtt(s)://` no se publica como enlace: se puede poner uno propio |
| Datos públicos | Versión, número de clientes, mensajes por minuto y tiempo encendido. No incluyen la dirección, el usuario ni los clientes |

### Zigbee2MQTT (MQTT)

| Aspecto | Detalle |
|---|---|
| Protocolo y credenciales | Los de Mosquitto: el mismo cliente MQTT, que nunca publica, y usuario y contraseña opcionales |
| Dirección | `mqtt[s]://host[:puerto][/topic-base]`; sin ruta, el topic base es `zigbee2mqtt`. El topic base no admite `+`, `#`, espacios, niveles vacíos, caracteres de control ni empezar por `$`; si no, `invalid_z2m_url` |
| Lectura | Dos lecturas en la misma conexión; ver DEC-65. Primero `bridge/state`, `bridge/info`, `bridge/health` y `bridge/devices`. Después, `<nombre>/availability` de cada dispositivo vigilado, por su nombre exacto |
| Vigilados | Los de `bridge/devices` salvo el coordinador, los desactivados (`disabled` en el dispositivo o en `config.devices`), los excluidos con `availability: false` en `config.devices` y los nombres con `+` o `#`. La disponibilidad propia de un dispositivo (`true`, `false` o un objeto con plazos) manda sobre la general, `config.availability.enabled` |
| Recuento | El total es el de los dispositivos con la disponibilidad activa; si no la tiene ninguno, el de todos, sin recuento de los que responden. Responden los que publican `online`; no responden los que publican `offline`. Uno sin mensaje no cuenta en ninguno de los dos, pero sí en el total; ver DEC-66. Si no llega ningún mensaje de disponibilidad (por ejemplo, el usuario no puede leerlos), se trata como sin disponibilidad, con la nota `z2m_no_availability`, en vez de un «0/N» en verde. Sin ningún dispositivo que vigilar, «0/0» sin nota |
| Versiones antiguas | La disponibilidad general se lee de `config.availability.enabled` (2.x) o, en 1.x, de `availability` como booleano o como objeto con plazos |
| Datos antiguos | El último `bridge/health` (`response_time`, en milisegundos) tiene más de tres veces `config.health.interval` (10 minutos si no lo publica) |
| Errores | Si falta `bridge/state`, `bridge/info` o `bridge/devices`, `z2m_not_found`; un `bridge/state` distinto de `online` u `offline`, o un JSON que no se entiende, `bad_response`. Con el puente detenido no se lee la disponibilidad |
| Datos públicos | Versión, si funciona, recuentos, red abierta, reinicio pendiente, datos antiguos, tiempo encendido y memoria. Solo se decodifican los campos usados: los nombres de los dispositivos sirven para suscribirse y no salen de la integración, ni en los datos ni en los errores. No se publican direcciones IEEE, identificadores de la red ni la dirección del broker |

## API HTTP

Las respuestas son JSON. Las escrituras exigen `Content-Type: application/json` y rechazan otro origen en la cabecera `Origin`.

| Método y ruta | Acceso | Función |
|---|---|---|
| `GET /healthz` | Público | Comprobación de vida |
| `GET /api/state` | Público | Si falta el primer arranque, versión, usuario actual, tema, acento y si el panel exige sesión |
| `GET /api/dashboard` | Público o sesión, según ajustes | Páginas y estado de las conexiones colocadas en ellas, con el enlace a cada servicio, si sale en los accesos (`show_access`) y su icono (`icon`: `slug`, `title` y `hex`, o `null` sin icono); y `link_groups`, los grupos de enlaces guardados con enlaces, en orden, cada uno con `name` y `links` (`name`, `url` e `icon` resuelto o `null`), sin identificadores |
| `GET /api/dashboard/events` | Público o sesión, según ajustes | Eventos SSE con el mismo contenido. Se cierran si se pierde el permiso |
| `POST /api/setup` | Público, solo una vez | Crea el primer administrador e inicia sesión |
| `POST /api/auth/login` | Público | Inicia sesión |
| `POST /api/auth/logout` | Público | Cierra la sesión y la revoca en el servidor |
| `GET /api/admin/status` | Sesión | Estado de todas las conexiones, estén o no en el panel |
| `GET` y `PUT /api/admin/panel` | Sesión | Lee o sustituye de forma atómica las páginas y sus bloques |
| `GET` y `PUT /api/admin/links` | Sesión | Lee o sustituye de forma atómica los grupos de enlaces guardados y sus enlaces (`{groups: [{id, name, links: [{id, name, url, icon}]}]}`). Valida identificadores únicos, hasta 20 grupos y 100 enlaces (`invalid_links`), nombres de grupo de 1 a 40 caracteres (`invalid_group_name`) y de enlace de 1 a 60 (`invalid_link_name`), la URL con la misma regla que el enlace de una conexión (`invalid_link`) y el icono, vacío o del índice (`invalid_icon`); un icono ya guardado en ese enlace se admite aunque se haya retirado del índice |
| `GET` y `PUT /api/admin/settings` | Sesión | Lee o guarda tema, acento, acceso, idioma de los avisos y retardo |
| `POST /api/admin/password` | Sesión | Cambia la contraseña y revoca las demás sesiones |
| `GET /api/admin/connections` | Sesión | Lista las conexiones |
| `POST /api/admin/connections` | Sesión | Crea una conexión |
| `POST /api/admin/connections/test` | Sesión | Prueba una conexión sin guardarla |
| `POST /api/admin/connections/entities` | Sesión | Lista las entidades que se pueden elegir, sin guardar nada |
| `GET /api/admin/connections/{id}` | Sesión | Devuelve una conexión |
| `PUT /api/admin/connections/{id}` | Sesión | Actualiza una conexión |
| `DELETE /api/admin/connections/{id}` | Sesión | Elimina una conexión |
| `GET` y `POST /api/admin/notifications/channels` | Sesión | Lista los canales o crea uno. El primero fija el idioma de los avisos si aún no se ha elegido |
| `PUT` y `DELETE /api/admin/notifications/channels/{id}` | Sesión | Actualiza o elimina un canal. El tipo no cambia; un secreto en blanco conserva el guardado, salvo si cambia el servidor de ntfy: entonces hay que escribir otra vez el tópico y el token (`secret_required_for_url_change`), para no enviarlos a otro servidor |
| `POST /api/admin/notifications/channels/{id}/test` | Sesión | Envía un mensaje de prueba por un canal guardado |
| `POST /api/admin/notifications/test` | Sesión | Envía una prueba con los datos del formulario, sin guardar; con `id`, completa los secretos en blanco con los guardados |
| `GET /api/admin/notifications/log` | Sesión | Los 50 últimos envíos |
| `GET /icons/{slug}.svg` y `GET /icons/index.json` | Público | Los iconos incluidos en el binario y su índice (`slug`, `title`, `hex`), con caché de una semana. No dependen de ninguna conexión |

El campo `icon` de una conexión vale `""` (el icono de su tipo, que sigue al catálogo), `"none"` (sin icono) o un `slug` del índice; otro valor da `invalid_icon`. Un icono guardado que desaparece del índice al actualizar `simple-icons` deja el bloque sin icono, sin error, y al editar la conexión se admite conservarlo.

Las respuestas de los canales nunca incluyen el token, el tópico ni la URL del webhook: solo el nombre, el tipo, si está activo, el chat ID de Telegram y el servidor de ntfy.

## Modelo de datos

```mermaid
erDiagram
    users ||--o{ sessions : tiene
    pages ||--o{ widgets : contiene
    connections ||--o{ widgets : aparece
    connections ||--o| notify_state : avisado
    link_groups ||--o{ links : contiene
    settings {
        text key PK
        text value
    }
    pages {
        text id PK
        text name
        integer position
    }
    widgets {
        text id PK
        text page_id FK
        text connection_id FK
        integer x
        integer y
        integer w
        integer h
    }
    users {
        integer id PK
        text username
        text password_hash
        integer created_at
    }
    sessions {
        text token_hash PK
        integer user_id FK
        integer expires_at
    }
    connections {
        text id PK
        text name
        text type
        text base_url
        text username
        blob secret
        integer interval_seconds
        integer tls_skip_verify
        text options
        text entities
        text link_url
        integer notify
        text icon
        integer show_access
        integer created_at
        integer updated_at
    }
    link_groups {
        text id PK
        text name
        integer position
    }
    links {
        text id PK
        text group_id FK
        text name
        text url
        text icon
        integer position
    }
    notify_state {
        text connection_id PK
        text tone
    }
    notification_channels {
        text id PK
        text name
        text type
        integer enabled
        text config
        blob secret
        integer tls_skip_verify
        integer created_at
        integer updated_at
    }
    notification_log {
        integer id PK
        integer at
        text channel
        text channel_type
        text event
        text services
        text result
        text code
        integer attempts
    }
```

- **Migraciones:** se aplican al arrancar, y `PRAGMA user_version` guarda la versión. Talaia no arranca con una base de datos de una versión posterior.
- **Panel inicial:** la migración crea la página «Inicio» con las conexiones existentes. Una conexión nueva se añade a la primera página.
- **Rejilla:** 12 columnas. Un bloque ocupa de 2 a 12 columnas y de 2 a 60 filas, sin solapes. Las opciones siguen en la conexión, ver [DEC-21](05-decisiones.md).
- **Estado de los servicios:** se guarda solo en memoria y se reconstruye al arrancar. Lo único que se guarda es el último color avisado de cada conexión (`notify_state`), para no repetir avisos tras reiniciar.
- **Canales:** `config` guarda lo que no es secreto (`chat_id` de Telegram y `server` de ntfy). El secreto es un JSON cifrado con el token del bot, el tópico y el token de ntfy, o la URL del webhook.
- **Registro de envíos:** se conservan las 50 entradas más recientes, con el nombre del canal copiado para que sobreviva a su borrado. Los ajustes de avisos (`notify_language` y `notify_delay_seconds`) están en `settings`.

## Seguridad

| Aspecto | Medida |
|---|---|
| Contraseñas | Argon2id con 64 MiB, 3 iteraciones y 2 hilos; mínimo de 12 caracteres |
| Coste del hash | Máximo de 2 cálculos simultáneos, para proteger la memoria de un LXC pequeño |
| Enumeración de usuarios | Un usuario inexistente tiene el mismo coste de verificación |
| Fuerza bruta | 10 fallos por IP bloquean durante 15 minutos, incluidos los del código de instalación; el contador está en memoria |
| Código de instalación | De 192 bits, comparado en tiempo constante y eliminado al usarse |
| Sesiones | Token aleatorio de 32 bytes en una cookie `HttpOnly` y `SameSite=Lax`; en la base de datos solo se guarda su hash; duran 30 días |
| Cookie `Secure` | Se activa con TLS o con `X-Forwarded-Proto: https` |
| Credenciales | AES-256-GCM, vinculadas al ID de la conexión para que no se puedan intercambiar entre filas. Los secretos de los canales de aviso, igual, vinculados al ID del canal |
| Avisos | Solo el nombre de la conexión, su etiqueta de estado y, en el webhook, el tipo y los colores; nunca URL, IP, usuarios ni credenciales. El cliente es el de las integraciones (sin proxy ni redirecciones), con 30 s de espera y lee 64 KiB de respuesta como máximo, que nunca se guardan |
| Clave de cifrado | `secret.key` con permisos `600`; Talaia no arranca si son más abiertos |
| Archivos | Al crearlos, directorio de datos `700` y base de datos `600` |
| Salida a servicios | Sin proxy, sin seguir redirecciones, 10 s de espera por petición y respuestas de 32 MiB como máximo. Por SNMP, 3 s por petición y un reintento. Por NUT, 5 s para conectar y 10 s por consulta. Por disponibilidad, 10 s por prueba. Por IPP, 10 s y 1 MiB. Por MQTT, 5 s para conectar, 5 s por lectura y 8 MiB por paquete |
| TLS | Verificación activa por defecto, con excepción explícita por conexión |
| API pública | Sin usuarios ni credenciales. Incluye el enlace al servicio (la URL de conexión o la dirección propia configurada) y los enlaces guardados, que son direcciones que el administrador eligió mostrar |
| Enlaces | Solo `http` y `https`, sin credenciales, también en los enlaces guardados; se abren con `noopener` y `noreferrer`. Una dirección `snmp://`, `nut://`, `ipp(s)://` o `mqtt(s)://`, y la de una conexión de disponibilidad, nunca se publica como enlace |
| Navegador | Sin `unsafe-inline`: el editor evita el `<style>` que `react-draggable` insertaría. CSP `default-src 'self'`, `frame-ancestors 'none'`, `nosniff` y `Referrer-Policy: same-origin` |
| CSRF | Cookie `SameSite=Lax`, comprobación de `Origin` y JSON obligatorio |
| Tamaño de petición | 64 KiB como máximo; 512 KiB al guardar los enlaces, que van todos juntos (100 URL de hasta 2048 caracteres). Si se supera, `too_large` |

### Riesgos aceptados

- **Dashboard abierto por defecto:** cualquiera que llegue al puerto puede ver el estado de los servicios. Para publicarlo fuera de la red de confianza hay que exigir inicio de sesión en los ajustes (RF-07) y usar HTTPS.
- **Recuperación por acceso al equipo:** quien pueda ejecutar `talaia reset-password` puede tomar la cuenta. Es el mismo nivel de acceso que ya da leer la carpeta de datos.
- **Enlaces visibles:** quien abra el panel ve la dirección de cada servicio y de cada enlace guardado, que puede ser interna. Una dirección propia evita mostrar la URL de conexión.
- **Token de administrador para los recursos:** Home Assistant solo da CPU y memoria a un administrador, de modo que quien quiera verlas debe dar a Talaia un token con todos esos permisos, aunque solo lea.
- **Primer arranque abierto sin el instalador:** al ejecutar el binario sin `-setup-token-file`, cualquiera en la red puede crear el administrador hasta que exista. El instalador siempre usa el código.
- **Bloqueo por IP detrás de un proxy inverso:** Talaia ve la IP del proxy, de modo que los fallos cuentan para todos los clientes. No se confía en `X-Forwarded-For` porque se podría falsificar.
- **Sin TLS propio:** Talaia sirve HTTP y delega el cifrado en un proxy inverso.
- **Acceso de administrador:** una sesión de administrador puede hacer que Talaia envíe peticiones a cualquier URL, necesario para probar conexiones.
- **DES en SNMPv3 de QNAP:** QTS solo ofrece este cifrado, débil. Lo compensan claves largas y aleatorias; ver DEC-43.
- **Tópico de ntfy.sh:** en el servidor público de ntfy, quien conozca el tópico puede leer los avisos. Por eso se guarda cifrado y la ayuda pide un nombre difícil de adivinar.
- **Avisos fuera de la red:** Telegram y ntfy.sh necesitan salida a Internet y reciben el nombre de cada servicio y su estado. Un servidor ntfy propio o un webhook local lo evitan.
- **NUT sin cifrar:** Talaia no usa STARTTLS con `upsd`, de modo que el estado del SAI viaja en claro por la red. No viaja ninguna credencial; ver DEC-47.
- **IPP sin cifrar:** con `ipp://`, el estado y los consumibles de la impresora viajan en claro por la red. Muchas impresoras domésticas, como la Brother del cliente, no ofrecen IPPS; no viaja ninguna credencial; ver DEC-57.
- **MQTT sin cifrar:** con `mqtt://`, los datos y, si hay usuario, también su contraseña viajan en claro por la red. Para cifrarlos hay que usar `mqtts://`, con TLS en el broker.

## Despliegue

**Configuración actual**, por parámetro o variable de entorno:

| Parámetro | Variable | Por defecto | Función |
|---|---|---|---|
| `-listen` | `TALAIA_LISTEN` | `:8080` | Dirección de escucha |
| `-data` | `TALAIA_DATA_DIR` | `data` | Directorio de datos |
| `-key-file` | `TALAIA_KEY_FILE` | `<datos>/secret.key` | Clave de cifrado |
| `-setup-token-file` | `TALAIA_SETUP_TOKEN_FILE` | Ninguno | Archivo con el código que protege el primer arranque |
| `-version` | | | Muestra la versión |
| | `TALAIA_TELEGRAM_API` | `https://api.telegram.org` | Dirección de la API de bots de Telegram. Solo para las pruebas, que la apuntan al receptor simulado |

**Recuperar la contraseña:** `talaia reset-password -data <datos>` genera una contraseña aleatoria, la muestra y revoca las sesiones. Admite `-key-file` y puede ejecutarse con Talaia en marcha.

### Instalación en Proxmox VE

`talaia-proxmox.sh` se ejecuta como root en el host, con las herramientas de Proxmox (`pct`, `pveam`, `pvesh` y `pvesm`).

```mermaid
sequenceDiagram
    participant H as Host Proxmox
    participant R as Versiones publicadas
    participant C as Contenedor LXC

    H->>R: Descarga el binario y SHA256SUMS
    H->>H: Comprueba la suma; si falla, no crea nada
    H->>C: pct create, sin privilegios y con arranque automático
    H->>C: pct push del binario y del código de instalación
    H->>C: Crea usuario, carpeta de datos y servicio
    H->>C: Arranca y comprueba /healthz desde dentro
    Note over H,C: Si algo falla, elimina el contenedor recién creado
```

| Aspecto | Detalle |
|---|---|
| Contenedor | No privilegiado, con `nesting=1`, Debian estable y arranque automático. Por defecto, 1 vCPU, 512 MB de RAM, 256 MB de intercambio y 4 GB de disco |
| Sin red dentro | El host descarga y empuja el binario, de modo que el contenedor no necesita acceso a Internet para instalar |
| Servicio | Usuario `talaia`, sin privilegios ni capacidades, con el sistema de archivos protegido salvo `/var/lib/talaia`, y `GOMEMLIMIT=400MiB` |
| Rutas | Binario en `/usr/local/bin/talaia`, configuración en `/etc/talaia/talaia.env` y datos en `/var/lib/talaia` |
| Actualización | Para el servicio, copia la base de datos y el binario en `backups/`, y arranca la versión nueva. Si no responde o falla cualquier paso con el servicio parado, indica el comando y la línea, restaura ambos si la copia está completa, vuelve a arrancar el servicio, tras limpiar el límite de arranques de systemd, y termina con error. Si la copia no se completó, no se ha cambiado nada: la descarta y solo vuelve a arrancar. Conserva 3 copias |
| Confirmación | La pregunta se escribe en `/dev/tty`, no en stderr. Sin terminal, hay que usar `--yes` |

**Publicación del instalador:** cada versión incluye también el script.

**Publicación:** al subir una etiqueta `v*`, por ejemplo con `git push origin v1.0.0`, se generan en GitHub Actions los binarios de Linux para amd64 y arm64, con `SHA256SUMS` y el instalador. Una etiqueta con guion se publica como versión preliminar.
