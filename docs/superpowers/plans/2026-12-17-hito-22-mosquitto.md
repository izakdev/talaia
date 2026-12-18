# Hito 22, Mosquitto — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** un bloque «Mosquitto» que dice si el broker funciona y muestra clientes, mensajes por minuto, tiempo encendido y versión.

**Arquitectura:** un cliente MQTT 3.1.1 propio y solo de lectura en `internal/integrations/mqtt`, que reutilizará el hito 23. Encima, la integración `mosquitto`, que lee `$SYS` en cada refresco. La API admite por primera vez credenciales opcionales.

**Tecnología:** Go sin dependencias nuevas, React + TypeScript, Playwright (`e2e/run.mjs`).

**Diseño:** [2026-12-17-mqtt-design.md](../specs/2026-12-17-mqtt-design.md). Este plan cubre los apartados 1, 2, 3, 5 y 6; el bloque de Zigbee2MQTT es el hito 23.

## Restricciones globales

- Talaia solo envía `CONNECT`, `SUBSCRIBE` y `DISCONNECT`. No existe código para `PUBLISH`.
- La API pública no lleva dirección, puerto, usuario, contraseña ni identificadores de cliente.
- Repositorio público: ningún dato del laboratorio. En pruebas, `192.0.2.0/24`, `127.0.0.1` y `*.simulado`.
- Comentarios, documentación y commits en español, sin líneas de atribución. Los textos de la interfaz, en español y en inglés.
- Rama `hito-22-mosquitto` desde `main`. Push y PR, solo cuando el usuario lo pida.
- Números que tocan: RF-123 a RF-125, DEC-62 a DEC-64, E2E-57 y E2E-58.

## Puntos de revisión

1. Dos conexiones al mismo broker a la vez: no se expulsan entre sí. `TestClientIDChanges` (tarea 2).
2. Puerto equivocado (un servidor HTTP o que no contesta): error claro y sin quedarse colgado. `TestDialErrors` (tarea 2).
3. Contraseña con espacios al principio o al final: se guarda tal cual. `TestMosquittoConnectionRules` (tarea 4).
4. Un dato de `$SYS` vacío o no numérico: se omite, no sale como 0. `TestCollectSkipsBadValues` (tarea 3).
5. Broker con dirección IPv6: conecta. `TestParseURL` (tarea 2).

---

### Tarea 1: rama y comprobador de documentación

macOS crea en el NAS archivos `._*.md` con metadatos, y `check_docs.py` falla al leerlos.

**Archivos:** modificar `scripts/check_docs.py`; añadir el diseño y este plan.

- [ ] **Paso 1:** `git switch -c hito-22-mosquitto`
- [ ] **Paso 2: reproducir el fallo.** `printf '\xb0' > docs/._prueba.md && make docs-check`. Esperado: `UnicodeDecodeError`.
- [ ] **Paso 3:** en los tres recorridos con `rglob`/`glob` (pruebas de Go, documentos e imágenes), saltar los archivos cuyo nombre empieza por `._`.
- [ ] **Paso 4:** `make docs-check`. Esperado: «Documentación coherente». Después, `rm docs/._prueba.md`.
- [ ] **Paso 5:** commit del diseño, el plan y el script: «Diseña los hitos de MQTT y evita los archivos ._ de macOS en docs-check».

### Tarea 2: cliente MQTT de solo lectura

**Archivos:** crear `internal/integrations/mqtt/mqtt.go`, `internal/integrations/mqtt/mqtt_test.go` y `internal/integrations/mqtt/mqtttest/broker.go`.

**Interfaces que produce:**

```go
package mqtt

type Address struct {
    Host string
    Port int
    TLS  bool
    Path string // sin la barra inicial; vacío si no hay
}
func ParseURL(base string) (Address, error)
func Dial(ctx context.Context, cfg integrations.Config) (*Session, error)
// Read se suscribe a tópicos exactos y devuelve los que llegan; los que faltan no son un error.
func (s *Session) Read(topics []string) (map[string][]byte, error)
func (s *Session) Close() // envía DISCONNECT

package mqtttest
// Broker simulado para las pruebas de este paquete, de mosquitto y de zigbee2mqtt.
type Broker struct {
    Username, Password string            // vacíos: acceso sin credenciales
    Retained           map[string]string
    Denied             map[string]bool   // tópicos con SUBACK 0x80
}
func (b *Broker) Start(t *testing.T) (url string)
func (b *Broker) Packets() []byte       // tipos de paquete recibidos, en orden
func (b *Broker) ClientIDs() []string
```

Valores fijos: puertos 1883 y 8883; `CleanSession`, QoS 0, keepalive de 30 s; identificador `talaia-` y 8 hexadecimales de `crypto/rand`; 8 MiB por paquete; 5 s para conectar y 5 s por lectura; 1 s de silencio tras el `SUBACK` si faltan tópicos. TLS como en `integrations.NewHTTPClient` (1.2 como mínimo, `TLSSkipVerify`).

- [ ] **Paso 1: escribir el broker simulado y las pruebas.**
  - `TestParseURL`: `mqtt://a` → 1883 sin TLS; `mqtts://a` → 8883 con TLS; `mqtt://[2001:db8::1]:1884/casa/z2m` → host `2001:db8::1`, puerto 1884, ruta `casa/z2m`. Error con `http://a`, `mqtt://`, `mqtt://u:p@a`, `mqtt://a?x=1`, `mqtt://a#b` y `mqtt://a:70000`.
  - `TestReadReturnsRetained`: dos tópicos retenidos, uno de 200 KB; llegan los dos completos, y en menos de 1 s.
  - `TestReadMissingTopics`: uno llega, otro no existe y otro está denegado; devuelve solo el primero, sin error.
  - `TestReadTwice`: dos `Read` seguidos en la misma sesión devuelven cada uno lo suyo.
  - `TestCredentials`: con las correctas, conecta; con contraseña mala o sin usuario, `integrations.Code(err) == integrations.CodeUnauthorized`.
  - `TestDialErrors`: servidor que responde `HTTP/1.1 400`, y servidor que cierra al conectar → `CodeBadResponse`; servidor que no contesta, con un contexto de 300 ms → `CodeTimeout`; puerto cerrado → `CodeUnreachable`.
  - `TestOversizedPacket`: cabecera que anuncia 9 MiB → `CodeBadResponse`.
  - `TestOnlyReads`: tras `Dial`, `Read` y `Close`, `Packets()` es exactamente `[1, 8, 14]`.
  - `TestClientIDChanges`: dos sesiones tienen identificadores distintos, con la forma `^talaia-[0-9a-f]{8}$`.
- [ ] **Paso 2:** `go test ./internal/integrations/mqtt/`. Esperado: falla, no compila.
- [ ] **Paso 3: implementar el cliente.** El silencio se mide esperando el primer byte del paquete siguiente; una vez empezado un paquete, se lee entero con el plazo general, para no perder la sincronía. Los errores no incluyen tópicos, dirección ni credenciales.
- [ ] **Paso 4:** `go test -race ./internal/integrations/mqtt/`. Esperado: `ok`.
- [ ] **Paso 5:** commit: «Añade un cliente MQTT de solo lectura».

### Tarea 3: integración Mosquitto

**Archivos:** crear `internal/integrations/mosquitto/{mosquitto,state}.go` y sus pruebas; modificar `web/src/i18n/states.json`.

**Consume:** `mqtt.ParseURL`, `mqtt.Dial`, `Session.Read` y `mqtttest.Broker`.

**Produce:**

```go
package mosquitto

const NoteNoStats = "mosquitto_no_stats"

type Data struct {
    Version           string   `json:"version"`
    ClientsConnected  *int     `json:"clients_connected"`
    MessagesPerMinute *float64 `json:"messages_per_minute"`
    UptimeSeconds     *int     `json:"uptime_seconds"`
    Limited           bool     `json:"limited"`
}
func Target(base string) (mqtt.Address, error) // como ParseURL, pero sin ruta
func New(cfg integrations.Config) integrations.Integration
func (d Data) Notes() []string // NoteNoStats si Limited
func (d Data) State() integrations.State // {good, "mosquitto.state.up"}
```

Tópicos: `$SYS/broker/version`, `$SYS/broker/uptime`, `$SYS/broker/clients/connected` y `$SYS/broker/load/messages/received/1min`.

- [ ] **Paso 1: escribir las pruebas.**
  - `TestCollect`: con `mosquitto version 2.1.4`, `3149 seconds`, `3` y `6.19` → `Version "2.1.4"`, 3149, 3, 6.19 y `Limited false`.
  - `TestCollectWithoutStats`: sin ningún tópico → sin error, `Limited true`, punteros `nil` y la nota `mosquitto_no_stats`.
  - `TestCollectSkipsBadValues`: `""`, `"nan"`, `"-1"` y `"muchos"` → el campo es `nil`, y los demás se conservan.
  - `TestMosquittoDataHidesConnection`: el JSON de `Data` no contiene la dirección, el usuario ni la contraseña.
  - `TestMosquittoErrors`: contraseña mala → `unauthorized`; broker parado → `unreachable`.
  - `TestState`, con `statetest.Run`: verde con datos y verde con `Limited`.
- [ ] **Paso 2:** `go test ./internal/integrations/mosquitto/`. Esperado: falla.
- [ ] **Paso 3: implementar** y añadir `"mosquitto.state.up"` a `states.json`: «En marcha» y «Running». La versión se recorta a 128 caracteres.
- [ ] **Paso 4:** `go test -race ./internal/integrations/...`. Esperado: `ok`.
- [ ] **Paso 5:** commit: «Añade la integración de Mosquitto».

### Tarea 4: credenciales opcionales, formulario y bloque

Van juntos porque `TestEveryTypeHasDefaultIcon` y `TestDefaultsMatchCatalog` exigen que la API, los iconos y el catálogo cambien a la vez.

**Archivos:**
- Modificar: `internal/api/api.go`, `internal/api/api_test.go`, `internal/icons/icons.go`, `cmd/talaia/main.go`, `web/src/api.ts`, `web/src/catalog.ts`, `web/src/App.tsx`, `web/src/Dashboard.tsx`, `web/src/i18n.tsx`
- Crear: `web/src/widgets/mosquitto.tsx`

**Produce:** `optionalSecret bool` en `connectionTypes`, que usará también `zigbee2mqtt`.

- [ ] **Paso 1: escribir `TestMosquittoConnectionRules`**, con la estructura de `TestNUTConnectionRules`. El secreto guardado se lee con `st.ConnectionSecret`.

| Petición | Esperado |
|---|---|
| Alta con `http://192.0.2.40`, `mqtt://` o `mqtt://192.0.2.40/ruta` | 400 `invalid_mqtt_url` |
| Alta sin usuario ni contraseña | 201, secreto `""` |
| Alta sin usuario, con contraseña | 201, secreto `""` |
| Alta con usuario, sin contraseña | 400 `invalid_secret` |
| Alta con usuario y contraseña `" clave "` | 201, secreto `" clave "` |
| Edición con el mismo usuario y sin contraseña | 200, conserva el secreto |
| Edición con otra dirección y usuario, sin contraseña | 400 `secret_required_for_url_change` |
| Edición con otra dirección, sin usuario | 200, secreto `""` |
| Edición que quita el usuario | 200, secreto `""` |
| Edición que añade usuario a una conexión que no tenía, sin contraseña | 400 `invalid_secret` |
| `POST` de prueba con los dos casos 400 de edición anteriores | los mismos códigos |
| `mqtt://` con `tls_skip_verify: true` | se guarda `false`; con `mqtts://`, `true` |
| `GET /api/dashboard` | sin `mqtt://`, `192.0.2.4`, el usuario ni la contraseña |

- [ ] **Paso 2:** `go test ./internal/api/ -run TestMosquitto`. Esperado: falla con `invalid_type`.
- [ ] **Paso 3: API.**
  - `"mosquitto": {optionalSecret: true}` y la rama de `validateConnection` con `mosquitto.Target` y `invalid_mqtt_url`.
  - Sin usuario, `validateConnection` pone el secreto vacío; el usuario no se borra en los tipos con `optionalSecret`; la contraseña de Mosquitto no se recorta, como la de AdGuard.
  - La regla «antes no había usuario» se comprueba en `updateConnection` y en `connectionFromRequest`, que son quienes conocen la conexión guardada.
  - `icons.Defaults["mosquitto"] = "eclipsemosquitto"` y `mosquitto.New` en el registro.
- [ ] **Paso 4: web.**
  - Catálogo: `iconSlug: "eclipsemosquitto"`, `siEclipsemosquitto`, `mqtt://mosquitto.local`, sin opciones ni entidades.
  - Formulario: usuario y contraseña opcionales. La contraseña solo se puede escribir si hay usuario, y entonces es obligatoria en los mismos casos que en la API. La casilla de TLS se mantiene.
  - Bloque: cifras `figures compact` con «Clientes», «Mensajes por minuto» (como mucho un decimal) y «Encendido» («52 min», «3 h 5 min», «6 d 20 h»); cada una se omite si es `null`. Con `limited`, una línea `no-data` con la nota. Pie: `Mosquitto 2.1.4`, o `Mosquitto` sin versión.
  - El aviso de «Probar conexión» muestra `form.note.mosquitto_no_stats`.

| Clave | Español | Inglés |
|---|---|---|
| `type.mosquitto` | Mosquitto | Mosquitto |
| `catalog.desc.mosquitto` | Estado, clientes y mensajes de un broker MQTT | Status, clients and messages of an MQTT broker |
| `form.url.mosquitto` | Dirección del broker MQTT | MQTT broker address |
| `form.urlHint.mosquitto` | mqtt://equipo, o mqtts:// si usa TLS. Usa los puertos 1883 y 8883 salvo que indiques otro. | mqtt://machine, or mqtts:// if it uses TLS. Uses ports 1883 and 8883 unless you give another one. |
| `form.username.mosquitto` | Usuario (opcional) | User (optional) |
| `form.usernameHint.mosquitto` | Déjalo vacío si el broker no pide usuario. Mejor uno que solo pueda leer. | Leave it empty if the broker asks for no user. A read-only one is best. |
| `form.secret.mosquitto` | Contraseña | Password |
| `form.secretHint.mosquitto` | Solo hace falta si hay usuario. | Only needed with a user. |
| `form.note.mosquitto_no_stats` | Faltan algunos datos: el broker no deja leer sus estadísticas ($SYS). | Some data is missing: the broker doesn't allow reading its statistics ($SYS). |
| `error.invalid_mqtt_url` | La dirección debe tener la forma mqtt://host, mqtt://host:puerto o mqtts://host. | The address must look like mqtt://host, mqtt://host:port or mqtts://host. |

- [ ] **Paso 5:** `make test && make build`. Esperado: pruebas en verde y compilación sin errores de TypeScript.
- [ ] **Paso 6:** commit: «Añade el bloque de Mosquitto y las credenciales opcionales».

### Tarea 5: simulador y pruebas E2E

**Archivos:** crear `e2e/fake-mqtt.mjs`; modificar `e2e/run.mjs`.

**Produce:** `fakeMQTT(port)` con `{state, url, start, stop}`, `MQTT_USER` y `MQTT_PASSWORD`. `state` lleva `auth`, `retained` (objeto de tópicos, que el hito 23 ampliará), `denySys` y `published`, que cuenta los `PUBLISH` recibidos. Puerto 13011.

- [ ] **Paso 1: escribir el simulador y los escenarios.**
  - E2E-57, alta: `http://…` muestra el error de dirección; con `auth`, una contraseña mala da el mensaje de credenciales rechazadas; con `denySys`, «Conexión correcta» y la nota; con todo bien, se guarda y sale «Funciona».
  - E2E-58, panel: «En marcha» en verde, las tres cifras y `Mosquitto 2.1.4`; captura `shot(block, "30-panel-mosquitto")`, o el siguiente número libre; sin estadísticas, sigue en verde con la nota; al parar el broker, «No se puede conectar con el servicio» en rojo, y al arrancarlo, verde; `state.published === 0`.
  - E2E-04: el catálogo pasa de 10 a 11.
  - E2E-14: añadir `MQTT_USER`, `MQTT_PASSWORD`, `mqtt://` y `127.0.0.1:13011`.
- [ ] **Paso 2:** `make e2e`. Esperado: 58 escenarios correctos. Si el bloque nuevo rompe E2E-54 (el panel sin scroll), E2E-58 borra su conexión al terminar.
- [ ] **Paso 3:** commit: «Prueba Mosquitto de extremo a extremo».

### Tarea 6: documentación

**Archivos:** los de la tabla de `CLAUDE.md`, los dos manuales, `README.md` y `README.es.md`.

- [ ] **Paso 1: requisitos.** RF-123, estado y cifras de Mosquitto; RF-124, credenciales opcionales; RF-125, solo lectura en el broker.
- [ ] **Paso 2: decisiones.** DEC-62, cliente MQTT propio sin `PUBLISH`; DEC-63, lectura puntual y dos conexiones en vez de una con opciones; DEC-64, credenciales opcionales.
- [ ] **Paso 3: arquitectura, diseño funcional y plan de pruebas.** Cada prueba nueva con su requisito, la trazabilidad y la fila «Hito 22, antes de programar» con lo leído el 2026-12-17: versiones y formatos, sin decir cómo se accede al broker.
- [ ] **Paso 4: estado y cambios.** Fila del hito 22, «Programado; pendiente de verificar con el Mosquitto del cliente», historial y las limitaciones del diseño que tocan a Mosquitto.
- [ ] **Paso 5: manuales y README.** Cómo crear un usuario que solo lea `$SYS/#`. Las líneas de la ACL se comprueban antes contra un Mosquitto de verdad; si no se puede, se enlaza la documentación oficial y queda en «Aún sin verificar».
- [ ] **Paso 6:** `make screenshots`, restaurar las capturas que solo cambian por el renderizado, y `make docs-check`. Esperado: «Documentación coherente».
- [ ] **Paso 7:** commit: «Documenta la integración de Mosquitto».

### Tarea 7: comprobación final y verificación real

- [ ] **Paso 1:** `make test`, `make e2e` y `make docs-check`, todo en verde.
- [ ] **Paso 2:** revisión de la rama completa con el subagente `revisor-de-hito`, y corregir lo que encuentre.
- [ ] **Paso 3:** `make dist`, y dar al usuario los comandos para instalarlo en su Talaia, uno a uno.
- [ ] **Paso 4:** con su captura, registrar la verificación: bloque en verde, cifras con sentido y, si el usuario quiere, el broker parado un momento para ver el rojo y el aviso.
- [ ] **Paso 5:** pasar la fila del hito a «Terminado y verificado», enseñar el diff al usuario avisando de cualquier dato expuesto, y pedirle permiso para el push y el PR.
