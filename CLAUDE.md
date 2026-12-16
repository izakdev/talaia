# Talaia

Dashboard autoalojado en Go y React. Empieza por [docs/README.md](docs/README.md).

## Documentación obligatoria

Un cambio no está terminado hasta que su documentación está actualizada en el mismo cambio. Idioma: español, salvo `README.md`, que está en inglés y tiene su versión en español en `README.es.md`, y el manual de usuario en inglés, `docs/user/user-manual.md`, traducción del español: cambia siempre ambas versiones.

| Si cambia… | Actualiza |
|---|---|
| Un requisito o su estado | `docs/proyecto/01-requisitos.md` |
| Componentes, API, datos, seguridad o despliegue | `docs/proyecto/02-arquitectura.md` |
| Pantallas, reglas o mensajes | `docs/proyecto/03-diseno-funcional.md` y los dos manuales de usuario |
| Pruebas | `docs/proyecto/04-plan-de-pruebas.md`, incluida la trazabilidad |
| Una decisión técnica | `docs/proyecto/05-decisiones.md`; no se reescriben las anteriores |
| Cualquier entrega o limitación | `docs/proyecto/06-estado-y-cambios.md` |
| Algo visible para el usuario | `docs/usuario/manual-de-usuario.md`, su traducción `docs/user/user-manual.md` y, con `make screenshots`, las capturas de ambos |

Al cerrar un hito o una integración, registra también la verificación contra el servicio real en el plan de pruebas y los datos sin verificar.

No incluyas IP, dominios ni otros datos del laboratorio del autor en el repositorio.

## Comprobaciones antes de entregar

Si el cambio toca código (cualquier archivo que no sea Markdown, ni esté en `docs/` o `.claude/`):

```sh
make test
make e2e
make docs-check
```

Si solo cambia documentación, basta con `make docs-check`. La CI hace lo mismo: clasifica los archivos con `scripts/ci-cambios.sh` y, con solo documentación, se salta `test` e `installer` y ejecuta solo `docs`, en un minuto (DEC-52). No mezcles en un PR de documentación un cambio de código «pequeño»: haría que la CI lo pruebe todo, como debe.

## Herramientas de Claude Code

En `.claude/`, versionadas con el proyecto:

- Skills: `publicar` (publicar una versión), `nueva-integracion` (añadir un servicio o una opción) y `explorar-api` (consultar la API real sin ver secretos).
- Subagente `revisor-de-hito`: revisa la documentación obligatoria, las fugas y la verificación real antes del commit o del PR.
- Hooks: bloquean IP domésticas y las expresiones de `.claude/datos-laboratorio.local` (lista privada, fuera de Git) al escribir en el repositorio; formatean el Go editado y ejecutan `docs-check` al tocar la documentación.

## Convenciones

- Una rama y un pull request por hito; si el anterior no está fusionado, la rama parte de él.
- Mensajes de commit en español.
- Integraciones de solo lectura; los datos que devuelven son públicos, sin URL ni credenciales.

## Trabajo entre dispositivos (Mac / LXC)
- El repo vive en el NAS: es la misma carpeta, accesible desde el Mac y el LXC en sus rutas correspondientes.
- Usar un solo dispositivo a la vez. Antes de cambiar de dispositivo, commit en una rama.
- Al empezar, leer `NOTAS.md` si existe. Al cerrar o cuando se pida, actualizarlo con: dónde estamos, qué falta y decisiones tomadas.
- Datos de ejecución (`talaia.db`, `secret.key`): siempre en un directorio local de cada máquina, nunca en el NAS (SQLite WAL no es fiable sobre NFS). En el LXC: `-data ~/talaia-data`.
- `data/` del repo es solo respaldo; no ejecutar Talaia sobre él.
- `bin/` y `web/dist` están en la carpeta compartida: compilar solo en un dispositivo cada vez.
- El LXC tiene Go, Node 24, make, jq y gcc. Si falta otra herramienta, indicarlo.
