# Requisitos

## Objetivo

Talaia es un dashboard autoalojado para ver de un vistazo el estado de los servicios de un laboratorio doméstico. Debe servir como página inicial del navegador y poder instalarlo cualquiera en Proxmox.

**Principio rector:** hacer solo lo necesario para visualizar los servicios. Si un dato ya existe en otra aplicación, se consulta allí.

## Alcance de la fase 1

- **Incluido:** dashboard, administración e integraciones de solo lectura con Proxmox VE, Home Assistant y AdGuard Home, más un LXC instalable.
- **Excluido:** histórico propio, alertas y acciones sobre los servicios, como arrancar máquinas o activar entidades.

## Alcance de la fase 2

- **Incluido:** integraciones de solo lectura con OPNsense, Portainer y WGDashboard, en este orden.
- **Aparcado:** Grafana, a petición del cliente, porque no lo usa de momento.
- **Ampliación:** NAS QNAP (QTS y QuTS hero) por SNMPv3, a petición del cliente, en el hito 14.
- **Ampliación:** SAI a través de un servidor NUT (`upsd`), a petición del cliente, en el hito 15.
- **Ampliación:** avisos por Telegram, ntfy o webhook cuando un servicio cambia de color, en el hito 16. Siguen excluidas las acciones sobre los servicios.
- **Ampliación:** disponibilidad de cualquier equipo de red por TCP o HTTP, sin credenciales, para los switches sin API ni SNMP del cliente, en el hito 17. Sin ICMP.
- **Ampliación:** broker MQTT Mosquitto, a petición del cliente, en el hito 22, y Zigbee2MQTT, leído del mismo broker, en el hito 23.

## Estados

- **Implementado:** disponible en el código y cubierto por pruebas.
- **Parcial:** disponible con limitaciones, indicadas en el requisito.
- **Pendiente:** planificado para el hito indicado.
- **Propuesto:** detectado durante el proyecto, todavía sin hito asignado.

## Requisitos funcionales

### Acceso y administración

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-01 | El dashboard es accesible sin iniciar sesión, para usarlo como página inicial | 1 | Implementado |
| RF-02 | La administración está separada y exige iniciar sesión | 1 | Implementado |
| RF-03 | Un asistente crea el administrador en el primer arranque y no se puede repetir | 1 | Implementado |
| RF-04 | El administrador puede iniciar y cerrar sesión; los intentos fallidos repetidos se bloquean | 1 | Implementado |
| RF-05 | La interfaz está disponible en español e inglés; el idioma elegido se recuerda y se aplica a las demás pestañas del navegador | 1 | Implementado |
| RF-06 | La interfaz se adapta a móvil y sigue el modo claro u oscuro del sistema | 1 | Implementado |
| RF-07 | El dashboard puede exigir inicio de sesión si se configura así, también para quien ya lo tenga abierto | 5 | Implementado |
| RF-08 | El administrador puede cambiar su contraseña desde la web y recuperarla con acceso al equipo | 5 | Implementado |

### Conexiones

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-10 | El administrador puede crear, editar y eliminar conexiones | 1 | Implementado |
| RF-11 | Puede haber varias conexiones del mismo servicio | 1 | Implementado |
| RF-12 | Los servicios se eligen en un catálogo con iconos y búsqueda, usable con decenas de entradas | 2 | Implementado |
| RF-13 | Una conexión se puede probar antes de guardarla, sin almacenar nada | 2 | Implementado |
| RF-14 | Las credenciales nunca se devuelven y al cambiar la URL hay que volver a escribirlas | 1 | Implementado |

### Dashboard

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-20 | El dashboard se actualiza solo, sin recargar la página | 2 | Implementado |
| RF-21 | Si un servicio falla, solo se degrada su bloque, que indica el fallo y conserva el último dato con su antigüedad | 2 | Implementado |
| RF-25 | Cada bloque enlaza con su servicio. El enlace es la URL de conexión o una dirección propia, porque Talaia y el navegador pueden llegar al servicio por rutas distintas | 4 | Implementado |
| RF-22 | El administrador elige qué servicios se muestran, y los coloca y redimensiona arrastrando o con controles de teclado. Lo que no está en el panel no sale por la API pública | 5 | Implementado |
| RF-23 | El dashboard admite varias páginas | 5 | Implementado |
| RF-26 | El dashboard resume, en su columna lateral o en su barra superior, el peor estado de los servicios de todas sus páginas, con el motivo de cada uno que necesita atención y un enlace a su bloque; los bloques con aviso o fallo se distinguen a distancia | 11, 19 | Implementado |
| RF-27 | Cada bloque del dashboard queda justo debajo del anterior de sus columnas, según la altura real de su contenido, y el dashboard usa todo el ancho de la ventana | 13 | Implementado |
| RF-120 | El dashboard sirve de página de inicio del navegador: en una ventana de 2000 × 1100 px caben doce servicios sin desplazarse, y una lista de accesos lleva a cada servicio del panel con un clic, también en el móvil | 19 | Implementado |
| RF-121 | El administrador elige qué servicios salen en los accesos de la columna y guarda enlaces a sitios que Talaia no vigila, en grupos con nombre y en el orden que quiera, que se muestran en la columna y en la fila del móvil debajo de los servicios | 20 | Implementado |
| RF-128 | En la columna, el apartado de servicios y cada grupo de enlaces se pliegan y despliegan con su título, que indica su estado con un triángulo. Cada navegador recuerda los suyos, y un apartado de servicios plegado marca el peor estado si alguno pide atención | 25 | Implementado |
| RF-24 | El dashboard admite tema claro, oscuro o del sistema, y color de acento | 5 | Implementado |
| RF-28 | Cada bloque lleva junto a su nombre el icono de su servicio, el mismo del catálogo. Cada conexión puede cambiarlo por cualquier logotipo de `simple-icons` o quedarse sin icono, sin que el navegador pida nada a terceros. El icono se ve en modo claro y oscuro, y en el móvil | — | Implementado |

### AdGuard Home

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-30 | Muestra el estado de la protección y del servidor DNS | 2 | Implementado |
| RF-31 | Muestra consultas, porcentaje de bloqueo y tiempo medio de respuesta | 2 | Implementado |
| RF-32 | El top de dominios consultados y bloqueados es opcional por conexión y está desactivado por defecto; desactivado, no sale por la API pública | 2 | Implementado |

### Proxmox VE

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-40 | Muestra una visión agregada: quórum, nodos, VM, LXC, CPU y RAM. Admite clúster y nodo independiente | 3 | Implementado |
| RF-41 | Muestra cada nodo con su CPU, RAM y disco, y sus VM y LXC con sus consumos | 3 | Implementado |
| RF-42 | El detalle de VM y LXC es opcional por conexión y está activado por defecto; desactivado, no sale por la API pública | 3 | Implementado |

Verificado con un clúster real. Los casos aún sin probar en real están en el [plan de pruebas](04-plan-de-pruebas.md#verificaciones-manuales).

### Home Assistant

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-50 | Muestra el estado del servicio: en marcha, arrancando, modo seguro o de recuperación | 4 | Implementado |
| RF-51 | Muestra solo las entidades elegidas en la administración, hasta 200; las demás no salen por la API pública | 4 | Implementado |
| RF-52 | Muestra por separado los consumos, a partir de los sensores elegidos con clase de potencia o energía | 4 | Implementado |
| RF-53 | Muestra CPU y memoria de Home Assistant, y disco y arranque del equipo, si hay Supervisor y token de administrador | 4 | Implementado |
| RF-54 | Muestra un resumen opcional, activado por defecto: luces, interruptores y otros elementos activos, entidades, no disponibles, actualizaciones e integraciones. No incluye personas, cerraduras, alarmas ni puertas | 4 | Implementado |

Verificado con un Home Assistant real en local y con la instalación del cliente, con Supervisor. Los casos aún sin probar en real están en el [plan de pruebas](04-plan-de-pruebas.md#verificaciones-manuales).

### OPNsense

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-70 | Muestra CPU, tiempo encendido y, si los privilegios lo permiten, memoria, disco y versión | 7 | Implementado |
| RF-71 | Muestra el estado de cada gateway, con su latencia y pérdida si se monitoriza, y distingue los que no se monitorizan | 7 | Implementado |
| RF-72 | Muestra la velocidad y el total de tráfico de la WAN | 7 | Implementado |
| RF-73 | Solo hace lecturas, funciona con un usuario de privilegios limitados y avisa si faltan datos por ello | 7 | Implementado |
| RF-74 | Si se activa, muestra cada instancia de WireGuard con su estado, sus peers conectados sobre el total y su tráfico, sin nombres de peers, claves ni direcciones | 10 | Implementado |
| RF-122 | Si se activa, muestra cada instancia de OpenVPN con su papel (servidor o cliente), su estado, los clientes conectados a cada servidor y su tráfico, sin nombres de clientes, usuarios ni direcciones; se puede ver junto a WireGuard, solo o ninguno | 21 | Implementado |

### Portainer

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-80 | Muestra cada entorno Docker y, a partir del recuento de Portainer, sus contenedores en marcha y con problemas | 8 | Implementado |
| RF-81 | Solo hace lecturas, funciona sin un usuario administrador y no publica URL ni datos de los entornos | 8 | Implementado |

### WGDashboard

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-90 | Muestra cada túnel con su estado y, según WGDashboard, sus peers conectados sobre el total y su tráfico acumulado | 9 | Implementado |
| RF-91 | Solo hace lecturas y no publica claves, direcciones, puertos ni nombres de peers | 9 | Implementado |

### QNAP

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-100 | Muestra la CPU, la memoria y el uso del almacenamiento; cada disco con su salud SMART y su temperatura; cada volumen con su estado y su uso; la temperatura de la CPU y del sistema, y la versión del firmware | 14 | Implementado |
| RF-101 | Marca en rojo un disco con fallo SMART, un almacenamiento degradado o con errores y una temperatura crítica; y en ámbar un aviso SMART, una sincronización, un volumen por encima del 90 %, una temperatura alta y un ventilador averiado | 14 | Implementado |
| RF-102 | Consulta por SNMPv3 con autenticación y cifrado, solo lee, no necesita una cuenta de QTS y no publica el nombre del equipo, el modelo, los números de serie, los nombres de los volúmenes ni la dirección | 14 | Implementado |

### SAI (NUT)

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-103 | Muestra si el SAI tiene red, la carga de la batería (y si se está cargando), la autonomía estimada, el modelo y la versión de NUT | 15 | Implementado |
| RF-104 | Marca en verde «Con red»; en ámbar «Con batería», «Cambiar batería» y «Sobrecarga»; y en rojo «Batería baja» y el servidor sin respuesta o sin datos del SAI | 15 | Implementado |
| RF-105 | Lee del servidor NUT por su protocolo de red sin usuario ni contraseña, solo con órdenes de consulta, elige el único SAI del servidor si no se indica otro, y no publica el nombre del SAI en NUT, su número de serie, el driver ni la dirección | 15 | Implementado |

### Disponibilidad

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-114 | Comprueba si un equipo responde, con una conexión y un bloque por equipo: por TCP abre la conexión al puerto indicado y la cierra, y por HTTP o HTTPS hace un `GET` sin seguir las redirecciones. Muestra la latencia y el tipo de prueba | 17 | Implementado |
| RF-115 | Marca en verde «Responde» si conecta por TCP o el HTTP devuelve un código 2xx o 3xx; en ámbar «Responde con HTTP …» con otro código; y en rojo el equipo que no responde, agota el plazo o falla el TLS | 17 | Implementado |
| RF-116 | No pide credenciales ni envía datos al equipo, y no publica su dirección, su puerto ni su URL: solo el estado, la latencia, el tipo de prueba y el código HTTP | 17 | Implementado |

### Impresora (IPP)

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-117 | Muestra el estado de la impresora (lista, imprimiendo, detenida), sus avisos (atasco, sin papel, tapa abierta…), el nivel de cada tóner o tinta con su color, si no acepta trabajos, el modelo y el firmware | 18 | Implementado |
| RF-118 | Marca en verde «Lista» e «Imprimiendo»; en ámbar un consumible en su nivel bajo o por debajo y los avisos que no impiden imprimir (tóner bajo, poco papel, tambor casi agotado…); y en rojo los errores que impiden imprimir (atasco, tapa abierta, sin papel, sin tóner…), la impresora detenida y la que no responde | 18 | Implementado |
| RF-119 | Lee la impresora por IPP (`ipp://` o `ipps://`) sin credenciales, solo con la operación de consulta `Get-Printer-Attributes`, y no publica su nombre, su ubicación, su UUID, su número de serie, el mensaje de su pantalla ni su dirección | 18 | Implementado |

### Mosquitto (MQTT)

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-123 | Muestra si el broker funciona, los clientes conectados, los mensajes recibidos por minuto, el tiempo encendido y la versión. Si el broker acepta la conexión pero no deja leer sus estadísticas, sigue en verde y lo indica | 22 | Implementado |
| RF-124 | El usuario y la contraseña son opcionales: sin usuario se conecta sin credenciales, y quitar el usuario borra la contraseña guardada | 22 | Implementado |
| RF-125 | Solo lee: se conecta, se suscribe y se desconecta, sin código para publicar mensajes, y no publica en el panel la dirección, el usuario ni los nombres de los clientes | 22 | Implementado |

### Zigbee2MQTT (MQTT)

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-126 | Muestra si el puente Zigbee2MQTT funciona, cuántos dispositivos vigilados responden sobre el total, el tiempo encendido, la memoria y la versión. Marca en rojo el puente detenido y en ámbar los datos antiguos, la red abierta a nuevos dispositivos y un reinicio pendiente. Con las mismas credenciales opcionales y la misma lectura sin publicar que Mosquitto | 23 | Implementado |
| RF-127 | Pasa a ámbar, con el número de dispositivos que no responden y sin sus nombres, cuando alguno de los vigilados deja de responder. No cuentan el coordinador, los dispositivos desactivados, los excluidos con `availability: false`, los grupos ni los restos de dispositivos eliminados | 23 | Implementado |

### Notificaciones

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-106 | Avisa por los canales activos cuando un servicio del panel pasa a ámbar o a rojo y cuando vuelve a verde, sin ningún navegador abierto. Los cambios dentro del mismo color y los estados neutros («Consultando…», «Sin túneles») no avisan | 16 | Implementado |
| RF-107 | Solo avisa si el cambio dura el tiempo elegido (sin espera, 1, 2, 5, 10 o 15 minutos; 2 por defecto). Los cambios que coinciden van en un solo mensaje | 16 | Implementado |
| RF-108 | Canales de Telegram (bot), ntfy (ntfy.sh o servidor propio) y webhook JSON, uno o varios a la vez, con el botón «Enviar prueba». El token, el tópico y la URL se guardan cifrados y nunca salen del servidor | 16 | Implementado |
| RF-109 | Cada conexión puede dejar de avisar sin dejar de verse en el panel. Al volver a activarla no llega un aviso atrasado | 16 | Implementado |
| RF-110 | El aviso lleva el nombre de cada servicio y su estado tal como sale en el panel, en español o en inglés, sin URL, IP, credenciales ni nombres internos | 16 | Implementado |
| RF-111 | La administración muestra los 50 últimos envíos con su resultado y, si fallan, el motivo, sin direcciones ni respuestas del servicio | 16 | Implementado |
| RF-112 | Un reinicio de Talaia no repite avisos ya enviados | 16 | Implementado |
| RF-113 | Talaia calcula el color y el estado de cada servicio en el servidor: el panel y los avisos usan la misma regla | 16 | Implementado |

### Instalación

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RF-60 | Un comando en el host Proxmox crea y configura un LXC autónomo, no privilegiado y con arranque automático | 6 | Implementado |
| RF-61 | Un comando actualiza Talaia con copia de seguridad y vuelve a la versión anterior si la nueva no arranca o falla algún paso con el servicio parado | 6 | Implementado |
| RF-62 | El primer arranque instalado está protegido con un código de un solo uso, para que nadie en la red cree antes el administrador | 6 | Implementado |

## Requisitos no funcionales

| ID | Requisito | Hito | Estado |
|---|---|---|---|
| RNF-01 | Solo datos en vivo: Talaia no guarda histórico | 2 | Implementado |
| RNF-02 | Las integraciones son de solo lectura | 2 | Implementado |
| RNF-03 | El navegador nunca contacta con los servicios ni recibe sus tokens: el backend actúa de intermediario | 2 | Implementado |
| RNF-04 | Las credenciales se guardan cifradas, con la clave fuera de la base de datos | 1 | Implementado |
| RNF-05 | Autónomo: un binario con SQLite embebida y sin dependencias externas ni de Internet en ejecución. Los avisos opcionales por Telegram o ntfy.sh necesitan salida a Internet; el resto sigue funcionando sin ella | 1 | Implementado |
| RNF-06 | Funciona en un LXC de 1 vCPU, 512 MB de RAM y 4 GB de disco | 6 | Implementado |
| RNF-07 | Añadir una integración no exige cambiar el núcleo de recolección | 2 | Implementado |
| RNF-08 | Accesibilidad básica: teclado, foco visible, estados no solo por color y respeto a la reducción de movimiento | 1 | Parcial: aplicado en el diseño, sin auditoría formal |
| RNF-09 | Binarios para Linux amd64 y arm64, publicados con sus sumas de comprobación | 1 | Implementado |
| RNF-10 | Código abierto con licencia MIT y sin datos del laboratorio del autor en el repositorio | 1 | Implementado |
| RNF-11 | La documentación se mantiene al día con cada cambio | 2 | Implementado |

## Trazabilidad

La relación entre requisitos y pruebas está en el [plan de pruebas](04-plan-de-pruebas.md#trazabilidad).
