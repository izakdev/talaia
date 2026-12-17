# Diseño: Mosquitto y Zigbee2MQTT por MQTT (hitos 22 y 23)

Estado: aprobado por el cliente el 2026-12-17.

## Intención

El cliente quiere ver en Talaia si Mosquitto y Zigbee2MQTT funcionan y enterarse, además, si un dispositivo Zigbee deja de responder. Los dos servicios se leen del mismo broker: Zigbee2MQTT publica en él su estado, y Mosquitto, sus estadísticas.

## Objetivos

- Dos tipos de conexión y dos bloques, «Mosquitto» y «Zigbee2MQTT», cada uno con su icono, su color y sus avisos (decisión del cliente).
- Aviso cuando cualquier dispositivo Zigbee vigilado deja de responder, con un recuento y sin nombres (decisión del cliente).
- Solo lectura: Talaia se conecta, se suscribe, lee y se desconecta. Nunca publica.

## Fuera de alcance

- CPU y memoria de los LXC: MQTT no las da, y el sitio para ellas es el bloque de Proxmox.
- Elegir qué dispositivos vigilar. Todos deben estar encendidos; una excepción se marca en Zigbee2MQTT con `availability: false`.
- Nombres, batería, calidad de señal y mapa de la red Zigbee.
- Conexión permanente al broker, certificados de cliente y MQTT por WebSocket.
- Ver tópicos elegidos por el usuario. Sería otra integración.

## Lo que lo haría fracasar

- Publicar por error un mensaje en el broker: podría accionar un dispositivo.
- Que salgan en el panel nombres de dispositivos, identificadores de la red, direcciones o credenciales.
- Un verde falso con Zigbee2MQTT parado, o un ámbar por dispositivos que ya no existen.
- Que las dos conexiones se expulsen entre sí del broker por usar el mismo identificador de cliente.

## Enfoques considerados

1. **Dos conexiones y dos bloques, con lectura puntual en cada refresco (elegido por el cliente).** Son dos servicios que fallan por separado, y cada uno avisa de lo suyo. A cambio, la dirección y las credenciales se escriben dos veces, y si cae el broker llegan dos avisos.
2. **Un bloque «MQTT» con la opción de mostrar Zigbee2MQTT,** como WireGuard en OPNsense. Una sola conexión y un solo aviso, pero un único color para dos servicios.
3. **Dos bloques con conexión permanente.** Los cambios llegarían al instante, pero obligaría a un mecanismo distinto del sondeo de `collector` solo para MQTT.

## Diseño

### 1. Cliente MQTT común (`internal/integrations/mqtt`, hito 22)

- Cliente propio de MQTT 3.1.1, sin dependencias, como el de NUT (DEC-46). Solo sabe enviar `CONNECT`, `SUBSCRIBE` y `DISCONNECT`: no existe código para `PUBLISH`. Una biblioteca completa traería publicación, reconexión y sesiones que no se usan.
- `CleanSession`, QoS 0 e identificador aleatorio en cada conexión (`talaia-` y 8 caracteres hexadecimales).
- Dirección `mqtt://host[:1883]` o `mqtts://host[:8883]`, sin credenciales, parámetros ni fragmento. `mqtts` respeta «No comprobar el certificado»; con `mqtt` esa opción se desactiva.
- Lectura: se piden tópicos exactos, sin comodines. Termina en cuanto llegan todos; si falta alguno, tras 1 s sin mensajes desde la confirmación de la suscripción, o a los 5 s. Se respeta el plazo del contexto.
- Límite de 8 MiB por paquete. Un paquete mal formado o un servidor que no habla MQTT da `bad_response`.
- `CONNACK` 4 o 5 dan `unauthorized`; cualquier otro rechazo, `bad_response`. Un tópico denegado (`SUBACK` 0x80) o que no llega es un dato que falta, y cada integración decide qué significa.

### 2. Credenciales opcionales

Mosquitto puede funcionar con usuario y contraseña o sin ellos, y ninguna integración actual tiene credenciales opcionales. Se añade `optionalSecret` a `connectionTypes`:

| Caso | Resultado |
|---|---|
| Sin usuario | Se guarda un secreto vacío y no se envían credenciales. Quitar el usuario de una conexión borra su contraseña |
| Con usuario, al crear | La contraseña es obligatoria |
| Con usuario, al editar sin escribir contraseña | Se conserva la guardada, salvo que antes no hubiera usuario o cambie la dirección: entonces es obligatoria |

El formulario muestra los dos campos como opcionales y recomienda un usuario de solo lectura. «Probar conexión» sigue las mismas reglas.

### 3. Bloque Mosquitto (hito 22)

Se suscribe solo a estos tópicos de `$SYS/broker/`: `version`, `uptime`, `clients/connected` y `load/messages/received/1min`.

| Estado | Color | Cuándo |
|---|---|---|
| En marcha | Verde | El broker acepta la conexión |
| Sin respuesta | Rojo | No responde o rechaza el acceso |

- Muestra los clientes conectados, los mensajes recibidos por minuto, el tiempo encendido y la versión.
- Si el broker responde pero no llega ningún dato de `$SYS` (sin permiso o desactivado), sigue en verde con la nota «Faltan algunos datos».
- Solo se cuentan los mensajes recibidos: los enviados incluyen los que lee la propia Talaia.

### 4. Bloque Zigbee2MQTT (hito 23)

Dirección `mqtt://host[:puerto][/topic-base]`; sin ruta, `zigbee2mqtt`. El topic base no admite `+`, `#` ni empezar por `$`.

Lectura en dos pasos, en la misma conexión:
1. `bridge/state`, `bridge/info`, `bridge/health` y `bridge/devices`.
2. `<nombre>/availability` de cada dispositivo de la lista, uno a uno. Así no cuentan los grupos ni los mensajes retenidos de dispositivos eliminados, y sirven los nombres con barra.

No cuentan el coordinador, los dispositivos desactivados ni los que tienen `availability: false`.

El primer estado que se cumpla, en este orden:

| Estado | Color | Cuándo |
|---|---|---|
| Detenido | Rojo | `bridge/state` es `offline` |
| Datos antiguos | Ámbar | El último `bridge/health` tiene más de tres veces su intervalo (30 minutos por defecto) |
| 2 sin responder | Ámbar | Algún dispositivo vigilado está `offline` |
| Red abierta | Ámbar | `permit_join` está activo |
| Reinicio pendiente | Ámbar | `restart_required` está activo |
| En línea | Verde | Nada de lo anterior |

- Muestra los dispositivos que responden sobre el total («6/7»), el tiempo encendido, la memoria y la versión.
- Sin `availability` en Zigbee2MQTT, muestra solo el total de dispositivos, y el manual explica cómo activarlo.
- Sin `bridge/health`, omite el tiempo encendido, la memoria y la comprobación de datos antiguos.
- Si no llega `bridge/state`, la conexión falla con un código propio, `z2m_not_found`: «No se encuentra Zigbee2MQTT en el broker. Revisa el topic base y los permisos del usuario».

### 5. Qué no se publica

La API pública lleva solo recuentos, estados, tiempos, memoria y versiones. `bridge/info` y `bridge/devices` contienen además la dirección del broker, identificadores de la red, direcciones de los dispositivos y sus nombres. Solo se decodifican los campos usados; los nombres se usan en memoria para suscribirse y no salen del paquete ni van al registro. Las versiones se recortan a 128 caracteres.

### 6. Pruebas

- **Go:** broker simulado por TCP. Lectura correcta, paquetes partidos, paquete demasiado grande, servidor que no es MQTT, acceso rechazado y plazo agotado. Una prueba comprueba que el servidor solo recibe `CONNECT`, `SUBSCRIBE` y `DISCONNECT`.
- **Datos:** cada rama de las dos tablas de estado, grupos y restos que no cuentan, nombres con barra, sin `availability`, sin `$SYS`, y ninguna fuga en `Data`.
- **API:** la tabla de credenciales opcionales, caso por caso.
- **E2E:** un broker simulado para los dos bloques, con alta, prueba de conexión, cada color y la comprobación de fugas de la API pública.
- **Real:** en el Proxmox del cliente, con cada bloque en verde, un dispositivo desenchufado hasta pasar a ámbar, y su aviso.

## Entrega

- **Hito 22:** cliente MQTT, credenciales opcionales y Mosquitto.
- **Hito 23:** Zigbee2MQTT, sobre lo anterior.

Una rama y un PR por hito, con la documentación obligatoria y los dos manuales en el mismo cambio.

## Limitaciones previstas

- Un dispositivo enchufado tarda unos 10 minutos en darse por caído, y uno de pilas, 25 horas: son los plazos por defecto de Zigbee2MQTT.
- Cada refresco abre una conexión, y Mosquitto la anota en su registro si tiene activado `connection_messages`.
- Talaia puede contarse a sí misma entre los clientes conectados.
- Con `mqtt://`, las credenciales viajan en claro por la red.

## Comprobado antes de programar

Leído el 2026-12-17 de un Mosquitto 2.1.4 y un Zigbee2MQTT 2.6.0 reales, solo con suscripciones: todos los tópicos de este diseño llegan retenidos y de inmediato, y `availability` publica JSON con `state`. La forma de las respuestas coincide con la documentación y el código de Zigbee2MQTT.

**Sin comprobar:** dispositivos de pilas, nombres con barra, dispositivos desactivados, dónde aparece `availability: false` en `bridge/info`, `mqtts` y un usuario con permisos limitados.

## Decisiones que quedan para quien lo programe

- La disposición exacta del bloque, reutilizando los estilos de los demás.
- La numeración de requisitos, decisiones y pruebas: los últimos usados son RF-122, DEC-61 y E2E-56.
