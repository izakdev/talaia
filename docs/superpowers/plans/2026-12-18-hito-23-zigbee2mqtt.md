# Hito 23, Zigbee2MQTT — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** un bloque «Zigbee2MQTT» que dice si el puente funciona, cuántos dispositivos responden y avisa, con un recuento y sin nombres, cuando alguno deja de responder.

**Arquitectura:** la integración `zigbee2mqtt` reutiliza el cliente de solo lectura `internal/integrations/mqtt` y las credenciales opcionales (`optionalSecret`) del hito 22. En cada refresco hace dos lecturas en la misma sesión: primero `bridge/*` y después la disponibilidad exacta de cada dispositivo de `bridge/devices`.

**Tecnología:** Go sin dependencias nuevas, React + TypeScript, Playwright (`e2e/run.mjs`).

**Diseño:** [2026-12-17-mqtt-design.md](../specs/2026-12-17-mqtt-design.md), apartados 4, 5 y 6. El cliente MQTT y las credenciales opcionales ya están en `main` (`v0.10.0`).

## Restricciones globales

- Talaia solo envía `CONNECT`, `SUBSCRIBE` y `DISCONNECT`. No existe código para `PUBLISH`.
- La API pública lleva solo recuentos, estados, tiempos, memoria y versiones. Nunca nombres de dispositivos, direcciones IEEE o de red, identificadores de la red, la dirección del broker ni credenciales. Los nombres solo se usan en memoria para suscribirse y no van a errores ni al registro.
- Versión recortada a 128 caracteres.
- Repositorio público: ningún dato del laboratorio. En pruebas, `192.0.2.0/24`, `127.0.0.1`, `*.simulado` y direcciones IEEE inventadas (`0x00124b00000000NN`).
- Comentarios, documentación y commits en español, sin líneas de atribución. Los textos de la interfaz, en español y en inglés.
- Rama `hito-23-zigbee2mqtt` desde `main`. Push y PR, solo cuando el usuario lo pida.
- Números que tocan: RF-126 y RF-127, DEC-65 y DEC-66, E2E-59 y E2E-60, captura `35-panel-zigbee2mqtt`.

## Lo comprobado antes de programar (2026-12-18)

Con el lector del scratchpad, contra el Zigbee2MQTT 2.6.0 del usuario: los cuatro `bridge/*` llegan retenidos al instante; `bridge/devices` trae `disabled` en cada dispositivo; la disponibilidad exacta de cada dispositivo llega en 0,04 s, como JSON con `state`; `config.devices` de `bridge/info` tiene más entradas que dispositivos reales (restos de los eliminados), por lo que la lista sale de `bridge/devices`; `bridge/health` cada 10 minutos. Según la documentación oficial, `availability: false` por dispositivo va en `config.devices.<ieee>.availability`; se comprobará en real en la tarea 6. No hay nombres con barra.

## Puntos de revisión

1. Un nombre de dispositivo con `+` o `#`: no se usa como filtro (el broker cortaría la conexión entera); ese dispositivo no se vigila. `TestCollectSkipsWildcardNames` (tarea 2).
2. Un dispositivo vigilado cuyo `availability` no llega: no cuenta como caído ni como en línea; el total sí lo incluye. `TestCollectMissingAvailability` (tarea 2).
3. `availability` desactivado en general pero activado en algún dispositivo (`true` o un objeto con `timeout`): solo se vigilan esos. `TestCollectPerDeviceAvailability` (tarea 2).
4. `bridge/state` en texto plano (`online`, versiones antiguas) además de JSON. `TestCollectPlainState` (tarea 2).
5. Topic base con barra final, vacío entre barras o con espacios: se rechaza o se normaliza igual en la API y en la integración. `TestTarget` (tarea 2) y `TestZigbee2MQTTConnectionRules` (tarea 3).

---

### Tarea 1: rama y plan

- [ ] **Paso 1:** `git switch -c hito-23-zigbee2mqtt`
- [ ] **Paso 2:** commit de este plan: «Planifica el hito 23, Zigbee2MQTT».

### Tarea 2: integración Zigbee2MQTT

**Archivos:** crear `internal/integrations/zigbee2mqtt/{zigbee2mqtt,state}.go` y sus pruebas; modificar `web/src/i18n/states.json`.

**Consume:** `mqtt.ParseURL`, `mqtt.Dial`, `Session.Read`, `Session.Close` y `mqtttest.Broker` (hito 22).

**Produce:**

```go
package zigbee2mqtt

const (
    CodeNotFound       = "z2m_not_found"
    NoteNoAvailability = "z2m_no_availability"
    DefaultBase        = "zigbee2mqtt"
)

type Data struct {
    Version         string   `json:"version"`
    Running         bool     `json:"running"`          // bridge/state es online
    DevicesTotal    int      `json:"devices_total"`    // vigilados
    DevicesOnline   *int     `json:"devices_online"`   // nil sin availability
    DevicesOffline  int      `json:"devices_offline"`
    PermitJoin      bool     `json:"permit_join"`
    RestartRequired bool     `json:"restart_required"`
    Stale           bool     `json:"stale"`
    UptimeSeconds   *int     `json:"uptime_seconds"`   // nil sin bridge/health
    MemoryMB        *float64 `json:"memory_mb"`
}
// Target valida mqtt[s]://host[:puerto][/topic-base] y devuelve el topic base (DefaultBase sin ruta).
func Target(base string) (mqtt.Address, string, error)
func New(cfg integrations.Config) integrations.Integration
func (d Data) Notes() []string          // NoteNoAvailability si Running y DevicesOnline == nil
func (d Data) State() integrations.State
```

Reglas, en el orden del diseño:

- Paso 1: `Read` de `<base>/bridge/state`, `info`, `health` y `devices`. Si falta `state`, `info` o `devices`: `&integrations.Error{Code: CodeNotFound}`. `health` es opcional.
- `bridge/state`: JSON `{"state":"online|offline"}` o el texto `online|offline`; otro valor, `bad_response`. Con `offline`, se devuelve `Data{Running: false, Version}` sin el paso 2.
- Vigilados: los de `bridge/devices` salvo `type == "Coordinator"`, `disabled: true` (en el dispositivo o en `config.devices.<ieee>`), nombres vacíos o con `+`/`#`, y los que no tengan la disponibilidad activa. Activa = `config.devices.<ieee>.availability` es `true` o un objeto; o no está y `config.availability.enabled` es `true`. `false` la desactiva.
- Paso 2, solo si hay vigilados con disponibilidad: `Read` de `<base>/<nombre>/availability` para todos ellos, en una llamada. `online`/`offline` del JSON `state` (o texto); lo que no llega o no se entiende no cuenta en ninguno de los dos.
- `DevicesTotal` cuenta todos los vigilados, con o sin disponibilidad; `DevicesOnline` es `nil` si ninguno la tiene activa.
- `Stale`: `now - health.response_time` (milisegundos) mayor que 3 × `config.health.interval` minutos (10 si falta). Sin `health`, `false`.
- `UptimeSeconds` de `health.process.uptime_sec`, `MemoryMB` de `health.process.memory_used_mb`; negativos o no numéricos, `nil`.
- Solo se decodifican los campos usados, con structs propios; `bridge/info` y `bridge/devices` no se guardan.
- El reloj se inyecta en el cliente (`now func() time.Time`) para probar `Stale`.

| Clave de `states.json` | Tono | Español | Inglés |
|---|---|---|---|
| `zigbee2mqtt.stopped` | bad | Detenido | Stopped |
| `zigbee2mqtt.stale` | warn | Datos antiguos | Stale data |
| `zigbee2mqtt.offline` | warn | {n} sin responder | {n} not responding |
| `zigbee2mqtt.permitJoin` | warn | Red abierta | Network open |
| `zigbee2mqtt.restart` | warn | Reinicio pendiente | Restart pending |
| `zigbee2mqtt.online` | good | En línea | Online |

- [ ] **Paso 1: escribir las pruebas,** con `mqtttest.Broker` y retenidos que copian la forma real (lista de dispositivos con `ieee_address`, `friendly_name`, `type`, `disabled`).
  - `TestTarget`: `mqtt://a` → base `zigbee2mqtt`; `mqtt://a/casa/z2m` y `mqtt://a/casa/z2m/` → `casa/z2m`; error con `mqtt://a/z+`, `mqtt://a/z#`, `mqtt://a/$z`, `mqtt://a/a//b` y `http://a`.
  - `TestCollect`: coordinador y 4 dispositivos, 3 `online` y 1 `offline` → `Total 4, Online 3, Offline 1`, `Running`, versión `2.6.0`, uptime y memoria de `health`.
  - `TestCollectExcluded`: uno `disabled` en `bridge/devices`, otro con `availability: false` en `config.devices`, otro desactivado en `config.devices`; un grupo y un dispositivo eliminado con `availability` retenido `offline` → ninguno cuenta.
  - `TestCollectSlashName`: `luz/cocina` con `luz/cocina/availability` `offline` → `Offline 1`.
  - `TestCollectSkipsWildcardNames`: `a+b` no se suscribe (`Packets()` sigue siendo `[1, 8, 8, 14]`) y no cuenta en el total.
  - `TestCollectMissingAvailability`: un vigilado sin mensaje → `Total 2, Online 1, Offline 0`.
  - `TestCollectPerDeviceAvailability`: global desactivado, un dispositivo con `availability: {"timeout": 3}` → solo ese se lee.
  - `TestCollectNoAvailability`: sin `config.availability` → `DevicesOnline nil`, un solo `SUBSCRIBE` y la nota `z2m_no_availability`.
  - `TestCollectPlainState`: `bridge/state` = `online` en texto.
  - `TestCollectStopped`: `offline` → `Running false`, sin paso 2.
  - `TestCollectStale`: `response_time` 31 min atrás con intervalo 10 → `Stale`; 29 min → no; sin `health` → no, y uptime y memoria `nil`.
  - `TestCollectNotFound`: sin `bridge/state` → `integrations.Code(err) == "z2m_not_found"`; con otro topic base, igual.
  - `TestZigbee2MQTTDataHidesNames`: el JSON de `Data` y el texto de los errores no contienen nombres, direcciones IEEE, `pan_id`, la dirección del broker, el usuario ni la contraseña.
  - `TestOnlyReads`: tras `Collect`, `Packets()` es `[1, 8, 8, 14]`.
  - `TestState`, con `statetest.Run`: cada fila de la tabla y su precedencia (detenido gana a datos antiguos; datos antiguos a dispositivos; dispositivos a red abierta; red abierta a reinicio), con `Params {"n": 2}` en `offline`.
- [ ] **Paso 2:** `go test ./internal/integrations/zigbee2mqtt/`. Esperado: falla, no compila.
- [ ] **Paso 3: implementar** y añadir las seis claves a `states.json`.
- [ ] **Paso 4:** `go test -race ./internal/integrations/...`. Esperado: `ok`.
- [ ] **Paso 5:** commit: «Añade la integración de Zigbee2MQTT».

### Tarea 3: API, formulario y bloque

Van juntos por `TestEveryTypeHasDefaultIcon` y `TestDefaultsMatchCatalog`.

**Archivos:**
- Modificar: `internal/api/api.go`, `internal/api/api_test.go`, `internal/icons/icons.go`, `cmd/talaia/main.go`, `web/src/api.ts`, `web/src/catalog.ts`, `web/src/App.tsx`, `web/src/Dashboard.tsx`, `web/src/i18n.tsx`, `web/src/widgets/mosquitto.tsx`
- Crear: `web/src/widgets/zigbee2mqtt.tsx`, y mover `formatUptime` a `web/src/widgets/uptime.ts` para usarlo en los dos bloques.

**Consume:** `zigbee2mqtt.Target`, `zigbee2mqtt.New`, `optionalSecret` y `missingNewSecret` (hito 22).

- [ ] **Paso 1: escribir `TestZigbee2MQTTConnectionRules`**, con la estructura de `TestMosquittoConnectionRules`. Las reglas de credenciales ya están probadas allí; aquí basta con confirmar que se aplican.

| Petición | Esperado |
|---|---|
| Alta con `http://192.0.2.40`, `mqtt://`, `mqtt://192.0.2.40/z+` o `mqtt://192.0.2.40/$z` | 400 `invalid_z2m_url` |
| Alta con `mqtt://192.0.2.40/casa/z2m/` | 201; se guarda sin la barra final |
| Alta sin usuario ni contraseña | 201, secreto `""` |
| Alta con usuario, sin contraseña | 400 `invalid_secret` |
| Edición que cambia el topic base, con usuario y sin contraseña | 400 `secret_required_for_url_change` |
| `mqtt://` con `tls_skip_verify: true` | se guarda `false`; con `mqtts://`, `true` |
| `GET /api/dashboard` con el broker simulado | sin `mqtt://`, `192.0.2.4`, nombres ni direcciones IEEE |

- [ ] **Paso 2:** `go test ./internal/api/ -run TestZigbee2MQTT`. Esperado: falla con `invalid_type`.
- [ ] **Paso 3: API.** `"zigbee2mqtt": {optionalSecret: true}`; rama de `validateConnection` como la de Mosquitto, con `zigbee2mqtt.Target` y `invalid_z2m_url`; `icons.Defaults["zigbee2mqtt"] = "zigbee2mqtt"`; `zigbee2mqtt.New` en el registro.
- [ ] **Paso 4: web.**
  - Catálogo: `iconSlug: "zigbee2mqtt"`, `siZigbee2mqtt`, `mqtt://mosquitto.local/zigbee2mqtt`.
  - Formulario: la variable `mosquitto` de `App.tsx` pasa a `mqtt`, cierta para los dos tipos, con el mismo comportamiento de usuario y contraseña opcionales. El aviso de «Probar conexión» muestra `form.note.z2m_no_availability`.
  - Bloque: cifras `figures compact` con «Dispositivos» (`3/4`, o `4` sin disponibilidad), «Encendido» y «Memoria» (`120 MB`, sin decimales); cada una se omite si es `null`. Con la nota, una línea `no-data`. Pie: `Zigbee2MQTT 2.6.0`, o `Zigbee2MQTT` sin versión.

| Clave | Español | Inglés |
|---|---|---|
| `type.zigbee2mqtt` | Zigbee2MQTT | Zigbee2MQTT |
| `catalog.desc.zigbee2mqtt` | Estado del puente y dispositivos Zigbee que no responden | Bridge status and Zigbee devices that stop responding |
| `form.url.zigbee2mqtt` | Dirección del broker MQTT | MQTT broker address |
| `form.urlHint.zigbee2mqtt` | mqtt://equipo, o mqtts:// si usa TLS. Si cambiaste el topic base, añádelo: mqtt://equipo/mi-base. | mqtt://machine, or mqtts:// if it uses TLS. If you changed the base topic, add it: mqtt://machine/my-base. |
| `form.username.zigbee2mqtt` | Usuario (opcional) | User (optional) |
| `form.usernameHint.zigbee2mqtt` | Déjalo vacío si el broker no pide usuario. Mejor uno que solo pueda leer. | Leave it empty if the broker asks for no user. A read-only one is best. |
| `form.secret.zigbee2mqtt` | Contraseña | Password |
| `form.secretHint.zigbee2mqtt` | Solo hace falta si hay usuario. | Only needed with a user. |
| `form.note.z2m_no_availability` | Zigbee2MQTT no tiene activada la disponibilidad: solo se verá el total de dispositivos. | Zigbee2MQTT has availability turned off: only the device total will show. |
| `error.invalid_z2m_url` | La dirección debe tener la forma mqtt://host[:puerto][/topic-base]. El topic base no admite +, # ni empezar por $. | The address must look like mqtt://host[:port][/base-topic]. The base topic can't contain + or # or start with $. |
| `collect.z2m_not_found` | No se encuentra Zigbee2MQTT en el broker. Revisa el topic base y los permisos del usuario. | Zigbee2MQTT can't be found on the broker. Check the base topic and the user's permissions. |
| `zigbee2mqtt.devices` | Dispositivos | Devices |
| `zigbee2mqtt.uptime` | Encendido | Uptime |
| `zigbee2mqtt.memory` | Memoria | Memory |
| `zigbee2mqtt.noAvailability` | Sin disponibilidad: actívala en Zigbee2MQTT para ver qué dispositivos responden. | No availability: turn it on in Zigbee2MQTT to see which devices respond. |

- [ ] **Paso 5:** `make test && make build`. Esperado: pruebas en verde y compilación sin errores de TypeScript.
- [ ] **Paso 6:** commit: «Añade el bloque de Zigbee2MQTT».

### Tarea 4: simulador y pruebas E2E

**Archivos:** modificar `e2e/fake-mqtt.mjs` y `e2e/run.mjs`.

**Consume:** `fakeMQTT(13011)` y su `state.retained`, `state.published` (hito 22).

- [ ] **Paso 1: escribir los escenarios.** En el simulador, una función exportada `z2mRetained({offline, permitJoin, stopped})` que devuelve los retenidos de un Zigbee2MQTT con nombres e IEEE inventados (uno con barra, un grupo y un eliminado con `availability`), para asignarlos a `state.retained`.
  - E2E-59, alta: `mqtt://…/z+` muestra el error de dirección; con otro topic base, «Probar conexión» da el mensaje de `z2m_not_found`; con todo bien, «Funciona» y se guarda.
  - E2E-60, panel: «En línea» en verde, `4/4`, encendido, memoria y `Zigbee2MQTT 2.6.0`, captura `shot(block, "35-panel-zigbee2mqtt")`; con dos dispositivos `offline`, «2 sin responder» en ámbar; con `permit_join`, «Red abierta»; con `bridge/state` `offline`, «Detenido» en rojo; `state.published === 0`; la API pública no contiene ningún nombre ni IEEE del simulador. Al terminar, borra su conexión, como E2E-58, para no romper E2E-54.
  - E2E-04: el catálogo pasa de 11 a 12.
  - E2E-14: añadir los nombres e IEEE del simulador a la lista de fugas.
- [ ] **Paso 2:** `make e2e`. Esperado: 60 escenarios correctos.
- [ ] **Paso 3:** commit: «Prueba Zigbee2MQTT de extremo a extremo».

### Tarea 5: documentación

**Archivos:** los de la tabla de `CLAUDE.md`, los dos manuales, `README.md` y `README.es.md`.

- [ ] **Paso 1: requisitos.** RF-126, estado del puente, recuento de dispositivos, tiempo encendido, memoria y versión; RF-127, aviso cuando algún dispositivo vigilado deja de responder, con recuento y sin nombres.
- [ ] **Paso 2: decisiones.** DEC-65, la lista de dispositivos sale de `bridge/devices` y su disponibilidad se lee por nombre exacto (no cuentan grupos ni restos; `config.devices` tiene entradas de dispositivos eliminados); DEC-66, un dispositivo sin mensaje de disponibilidad no cuenta como caído, y uno con `+` o `#` en el nombre no se vigila.
- [ ] **Paso 3: arquitectura, diseño funcional y plan de pruebas.** La tabla de estados, `z2m_not_found` en la tabla de errores, cada prueba nueva con su requisito, la trazabilidad y la fila «Hito 23, antes de programar» con lo comprobado el 2026-12-18 (sin decir cómo se accede al broker).
- [ ] **Paso 4: estado y cambios.** Fila del hito 23, «Programado; pendiente de verificar con el Zigbee2MQTT del cliente», historial y las limitaciones del diseño que tocan a Zigbee2MQTT (10 minutos y 25 horas para darse por caído).
- [ ] **Paso 5: manuales y README.** Cómo añadir el bloque, el topic base, cómo activar la disponibilidad en Zigbee2MQTT y cómo excluir un dispositivo con `availability: false`, con enlace a la documentación oficial. Una fila en la tabla de problemas para `z2m_not_found`.
- [ ] **Paso 6:** `make screenshots`, restaurar las capturas que solo cambian por el renderizado, y `make docs-check`. Esperado: «Documentación coherente».
- [ ] **Paso 7:** commit: «Documenta la integración de Zigbee2MQTT».

### Tarea 6: comprobación final y verificación real

- [ ] **Paso 1:** `make test`, `make e2e` y `make docs-check`, todo en verde.
- [ ] **Paso 2:** revisión de la rama completa con un revisor nuevo y con el subagente `revisor-de-hito`, y corregir lo que encuentren.
- [ ] **Paso 3:** `make dist`, y dar al usuario los comandos para instalarlo en su Talaia, uno a uno.
- [ ] **Paso 4: verificación con el usuario, un paso cada vez.**
  - Bloque en verde con el recuento correcto.
  - Un dispositivo enchufado desconectado hasta el ámbar (unos 10 minutos) y su aviso por Telegram y ntfy; al reconectarlo, verde y aviso de recuperación.
  - Un dispositivo con `availability: false` en `configuration.yaml` y Zigbee2MQTT reiniciado: el total baja en uno. Después se deja como estaba.
- [ ] **Paso 5:** registrar la verificación y lo que quede sin verificar; fila del hito a «Terminado y verificado»; enseñar el diff al usuario avisando de cualquier dato expuesto y pedirle permiso para el push y el PR.
