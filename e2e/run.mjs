// Pruebas de extremo a extremo. Requiere el binario compilado: make build.
// Los identificadores E2E-xx están descritos en docs/proyecto/04-plan-de-pruebas.md.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { fakeAdGuard, PASSWORD, USER } from "./fake-adguard.mjs";
import { fakeHomeAssistant, HA_TOKEN } from "./fake-homeassistant.mjs";
import { fakeOPNsense, OPN_KEY, OPN_SECRET } from "./fake-opnsense.mjs";
import { fakePortainer, PORTAINER_TOKEN } from "./fake-portainer.mjs";
import { fakeWGDashboard, WGDASHBOARD_KEY } from "./fake-wgdashboard.mjs";
import { fakeProxmox, TOKEN } from "./fake-proxmox.mjs";
import { fakeQNAP, QNAP_AUTH, QNAP_PRIV, QNAP_USER } from "./fake-qnap.mjs";
import { fakeMQTT, MQTT_PASSWORD, MQTT_USER, Z2M_IEEE, Z2M_NAMES, z2mRetained } from "./fake-mqtt.mjs";
import { fakeNUT, NUT_SERIAL, NUT_UPS } from "./fake-nut.mjs";
import { AVAILABILITY_PATH, fakeAvailability } from "./fake-availability.mjs";
import { fakePrinter, PRINTER_LOCATION, PRINTER_NAME, PRINTER_SERIAL } from "./fake-printer.mjs";
import { BAD_TELEGRAM_TOKEN, fakeNotify, NTFY_TOKEN, NTFY_TOPIC, TELEGRAM_TOKEN, WEBHOOK_PATH } from "./fake-notify.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const screenshotsDir = process.argv.includes("--screenshots") ? join(root, "docs/usuario/img") : null;
const BASE = "http://127.0.0.1:18080";
const ADMIN = { user: "admin", password: "una-clave-bien-larga" };

const adguard = fakeAdGuard(13000);
const proxmox = fakeProxmox(13001);
const homeAssistant = fakeHomeAssistant(13002);
const opnsense = fakeOPNsense(13003);
const portainer = fakePortainer(13004);
const wgdashboard = fakeWGDashboard(13005);
const qnap = fakeQNAP(13006); // UDP
const nut = fakeNUT(13007); // TCP, protocolo de NUT
const device = fakeAvailability(13008); // HTTP y TCP, sin credenciales
const printer = fakePrinter(13009); // IPP sobre HTTP, sin credenciales
const notifier = fakeNotify(13010); // Telegram, ntfy y webhook
const mqtt = fakeMQTT(13011); // TCP, MQTT 3.1.1
const dataDir = mkdtempSync(join(tmpdir(), "talaia-e2e-"));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForServer(url = BASE) {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${url}/healthz`)).ok) return;
    } catch {
      await sleep(100);
    }
  }
  throw new Error("Talaia no ha arrancado");
}

async function shot(page, name, dir = screenshotsDir) {
  if (!screenshotsDir) return;
  // Deja terminar la animación inicial del haz de luz.
  await sleep(1700);
  await page.screenshot({ path: join(dir, `${name}.png`) });
  if (dir !== screenshotsDir) return;
  // La misma captura para el manual en inglés, sin perder el estado de la página.
  await setLanguage(page, "en");
  await page.screenshot({ path: join(root, "docs/user/img", `${name}.png`) });
  await setLanguage(page, "es");
}

// Cambia el idioma desde otra pestaña del mismo navegador: la página lo recibe
// por el evento storage y cambia sin recargar, con diálogos y formularios abiertos.
const languageHelpers = new WeakMap();
async function setLanguage(target, lang) {
  // Algunas capturas son de un bloque (un Locator), no de la página.
  const page = typeof target.context === "function" ? target : target.page();
  const context = page.context();
  let helper = languageHelpers.get(context);
  if (!helper) {
    helper = await context.newPage();
    await helper.goto(`${BASE}/healthz`);
    languageHelpers.set(context, helper);
  }
  await helper.evaluate((value) => localStorage.setItem("talaia.lang", value), lang);
  await page.waitForFunction((value) => document.documentElement.lang === value, lang);
  await sleep(200);
}

// Portada del README: el panel completo, con un aviso, en inglés y en español.
async function coverShots() {
  if (!screenshotsDir) return;
  const dir = join(root, "docs/img");
  await page.setViewportSize({ width: 2000, height: 1100 });
  wgdashboard.state.stopped = true;
  await page.getByRole("link", { name: "View dashboard" }).click();
  await page.locator(".watch").getByText("Needs attention").waitFor();
  await page.getByText(/Mbit\/s/).first().waitFor();
  await shot(page, "portada-en", dir);
  await page.getByRole("button", { name: "Español" }).click();
  await page.locator(".watch").getByText("Necesita atención").waitFor();
  await shot(page, "portada-es", dir);
  wgdashboard.state.stopped = false;
  await page.getByText(/^Los \d+ servicios están en orden$/).waitFor();
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("link", { name: "Administration" }).click();
  await page.setViewportSize({ width: 1280, height: 800 });
}

const publicDashboard = async () => (await fetch(`${BASE}/api/dashboard`)).text();

// La API de Telegram apunta al receptor simulado.
const talaia = spawn(join(root, "bin/talaia"), ["-listen", "127.0.0.1:18080", "-data", dataDir], {
  stdio: "ignore",
  env: { ...process.env, TALAIA_TELEGRAM_API: notifier.url },
});
const browser = await chromium.launch();
const context = await browser.newContext({ locale: "es-ES", viewport: { width: 1280, height: 800 }, colorScheme: "light" });
const page = await context.newPage();
page.setDefaultTimeout(15000);
const consoleErrors = [];
page.on("pageerror", (error) => consoleErrors.push(error.message));
page.on("console", (message) => {
  // Los rechazos provocados a propósito se registran como recursos con error.
  if (message.type() === "error" && !message.text().includes("Failed to load resource")) consoleErrors.push(message.text());
});

const widget = (name) => page.getByTestId(`widget-${name}`);
const toEditor = async () => {
  await page.getByRole("link", { name: "Panel", exact: true }).click();
  await page.getByRole("heading", { name: "Panel", exact: true }).waitFor();
};
const saveEditor = async () => {
  await page.getByRole("button", { name: "Guardar panel" }).click();
  await page.getByRole("status").getByText("Sin cambios").waitFor();
};
const row = (name) => page.locator(".connections li", { hasText: name });
const openAddAdGuard = async () => {
  await page.getByRole("link", { name: "Añadir conexión" }).click();
  await page.getByRole("button", { name: /AdGuard/ }).click();
};
const fillAdGuard = async (password) => {
  await page.getByLabel("Nombre", { exact: true }).fill("AdGuard principal");
  await page.getByLabel("URL", { exact: true }).fill(adguard.url);
  await page.getByLabel("Usuario de AdGuard", { exact: true }).fill(USER);
  await page.locator("dialog input[type=password]").fill(password);
  await page.locator("dialog input[type=number]").fill("5");
};
const toDashboard = () => page.getByRole("link", { name: "Ver el panel" }).click();
const toAdmin = () => page.getByRole("link", { name: "Administración" }).click();

// Notificaciones
const toSettings = async () => {
  await page.goto(`${BASE}/admin/settings`);
  await page.getByRole("heading", { name: "Notificaciones" }).waitFor();
};
const notifications = page.locator("section.notifications");
const channelDialog = page.getByRole("dialog");
const setNotify = async (field, option) => {
  await notifications.getByLabel(field).selectOption({ label: option });
  await notifications.getByRole("button", { name: "Guardar avisos" }).click();
  await notifications.getByText("Ajustes guardados.").waitFor();
};
const addChannel = async (type, fields) => {
  await notifications.getByRole("button", { name: "Añadir canal" }).click();
  await channelDialog.getByLabel(type, { exact: true }).check();
  // Los campos con ayuda la incluyen en su nombre accesible; «Nombre» aparece en otras ayudas.
  for (const [label, value] of Object.entries(fields)) {
    await channelDialog.getByLabel(label, { exact: label === "Nombre" }).fill(value);
  }
};
const saveChannel = async () => {
  await channelDialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await channelDialog.waitFor({ state: "detached" });
};
// Estado de un servicio según la API pública, para saber que Talaia ya ha visto el cambio.
const publicTone = async (name, tone) => {
  for (let i = 0; i < 100; i++) {
    const body = JSON.parse(await publicDashboard());
    if (body.connections.find((c) => c.name === name)?.state.tone === tone) return;
    await sleep(200);
  }
  throw new Error(`${name} no ha pasado a ${tone}`);
};
const aboutVPN = () => notifier.messages.filter((m) => m.text.includes("VPN"));
const ATTENTION = "🟠 Talaia · Necesita atención\nAdGuard principal: Protección desactivada\nVPN: Túnel parado";

const scenarios = [
  ["E2E-01", "Primer arranque y creación del administrador", async () => {
    await page.goto(BASE);
    await page.getByRole("heading", { name: "Crea el administrador" }).waitFor();
    await shot(page, "01-primer-arranque");
    await page.getByLabel("Usuario").fill(ADMIN.user);
    await page.getByLabel("Contraseña").fill(ADMIN.password);
    await page.getByRole("button", { name: "Crear administrador" }).click();
    await page.getByRole("heading", { name: "Aún no hay servicios" }).waitFor();
    await shot(page, "02-panel-vacio");
    const state = await (await fetch(`${BASE}/api/state`)).json();
    assert.equal(state.setup_required, false);
  }],
  ["E2E-02", "Cierre de sesión y acceso protegido a la administración", async () => {
    await page.getByRole("link", { name: "Ir a la administración" }).click();
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await page.getByRole("heading", { name: "Aún no hay servicios" }).waitFor();
    await page.goto(`${BASE}/admin`);
    await page.getByRole("heading", { name: "Entra en la administración" }).waitFor();
    assert.equal((await fetch(`${BASE}/api/admin/connections`)).status, 401);
  }],
  ["E2E-03", "Inicio de sesión incorrecto y correcto", async () => {
    await page.getByLabel("Usuario").fill(ADMIN.user);
    await page.getByLabel("Contraseña").fill("clave-incorrecta-larga");
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.getByRole("alert").getByText("Usuario o contraseña incorrectos").waitFor();
    await shot(page, "03-inicio-de-sesion");
    await page.getByLabel("Contraseña").fill(ADMIN.password);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.getByRole("heading", { name: "Conexiones", exact: true }).waitFor();
  }],
  ["E2E-04", "Catálogo de servicios: búsqueda y navegación", async () => {
    await page.getByRole("link", { name: "Añadir conexión" }).click();
    await page.getByRole("heading", { name: "Elige un servicio" }).waitFor();
    assert.equal(await page.locator(".catalog button").count(), 12);
    await shot(page, "04-catalogo");
    const search = page.getByLabel("Buscar servicio");
    await search.fill("maquinas");
    assert.deepEqual(await page.locator(".catalog strong").allInnerTexts(), ["Proxmox"]);
    await search.fill("no-existe");
    await page.getByText("Ningún servicio coincide").waitFor();
    await search.fill("");
    await page.getByRole("button", { name: /AdGuard/ }).click();
    await page.getByRole("heading", { name: "Añadir AdGuard" }).waitFor();
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.getByRole("heading", { name: "Elige un servicio" }).waitFor();
    await page.goBack();
    await page.getByRole("heading", { name: "Conexiones", exact: true }).waitFor();
  }],
  ["E2E-61", "Iconos legibles en modo oscuro en el catálogo y el formulario", async () => {
    const dark = await browser.newContext({ locale: "es-ES", colorScheme: "dark", storageState: await context.storageState() });
    const night = await dark.newPage();
    await night.goto(`${BASE}/admin/connections/new`);
    const paint = (icon) => icon.evaluate((el) => [getComputedStyle(el).fill, getComputedStyle(el.parentElement).color]);
    // Azules y granates oscuros: con el color del texto. El amarillo de Zigbee2MQTT se ve bien y no cambia.
    for (const [name, adjusted] of [[/Mosquitto/, true], [/QNAP/, true], [/WGDashboard/, true], [/Zigbee2MQTT/, false], [/Proxmox/, false]]) {
      const [fill, text] = await paint(night.locator(".catalog button", { hasText: name }).first().locator(".integration-icon"));
      assert.equal(fill === text, adjusted, `${name}: ${fill} con el texto ${text}`);
    }
    await night.getByRole("button", { name: /Mosquitto/ }).click();
    const [fill, text] = await paint(night.locator("dialog .integration-icon").first());
    assert.equal(fill, text, "el icono del formulario");
    await dark.close();
  }],
  ["E2E-62", "La contraseña escrita se borra al vaciar el usuario opcional", async () => {
    await page.goto(`${BASE}/admin/connections/new`);
    await page.getByRole("button", { name: /Mosquitto/ }).click();
    const username = page.getByLabel(/^Usuario \(opcional\)/);
    const password = page.locator("dialog input[type=password]");
    await username.fill("lector");
    await password.fill("clave-escrita");
    // Corregir el usuario no la borra.
    await username.fill("lectora");
    assert.equal(await password.inputValue(), "clave-escrita");
    await username.fill("");
    await username.fill("lector");
    assert.equal(await password.inputValue(), "");
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.goto(`${BASE}/admin`);
    await page.getByRole("heading", { name: "Conexiones", exact: true }).waitFor();
  }],
  ["E2E-05", "Probar conexión sin guardar", async () => {
    await openAddAdGuard();
    await fillAdGuard("contrasena-mala");
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog [role=status]").getByText("Credenciales rechazadas").waitFor();
    await page.locator("dialog input[type=password]").fill(PASSWORD);
    await page.locator("dialog [role=status]").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog [role=status]").getByText("Conexión correcta").waitFor();
    await shot(page, "05-formulario-adguard");
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.goBack();
    await page.getByRole("heading", { name: "Conexiones", exact: true }).waitFor();
    await page.getByText("Todavía no hay conexiones").waitFor();
  }],
  ["E2E-06", "Alta de AdGuard y datos en el panel", async () => {
    await openAddAdGuard();
    await fillAdGuard(PASSWORD);
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("AdGuard principal").getByText("Funciona").waitFor();
    await toDashboard();
    await page.getByText("Protección activa").waitFor();
    const figures = await page.locator(".figures").innerText();
    assert.match(figures, /Consultas/);
    assert.match(figures, /16,6 %/);
    await shot(page, "07-panel");
  }],
  ["E2E-07", "Top de dominios opcional y excluido de la API pública", async () => {
    assert.equal(await page.locator(".tops").count(), 0);
    assert.doesNotMatch(await publicDashboard(), /\.example|top_/);
    await toAdmin();
    await row("AdGuard principal").getByRole("button", { name: "Editar" }).click();
    await page.getByLabel(/dominios más consultados/).check();
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.locator("dialog").waitFor({ state: "detached" });
    await toDashboard();
    await page.getByText("anuncios.example").waitFor();
    assert.match(await publicDashboard(), /anuncios\.example/);
    await shot(page, "08-panel-con-dominios");
    await toAdmin();
    await row("AdGuard principal").getByRole("button", { name: "Editar" }).click();
    assert.equal(await page.getByLabel(/dominios más consultados/).isChecked(), true);
    await page.getByLabel(/dominios más consultados/).uncheck();
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.locator("dialog").waitFor({ state: "detached" });
    assert.doesNotMatch(await publicDashboard(), /\.example/);
    await toDashboard();
    await page.getByText("Protección activa").waitFor();
  }],
  ["E2E-08", "Cambio de estado visible en vivo y sin recargar", async () => {
    adguard.state.protection = false;
    await page.getByText("Protección desactivada", { exact: true }).waitFor();
    adguard.state.protection = true;
    await page.getByText("Protección activa").waitFor();
  }],
  ["E2E-63", "Grupos plegables en la columna, recordados en el navegador y con aviso si algo falla dentro", async () => {
    const saveGroups = (groups) =>
      page.evaluate(async (body) => {
        const response = await fetch("/api/admin/links", { method: "PUT", headers: { "Content-Type": "application/json" }, body });
        return response.status;
      }, JSON.stringify({ groups }));
    // Un grupo puede llamarse igual que el apartado de los servicios: se pliegan por separado.
    const link = (name) => ({ id: name.toLowerCase(), name, url: `http://${name.toLowerCase()}.example.com/`, icon: "" });
    assert.equal(await saveGroups([{ id: "g1", name: "Servicios", links: [link("Router")] }, { id: "g2", name: "Externos", links: [link("Wiki"), link("Foro")] }]), 200);
    await page.reload();
    const side = page.locator(".lookout-side");
    const section = (i) => side.locator(".side-section").nth(i);
    const toggle = (i) => section(i).getByRole("button");
    const links = (i) => section(i).getByRole("link");
    const expanded = async () => Promise.all([0, 1, 2].map((i) => toggle(i).getAttribute("aria-expanded")));
    await links(2).first().waitFor();
    // Al principio, todo abierto. Se pliega con el título entero, y cada grupo por separado.
    assert.deepEqual(await expanded(), ["true", "true", "true"]);
    await section(2).getByRole("heading", { name: "Externos" }).click();
    assert.deepEqual(await expanded(), ["true", "true", "false"]);
    assert.equal(await links(2).count(), 0);
    // Con el teclado, y el foco se queda en el título.
    await toggle(0).focus();
    await page.keyboard.press("Enter");
    assert.deepEqual(await expanded(), ["false", "true", "false"]);
    assert.equal(await toggle(0).evaluate((el) => el === document.activeElement), true);
    assert.equal(await links(1).count(), 1);
    // Se recuerda al recargar.
    await page.reload();
    await toggle(2).waitFor();
    assert.deepEqual(await expanded(), ["false", "true", "false"]);
    // Plegado y en orden, sin marca; si un servicio falla, la del peor estado, sin abrirse solo.
    const mark = toggle(0).locator(".access-tone");
    assert.equal(await mark.count(), 0);
    adguard.state.protection = false;
    await toggle(0).locator(".access-tone.warn").waitFor();
    await section(0).getByRole("button", { name: "Servicios Necesita atención" }).waitFor();
    assert.equal(await toggle(0).getAttribute("aria-expanded"), "false");
    // Abierto, la marca está en el servicio y no en el título.
    await toggle(0).click();
    assert.equal(await mark.count(), 0);
    await links(0).locator(".access-tone.warn").waitFor();
    adguard.state.protection = true;
    await links(0).locator(".access-tone.good").waitFor();
    // Una caída se marca en rojo.
    await toggle(0).click();
    await adguard.stop();
    await toggle(0).locator(".access-tone.bad").waitFor();
    await adguard.start();
    await mark.waitFor({ state: "detached" });
    await toggle(0).click();
    // Otra pestaña del mismo navegador sigue el cambio.
    const other = await context.newPage();
    await other.goto(BASE);
    const otherToggle = other.locator(".lookout-side .side-section").nth(2).getByRole("button");
    await otherToggle.waitFor();
    await toggle(2).click();
    await other.waitForFunction(() => document.querySelectorAll(".lookout-side .side-section button")[2]?.getAttribute("aria-expanded") === "true");
    // En la barra del móvil los accesos siguen todos a la vista.
    await toggle(2).click();
    await other.setViewportSize({ width: 375, height: 800 });
    await other.locator(".access-row").getByRole("link", { name: /Wiki/ }).waitFor();
    assert.equal(await other.locator(".access-row button").count(), 0);
    await other.close();
    await toggle(2).click();
    assert.deepEqual(await expanded(), ["true", "true", "true"]);
    assert.equal(await saveGroups([]), 200);
    await page.reload();
    await page.getByText("Protección activa").waitFor();
  }],
  ["E2E-09", "Caída y recuperación del servicio", async () => {
    await adguard.stop();
    await page.getByText("No se puede conectar con el servicio").waitFor();
    await page.getByText("Último dato").waitFor();
    assert.equal(await page.locator(".figures").count(), 1);
    await shot(page, "09-panel-con-fallos");
    await adguard.start();
    await page.getByText("Protección activa").waitFor();
  }],
  ["E2E-37", "La columna resume el peor estado con su motivo, lleva al bloque, da la versión y deja saltar a los servicios", async () => {
    const side = page.getByRole("navigation", { name: "Panel" });
    const watch = side.locator(".watch");
    await watch.getByText("El servicio está en orden").waitFor();
    assert.equal(await side.getAttribute("data-watch"), "good");
    // Con todo en orden, la antigüedad va en la columna y el pie del bloque solo da la versión.
    await watch.getByText(/^Actualizado /).waitFor();
    // En CI el binario se compila sin versión y dice «dev».
    assert.match(await side.locator(".version").innerText(), /^Talaia \S+$/);
    assert.equal(await page.locator(".lookout > footer").count(), 0);
    for (const foot of await page.locator(".service-foot").allInnerTexts()) assert.doesNotMatch(foot, /Actualizado/);
    assert.equal(await page.locator(".service.tone-good").count(), 1);
    // El acceso al servicio está en la columna, con su enlace.
    const access = side.getByRole("link", { name: "Abrir AdGuard principal en una pestaña nueva" });
    assert.equal(await access.getAttribute("target"), "_blank");
    // Un clic normal abre el servicio en otra pestaña (Safari lo descartaba dentro de la columna).
    const href = await access.getAttribute("href");
    const [tab] = await Promise.all([page.waitForEvent("popup"), access.click()]);
    await tab.waitForLoadState("domcontentloaded");
    assert.equal(tab.url(), new URL(href).href);
    await tab.close();
    // Con una sola página no hay lista de páginas.
    assert.equal(await side.locator(".page-tabs").count(), 0);
    adguard.state.protection = false;
    await watch.getByText("Necesita atención").waitFor();
    assert.equal(await side.getAttribute("data-watch"), "warn");
    // El motivo es la misma etiqueta de estado que lleva el bloque.
    const label = await page.locator(".service.tone-warn .service-head .service-state").innerText();
    assert.equal((await watch.locator("li").innerText()).trim(), `AdGuard principal: ${label.trim()}`);
    adguard.state.protection = true;
    await adguard.stop();
    await page.locator('.lookout-side[data-watch="bad"]').waitFor();
    assert.equal(await page.locator(".service.tone-bad").count(), 1);
    await watch.getByRole("link", { name: "AdGuard principal" }).click();
    await page.waitForFunction(() => document.activeElement?.id?.startsWith("servicio-"));
    assert.match(await page.evaluate(() => document.activeElement.innerText), /AdGuard principal/);
    await adguard.start();
    await watch.getByText("El servicio está en orden").waitFor();
    // Lo primero que alcanza el teclado es el salto a los servicios.
    await page.reload();
    await watch.getByText("El servicio está en orden").waitFor();
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "Saltar a los servicios");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement?.id === "servicios");
    // En una ventana estrecha, la columna pasa a ser una barra arriba, y vuelve al ensanchar.
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.locator(".lookout-bar").waitFor();
    assert.equal(await page.getByRole("navigation", { name: "Panel" }).count(), 0);
    await page.setViewportSize({ width: 1280, height: 800 });
    await side.waitFor();
    await page.locator(".panel-grid.measured").waitFor();
  }],
  ["E2E-10", "Conexión guardada con un servicio inaccesible", async () => {
    await toAdmin();
    await page.getByRole("link", { name: "Añadir conexión" }).click();
    await page.getByRole("button", { name: /Home Assistant/ }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("Casa");
    await page.getByLabel("URL", { exact: true }).fill("http://127.0.0.1:9");
    await page.locator("dialog input[type=password]").fill("token-de-larga-duracion");
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("Casa").getByText("No se puede conectar").waitFor();
  }],
  ["E2E-11", "Editar y eliminar conexiones", async () => {
    await row("Casa").getByRole("button", { name: "Editar" }).click();
    const secret = page.locator("dialog input[type=password]");
    assert.equal(await secret.evaluate((input) => input.required), false);
    await page.getByLabel("URL", { exact: true }).fill("http://otro.example:8123");
    assert.equal(await secret.evaluate((input) => input.required), true);
    await page.getByRole("button", { name: "Cancelar" }).click();
    await row("Casa").getByRole("button", { name: "Eliminar" }).click();
    await row("Casa").getByText("¿Eliminar Casa?").waitFor();
    await row("Casa").getByRole("button", { name: "Cancelar" }).click();
    await row("Casa").getByRole("button", { name: "Eliminar" }).click();
    await row("Casa").getByRole("button", { name: "Eliminar" }).click();
    await row("Casa").waitFor({ state: "detached" });
  }],
  ["E2E-16", "Alta de Proxmox con validación del token", async () => {
    await page.getByRole("link", { name: "Añadir conexión" }).click();
    await page.getByRole("button", { name: /Proxmox/ }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("Clúster de casa");
    await page.getByLabel("URL", { exact: true }).fill(proxmox.url);
    await page.locator("dialog input[type=number]").fill("5");
    assert.equal(await page.getByLabel(/detalle de cada VM y LXC/).isChecked(), true);
    const secret = page.locator("dialog input[type=password]");
    await secret.fill("sin-formato");
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.getByRole("alert").getByText("El token debe tener el formato").waitFor();
    await secret.fill("talaia@pve!dashboard=incorrecto");
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog [role=status]").getByText("Credenciales rechazadas").waitFor();
    await secret.fill(TOKEN);
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog [role=status]").getByText("Conexión correcta").waitFor();
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("Clúster de casa").getByText("Funciona").waitFor();
    await shot(page, "06-conexiones");
  }],
  ["E2E-17", "Clúster en el panel: agregados, nodos y detalle", async () => {
    await toDashboard();
    const block = page.locator(".service", { hasText: "Clúster de casa" });
    await block.getByText("Clúster correcto").waitFor();
    const figures = await block.locator(".figures").innerText();
    assert.match(figures, /Nodos\s+3\/3/);
    assert.match(figures, /VM en marcha\s+2\/3/); // Sin contar la plantilla.
    assert.match(figures, /LXC en marcha\s+3\/3/);
    assert.equal(await block.locator(".nodes > li").count(), 3);
    assert.equal(await block.getByText("plantilla").count(), 0);
    await shot(page, "11-panel-proxmox");
    const details = block.locator("details", { hasText: "nodo1" });
    assert.equal(await details.evaluate((el) => el.open), false);
    await details.locator("summary").click();
    await details.getByRole("cell", { name: /domotica/ }).waitFor();
    await details.getByRole("cell", { name: "Parada" }).waitFor();
    await shot(page, "12-proxmox-detalle");
    // El detalle sigue abierto aunque lleguen datos nuevos.
    await sleep(6000);
    assert.equal(await details.evaluate((el) => el.open), true);
  }],
  ["E2E-18", "Nodo caído en el clúster", async () => {
    proxmox.state.nodeDown = true;
    const block = page.locator(".service", { hasText: "Clúster de casa" });
    await block.getByText("2 de 3 nodos en línea").waitFor();
    await block.locator(".nodes li", { hasText: "nodo3" }).getByText("Sin conexión").waitFor();
    proxmox.state.nodeDown = false;
    await block.getByText("Clúster correcto").waitFor();
  }],
  ["E2E-19", "Detalle de VM y LXC opcional y excluido de la API pública", async () => {
    assert.match(await publicDashboard(), /domotica/);
    await toAdmin();
    await row("Clúster de casa").getByRole("button", { name: "Editar" }).click();
    await page.getByLabel(/detalle de cada VM y LXC/).uncheck();
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.locator("dialog").waitFor({ state: "detached" });
    const body = await publicDashboard();
    assert.doesNotMatch(body, /domotica|mensajeria|"guests"/);
    await toDashboard();
    const block = page.locator(".service", { hasText: "Clúster de casa" });
    await block.getByText("Clúster correcto").waitFor();
    assert.equal(await block.locator("details").count(), 0);
    assert.equal(await block.locator(".nodes > li").count(), 3);
    await toAdmin();
  }],
  ["E2E-20", "Alta de Home Assistant con selección de entidades", async () => {
    await page.getByRole("link", { name: "Añadir conexión" }).click();
    await page.getByRole("button", { name: /Home Assistant/ }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("Domótica");
    await page.getByLabel("URL", { exact: true }).fill(homeAssistant.url);
    await page.locator("dialog input[type=number]").fill("5");
    const secret = page.locator("dialog input[type=password]");
    await secret.fill("token-incorrecto");
    await page.getByRole("button", { name: "Cargar entidades" }).click();
    await page.getByRole("alert").getByText("Credenciales rechazadas").waitFor();
    await secret.fill(HA_TOKEN);
    await page.getByRole("button", { name: "Cargar entidades" }).click();
    const list = page.locator(".picker-list");
    await list.getByText("Potencia de casa").waitFor();
    assert.equal(await list.locator("li").count(), 11);
    assert.equal(await page.getByLabel(/resumen de luces/).isChecked(), true);
    await page.getByRole("radio", { name: "Consumos" }).check();
    assert.equal(await list.locator("li").count(), 2);
    await list.getByLabel(/Potencia de casa/).check();
    await list.getByLabel(/Energía de casa/).check();
    await page.getByRole("radio", { name: "Todas" }).check();
    await page.getByLabel("Buscar entidad").fill("salon");
    assert.equal(await list.locator("li").count(), 1);
    await list.getByLabel(/Luz del salón/).check();
    await page.getByLabel("Buscar entidad").fill("");
    await list.getByLabel(/Sensor de puerta/).check();
    await page.getByLabel("Buscar entidad").fill("");
    await page.getByRole("status").getByText("4 seleccionadas").waitFor();
    await list.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(page, "13-selector-entidades");
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Conexión correcta").waitFor();
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("Domótica").getByText("Funciona").waitFor();
  }],
  ["E2E-21", "Home Assistant en el panel: consumos, entidades y cambios en vivo", async () => {
    await toDashboard();
    const block = page.locator(".service", { hasText: "Domótica" });
    const state = block.locator(".service-state");
    await state.getByText("En marcha").waitFor();
    await block.getByText("412,5 W").waitFor();
    await block.getByText(/1\.?204,3 kWh/).waitFor();
    const resources = await block.locator(".ha-section", { hasText: "Recursos" }).innerText();
    assert.match(resources, /CPU\s+12 %/);
    assert.match(resources, /RAM\s+25 %/);
    assert.match(resources, /Disco\s+25 %/);
    assert.match(resources, /Equipo encendido hace 3 días/);
    const summary = await block.locator(".ha-section", { hasText: "Resumen" }).innerText();
    assert.match(summary, /Luces encendidas\s+1\/1/);
    assert.match(summary, /Interruptores activos\s+1\/1/);
    assert.match(summary, /Automatizaciones activas\s+1\/1/);
    assert.match(summary, /Actualizaciones pendientes\s+1/);
    const light = block.locator(".ha-entities li", { hasText: "Luz del salón" });
    await light.getByText("Encendido").waitFor();
    await shot(block, "14-panel-home-assistant");
    homeAssistant.state.light = "off";
    await light.getByText("Apagado").waitFor();
    homeAssistant.state.light = "on";
    homeAssistant.state.door = "unavailable";
    await block.getByText("Entidades sin datos: 1").waitFor();
    await block.locator(".ha-entities li", { hasText: "Sensor de puerta" }).getByText("No disponible").waitFor();
    homeAssistant.state.door = "off";
    await state.getByText("En marcha").waitFor();
    homeAssistant.state.starting = true;
    await state.getByText("Arrancando").waitFor();
    homeAssistant.state.starting = false;
    await state.getByText("En marcha").waitFor();
  }],
  ["E2E-22", "Solo las entidades elegidas salen por la API pública", async () => {
    let body = await publicDashboard();
    assert.match(body, /Potencia de casa/);
    assert.doesNotMatch(body, /Persona privada|person\.|Casa privada|latitude|Cerradura privada|lock\.|nombre-privado/);
    await toAdmin();
    await row("Domótica").getByRole("button", { name: "Editar" }).click();
    await page.getByRole("status").getByText("4 seleccionadas").waitFor();
    await page.getByRole("button", { name: "Cargar entidades" }).click();
    const list = page.locator(".picker-list");
    await page.getByRole("radio", { name: "Seleccionadas" }).check();
    assert.equal(await list.locator("li").count(), 4);
    await list.getByLabel(/Potencia de casa/).click();
    await page.getByRole("status").getByText("3 seleccionadas").waitFor();
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.locator("dialog").waitFor({ state: "detached" });
    body = await publicDashboard();
    assert.doesNotMatch(body, /Potencia de casa/);
  }],
  ["E2E-50", "Icono de cada bloque: el de su tipo, otro elegido, sin icono y restablecido", async () => {
    await toDashboard();
    const block = () => page.locator(".service", { hasText: "AdGuard principal" });
    const iconOf = async () => {
      // El bloque y su icono se pintan a la vez: basta esperar al bloque.
      await block().waitFor();
      const icon = block().locator(".service-head .brand-icon");
      return (await icon.count()) ? icon.getAttribute("data-icon") : null;
    };
    assert.equal(await iconOf(), "adguard");
    const svg = await fetch(`${BASE}/icons/adguard.svg`);
    assert.equal(svg.status, 200);
    assert.match(await svg.text(), /^<svg[^>]*><path d="/);
    // El resumen de la columna no lleva iconos; los accesos, sí.
    assert.equal(await page.locator(".watch .brand-icon").count(), 0);
    assert.equal(await page.locator('.access-list .brand-icon[data-icon="adguard"]').count(), 1);

    const choose = async (pick) => {
      await toAdmin();
      await row("AdGuard principal").getByRole("button", { name: "Editar" }).click();
      await pick(page.locator("dialog"));
      await page.getByRole("button", { name: "Guardar" }).click();
      await page.locator("dialog").waitFor({ state: "detached" });
      await toDashboard();
    };
    await choose(async (dialog) => {
      await dialog.getByRole("button", { name: /^Icono AdGuard/ }).click();
      const search = dialog.getByRole("combobox", { name: "Buscar un icono" });
      // Sin búsqueda: «Sin icono» y, en cuanto llega el índice, primero el icono de su tipo.
      await dialog.getByRole("option", { name: "AdGuard", exact: true }).waitFor();
      assert.deepEqual((await dialog.getByRole("option").allInnerTexts()).slice(0, 2), ["Sin icono", "AdGuard"]);
      await search.fill("PI HOLE");
      await dialog.getByRole("option", { name: "Pi-hole" }).waitFor();
      await search.press("ArrowDown");
      // Esc cierra el buscador y no el diálogo.
      await search.press("Escape");
      assert.equal(await dialog.getByRole("combobox").count(), 0);
      assert.equal(await dialog.isVisible(), true);
      await dialog.getByRole("button", { name: /^Icono AdGuard/ }).click();
      await dialog.getByRole("combobox").fill("pi");
      await dialog.getByRole("option", { name: "Pi-hole" }).waitFor();
      await dialog.locator(".icon-field").evaluate((el) => el.scrollIntoView({ block: "start" }));
      await page.mouse.move(0, 0);
      await shot(page, "28-icono-de-la-conexion");
      await dialog.getByRole("combobox").fill("pihole");
      await dialog.getByRole("combobox").press("ArrowDown");
      await dialog.getByRole("combobox").press("Enter");
      await dialog.getByRole("button", { name: /^Icono Pi-hole/ }).waitFor();
    });
    assert.equal(await iconOf(), "pihole");
    const publicBody = JSON.parse(await publicDashboard());
    assert.deepEqual(publicBody.connections.find((c) => c.name === "AdGuard principal").icon, { slug: "pihole", title: "Pi-hole", hex: "96060C" });

    await choose(async (dialog) => {
      await dialog.getByRole("button", { name: /^Icono Pi-hole/ }).click();
      await dialog.getByRole("option", { name: "Sin icono" }).click();
      await dialog.getByRole("button", { name: /^Icono Sin icono/ }).waitFor();
    });
    assert.equal(await iconOf(), null);

    await choose(async (dialog) => {
      await dialog.getByRole("button", { name: "Restablecer" }).click();
      await dialog.getByRole("button", { name: /^Icono AdGuard/ }).waitFor();
      assert.equal(await dialog.getByRole("button", { name: "Restablecer" }).count(), 0);
    });
    assert.equal(await iconOf(), "adguard");
    await toAdmin();
  }],
  ["E2E-51", "Icono legible en modo oscuro y sin desbordar en el móvil", async () => {
    // E2E-50 termina en la administración.
    await row("AdGuard principal").getByRole("button", { name: "Editar" }).click();
    const dialog = page.locator("dialog");
    const name = dialog.getByLabel("Nombre");
    const original = await name.inputValue();
    const long = "AdGuard principal de la casa con un nombre larguísimo que ocupa dos líneas";
    await name.fill(long);
    await dialog.getByRole("button", { name: /^Icono AdGuard/ }).click();
    await dialog.getByRole("combobox").fill("github");
    await dialog.getByRole("option", { name: "GitHub", exact: true }).click();
    await page.getByRole("button", { name: "Guardar" }).click();
    await dialog.waitFor({ state: "detached" });

    const mobile = await browser.newContext({
      locale: "es-ES",
      viewport: { width: 375, height: 800 },
      colorScheme: "dark",
      storageState: await context.storageState(),
    });
    const phone = await mobile.newPage();
    await phone.goto(BASE);
    const icon = phone.locator(".service", { hasText: long }).locator(".service-head .brand-icon");
    await icon.waitFor();
    // GitHub es negro: sobre el fondo oscuro se pinta con el color del texto.
    assert.match((await icon.getAttribute("class")) ?? "", /low-on-dark/);
    const colors = await icon.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el.closest("h2")).color]);
    assert.equal(colors[0], colors[1]);
    const box = await icon.boundingBox();
    assert.ok(box.width >= 16 && box.height >= 16, `el icono mide ${box.width}×${box.height}`);
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await shot(phone, "29-icono-movil-oscuro");
    await mobile.close();

    await row(long).getByRole("button", { name: "Editar" }).click();
    await dialog.getByLabel("Nombre").fill(original);
    await dialog.getByRole("button", { name: "Restablecer" }).click();
    await page.getByRole("button", { name: "Guardar" }).click();
    await dialog.waitFor({ state: "detached" });
  }],
  ["E2E-23", "Enlace a cada servicio desde su bloque", async () => {
    await toDashboard();
    const adguardLink = page.locator(".service", { hasText: "AdGuard principal" }).locator(".service-link");
    assert.equal(await adguardLink.getAttribute("href"), adguard.url);
    assert.equal(await adguardLink.getAttribute("target"), "_blank");
    assert.match(await adguardLink.getAttribute("rel"), /noopener/);
    await toAdmin();
    await row("Domótica").getByRole("button", { name: "Editar" }).click();
    const link = page.getByLabel(/Enlace para abrir/);
    await link.fill("javascript:alert(1)");
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.getByRole("alert").getByText("El enlace debe empezar").waitFor();
    await link.fill("https://domotica.example/inicio");
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.locator("dialog").waitFor({ state: "detached" });
    await toDashboard();
    await page
      .locator(".service", { hasText: "Domótica" })
      .locator('.service-link[href="https://domotica.example/inicio"]')
      .waitFor();
    assert.doesNotMatch(await publicDashboard(), /localhost:13002/);
    await toAdmin();
  }],
  ["E2E-24", "Editor: arrastrar, controles de teclado, alturas automáticas, descartar y guardar", async () => {
    await toEditor();
    await page.getByRole("status").getByText("Sin cambios").waitFor();
    assert.equal(await page.locator(".editor-widget").count(), 3);
    // Medir las alturas reales y recibir datos nuevos no son cambios del usuario.
    await sleep(6000);
    await page.getByRole("status").getByText("Sin cambios").waitFor({ timeout: 1000 });
    // La esquina solo cambia el ancho, no la altura.
    await widget("AdGuard principal").locator(".react-resizable-handle").scrollIntoViewIfNeeded();
    const tall = await widget("AdGuard principal").boundingBox();
    const corner = await widget("AdGuard principal").locator(".react-resizable-handle").boundingBox();
    await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
    await page.mouse.down();
    await page.mouse.move(corner.x + corner.width / 2, corner.y + 120, { steps: 8 });
    await page.mouse.up();
    await sleep(400);
    assert.ok(Math.abs((await widget("AdGuard principal").boundingBox()).height - tall.height) <= 4, "la altura no debe cambiar");
    // «Más estrecho» desde un tercio lleva a un cuarto (3 columnas), no a 2.
    await widget("AdGuard principal").getByRole("button", { name: "Más estrecho" }).click();
    await page.waitForFunction(
      (width) => document.querySelector('[data-testid="widget-AdGuard principal"]').getBoundingClientRect().width < width - 40,
      tall.width,
    );
    await sleep(400); // la rejilla anima el cambio de tamaño
    const quarter = (await widget("AdGuard principal").boundingBox()).width;
    assert.ok(quarter > tall.width * 0.6, `un cuarto mide ${quarter}, un tercio ${tall.width}`);
    await page.getByRole("button", { name: "Descartar" }).click();
    await page.getByRole("status").getByText("Sin cambios").waitFor();
    await shot(page, "15-editor-panel");
    await widget("Domótica").locator(".widget-handle").scrollIntoViewIfNeeded();
    const before = await widget("Domótica").boundingBox();
    const handle = await widget("Domótica").locator(".widget-handle").boundingBox();
    await page.mouse.move(handle.x + 20, handle.y + 10);
    await page.mouse.down();
    // Con tres bloques de un tercio, Domótica está a la derecha: se arrastra a la izquierda.
    await page.mouse.move(handle.x - 200, handle.y + 12, { steps: 8 });
    await page.mouse.move(handle.x - 620, handle.y + 12, { steps: 12 });
    await page.mouse.up();
    await page.getByRole("status").getByText("Cambios sin guardar").waitFor();
    await page.waitForFunction(() => document.querySelector(".editor-widget.react-draggable-dragging") === null);
    const after = await widget("Domótica").boundingBox();
    assert.notEqual(Math.round(after.x), Math.round(before.x));
    await page.getByRole("button", { name: "Descartar" }).click();
    await page.getByRole("status").getByText("Sin cambios").waitFor();

    const adguardBox = await widget("AdGuard principal").boundingBox();
    await widget("AdGuard principal").getByRole("button", { name: "Más ancho" }).click();
    await page.getByRole("status").getByText("Cambios sin guardar").waitFor();
    // La rejilla anima el cambio de tamaño.
    await page.waitForFunction(
      (width) => document.querySelector('[data-testid="widget-AdGuard principal"]').getBoundingClientRect().width > width + 50,
      adguardBox.width,
    );
    await widget("AdGuard principal").getByRole("button", { name: "Después" }).click();
    await saveEditor();
    await toDashboard();
    await page.locator(".panel-grid .service", { hasText: "AdGuard principal" }).waitFor();
    // «Más ancho» lleva a AdGuard de un tercio (4 columnas) a media fila (6).
    assert.equal(await page.locator(".panel-cell", { hasText: "AdGuard principal" }).getAttribute("data-w"), "6");
    await page.getByRole("link", { name: "Administración" }).click();
  }],
  ["E2E-25", "Varias páginas, servicios fuera del panel y aviso desde otra página", async () => {
    await toEditor();
    await page.getByRole("button", { name: "Añadir página" }).click();
    await page.getByLabel("Nombre de la página").fill("Red");
    await page.getByRole("button", { name: "AdGuard principal" }).click();
    assert.equal(await page.locator(".editor-widget").count(), 1);
    await page.getByRole("button", { name: "Inicio", exact: true }).click();
    await widget("Domótica").getByRole("button", { name: "Quitar" }).click();
    await widget("AdGuard principal").getByRole("button", { name: "Quitar" }).click();
    await shot(page, "16-editor-paginas");
    await saveEditor();
    let body = JSON.parse(await publicDashboard());
    assert.equal(body.pages.length, 2);
    assert.ok(!body.connections.some((c) => c.name === "Domótica"), "una conexión fuera del panel no debe publicarse");
    await toDashboard();
    const tabs = page.locator(".page-tabs");
    await tabs.getByRole("link", { name: "Inicio" }).waitFor();
    assert.equal(await page.locator(".panel-grid .service").count(), 1);
    await tabs.getByRole("link", { name: "Red" }).click();
    await page.locator(".panel-grid .service", { hasText: "AdGuard principal" }).waitFor();
    assert.match(page.url(), /\/p\//);
    await page.reload();
    await page.locator(".panel-grid .service", { hasText: "AdGuard principal" }).waitFor();
    assert.equal(await page.locator(".panel-grid .service", { hasText: "Clúster de casa" }).count(), 0);
    // Un servicio de otra página que falla se ve en la columna y su enlace lleva a esa página.
    await tabs.getByRole("link", { name: "Inicio" }).click();
    await adguard.stop();
    await page.locator(".watch").getByRole("link", { name: "AdGuard principal" }).click();
    await page.locator(".panel-grid .service.tone-bad", { hasText: "AdGuard principal" }).waitFor();
    assert.match(page.url(), /\/p\//);
    await page.waitForFunction(() => document.activeElement?.id?.startsWith("servicio-"));
    await adguard.start();
    await page.locator('.lookout-side[data-watch="good"]').waitFor();

    // Deja una única página con todo, para los escenarios siguientes.
    await page.getByRole("link", { name: "Administración" }).click();
    await row("Domótica").getByText("Funciona").waitFor();
    await toEditor();
    await page.getByRole("button", { name: "Red", exact: true }).click();
    await page.getByRole("button", { name: "Eliminar página" }).click();
    await page.getByRole("button", { name: "Eliminar página" }).click();
    await page.getByRole("button", { name: "AdGuard principal" }).click();
    await page.getByRole("button", { name: "Domótica" }).click();
    await saveEditor();
    body = JSON.parse(await publicDashboard());
    assert.equal(body.pages.length, 1);
    assert.equal(body.connections.length, 3);
  }],
  ["E2E-26", "Tema y color de acento", async () => {
    await page.getByRole("link", { name: "Ajustes" }).click();
    await page.getByRole("heading", { name: "Ajustes" }).waitFor();
    await page.getByRole("radio", { name: "Oscuro" }).check();
    await page.getByRole("radio", { name: "Turquesa" }).check();
    await page.getByRole("button", { name: "Guardar ajustes" }).click();
    await page.getByRole("status").getByText("Ajustes guardados").waitFor();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    const colors = await page.evaluate(() => ({
      accent: getComputedStyle(document.documentElement).getPropertyValue("--beacon").trim(),
      page: getComputedStyle(document.body).backgroundColor,
    }));
    assert.equal(colors.accent, "#2dd4bf");
    assert.equal(colors.page, "rgb(7, 43, 53)");
    await shot(page, "17-ajustes");
    await toDashboard();
    await page.getByText("Protección activa").waitFor();
    await shot(page, "18-tema-oscuro");
    await toAdmin();
    await page.getByRole("link", { name: "Ajustes" }).click();
    await page.getByRole("radio", { name: "Según el sistema" }).check();
    await page.getByRole("radio", { name: "Ámbar" }).check();
    await page.getByRole("button", { name: "Guardar ajustes" }).click();
    await page.getByRole("status").getByText("Ajustes guardados").waitFor();
  }],
  ["E2E-27", "Inicio de sesión opcional para ver el panel", async () => {
    const visitorContext = await browser.newContext({ locale: "es-ES" });
    const visitor = await visitorContext.newPage();
    await visitor.goto(BASE);
    await visitor.getByText("Protección activa").waitFor();

    await page.getByLabel(/Exigir inicio de sesión/).check();
    await page.getByRole("button", { name: "Guardar ajustes" }).click();
    await page.getByRole("status").getByText("Ajustes guardados").waitFor();

    // Quien ya tenía el panel abierto deja de verlo sin recargar.
    await visitor.getByRole("heading", { name: "Entra para ver el panel" }).waitFor();
    assert.equal((await fetch(`${BASE}/api/dashboard`)).status, 401);
    assert.equal((await fetch(`${BASE}/api/dashboard/events`)).status, 401);
    await visitor.getByLabel("Usuario").fill(ADMIN.user);
    await visitor.getByLabel("Contraseña").fill(ADMIN.password);
    await visitor.getByRole("button", { name: "Entrar" }).click();
    await visitor.getByText("Protección activa").waitFor();
    await visitorContext.close();

    await page.getByLabel(/Exigir inicio de sesión/).uncheck();
    await page.getByRole("button", { name: "Guardar ajustes" }).click();
    await page.getByRole("status").getByText("Ajustes guardados").waitFor();
    assert.equal((await fetch(`${BASE}/api/dashboard`)).status, 200);
  }],
  ["E2E-28", "Cambio y recuperación de contraseña", async () => {
    const form = page.locator("form", { hasText: "Contraseña actual" });
    const changed = "contrasena-cambiada-larga";
    await form.getByLabel("Contraseña actual").fill("no-es-la-actual-larga");
    await form.getByLabel(/^Contraseña nueva/).fill(changed);
    await form.getByLabel("Repite la contraseña nueva").fill("otra-distinta-larga");
    await form.getByRole("alert").getByText("no coinciden").waitFor();
    await form.getByLabel("Repite la contraseña nueva").fill(changed);
    await form.getByRole("button", { name: "Cambiar contraseña" }).click();
    await form.getByRole("alert").getByText("no es correcta").waitFor();
    await form.getByLabel("Contraseña actual").fill(ADMIN.password);
    await form.getByRole("button", { name: "Cambiar contraseña" }).click();
    await form.getByRole("status").getByText("Contraseña cambiada").waitFor();

    const { stdout } = await promisify(execFile)(join(root, "bin/talaia"), ["reset-password", "-data", dataDir]);
    const recovered = stdout.match(/Contraseña nueva: (\S+)/)[1];
    assert.match(stdout, /Usuario: admin/);

    // La recuperación revoca las sesiones abiertas.
    await page.goto(`${BASE}/admin`);
    await page.getByRole("heading", { name: "Entra en la administración" }).waitFor();
    await page.getByLabel("Usuario").fill(ADMIN.user);
    await page.getByLabel("Contraseña").fill(changed);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.getByRole("alert").getByText("Usuario o contraseña incorrectos").waitFor();
    await page.getByLabel("Contraseña").fill(recovered);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.getByRole("heading", { name: "Conexiones", exact: true }).waitFor();
    ADMIN.password = recovered;
  }],
  ["E2E-29", "Primer arranque protegido con un código de instalación", async () => {
    const dir = mkdtempSync(join(tmpdir(), "talaia-e2e-token-"));
    const tokenFile = join(dir, "setup.token");
    writeFileSync(tokenFile, "codigo-de-prueba\n", { mode: 0o600 });
    const url = "http://127.0.0.1:18081";
    const server = spawn(join(root, "bin/talaia"), ["-listen", "127.0.0.1:18081", "-data", join(dir, "data"), "-setup-token-file", tokenFile], { stdio: "ignore" });
    const installContext = await browser.newContext({ locale: "es-ES" });
    try {
      await waitForServer(url);
      const installer = await installContext.newPage();
      await installer.goto(url);
      await installer.getByLabel("Usuario").fill(ADMIN.user);
      await installer.getByLabel("Contraseña").fill("una-clave-bien-larga");
      await installer.getByLabel(/Código de instalación/).fill("incorrecto");
      await installer.getByRole("button", { name: "Crear administrador" }).click();
      await installer.getByRole("alert").getByText("no es correcto").waitFor();

      await installer.goto(`${url}/?setup=codigo-de-prueba`);
      assert.equal(await installer.getByLabel(/Código de instalación/).inputValue(), "codigo-de-prueba");
      assert.doesNotMatch(installer.url(), /setup=/);
      await installer.getByLabel("Usuario").fill(ADMIN.user);
      await installer.getByLabel("Contraseña").fill("una-clave-bien-larga");
      await installer.getByRole("button", { name: "Crear administrador" }).click();
      await installer.getByRole("heading", { name: "Aún no hay servicios" }).waitFor();
      assert.equal(existsSync(tokenFile), false);
    } finally {
      await installContext.close();
      server.kill("SIGTERM");
      rmSync(dir, { recursive: true, force: true });
    }
  }],
  ["E2E-30", "Alta de OPNsense y privilegios limitados", async () => {
    await page.goto(`${BASE}/admin/connections/new`);
    await page.getByRole("button", { name: /OPNsense/ }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("Cortafuegos");
    await page.getByLabel("URL", { exact: true }).fill(opnsense.url);
    await page.getByLabel(/^Clave de API/).fill(`key=${OPN_KEY}`);
    await page.locator("dialog input[type=number]").fill("5");
    const secret = page.locator("dialog input[type=password]");
    await secret.fill("secreto-incorrecto");
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Credenciales rechazadas").waitFor();
    await secret.fill(`secret=${OPN_SECRET}`);
    opnsense.state.limited = true;
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Conexión correcta").waitFor();
    await page.getByText("Faltan algunos datos").waitFor();
    opnsense.state.limited = false;
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("Cortafuegos").getByText("Funciona").waitFor();
  }],
  ["E2E-31", "OPNsense en el panel: recursos, gateways y tráfico WAN", async () => {
    await toDashboard();
    const block = page.locator(".service", { hasText: "Cortafuegos" });
    const state = block.locator(".service-state");
    await state.getByText("Gateways en línea").waitFor();
    const body = await block.innerText();
    assert.match(body, /CPU\s+10 %/);
    assert.match(body, /RAM\s+25 %/);
    assert.match(body, /Disco\s+25 %/);
    assert.match(body, /OPNsense 26\.7-simulado/);
    await block.locator(".ha-entities li", { hasText: "WAN_V4" }).getByText("En línea, 4,2 ms").waitFor();
    await block.locator(".ha-entities li", { hasText: "WAN_V6" }).getByText("Sin monitorizar").waitFor();
    await block.getByText(/Mbit\/s/).first().waitFor({ timeout: 20000 });
    await shot(block, "19-panel-opnsense");
    opnsense.state.gateway = "loss";
    await state.getByText("Gateway degradado").waitFor();
    opnsense.state.gateway = "down";
    await state.getByText("Gateway caído").waitFor();
    opnsense.state.gateway = "none";
    opnsense.state.monitored = false;
    await state.getByText("Gateways sin monitorizar").waitFor();
    opnsense.state.monitored = true;
    await state.getByText("Gateways en línea").waitFor();
    await toAdmin();
  }],
  ["E2E-32", "Alta de Portainer", async () => {
    await page.goto(`${BASE}/admin/connections/new`);
    await page.getByRole("button", { name: /Portainer/ }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("Contenedores");
    await page.getByLabel("URL", { exact: true }).fill(portainer.url);
    await page.locator("dialog input[type=number]").fill("5");
    const secret = page.locator("dialog input[type=password]");
    await secret.fill("token-incorrecto");
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Credenciales rechazadas").waitFor();
    await secret.fill(PORTAINER_TOKEN);
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Conexión correcta").waitFor();
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("Contenedores").getByText("Funciona").waitFor();
  }],
  ["E2E-33", "Portainer en el panel: entornos, contenedores y estados", async () => {
    await toDashboard();
    const block = page.locator(".service", { hasText: "Contenedores" });
    const state = block.locator(".service-state");
    await state.getByText("Entornos en línea").waitFor();
    const body = await block.innerText();
    assert.match(body, /Entornos\s+2\/2/);
    assert.match(body, /Contenedores en marcha\s+11\/12/);
    assert.match(body, /Stacks\s+7/);
    assert.match(body, /Portainer 2\.39-simulado/);
    await block.locator(".ha-entities li", { hasText: "local" }).getByText("En línea, 7/8 en marcha").waitFor();
    await block.getByText(/Recuento de Portainer hace 2 minutos/).waitFor();
    await shot(block, "20-panel-portainer");
    portainer.state.unhealthy = 2;
    await state.getByText("Contenedores con problemas").waitFor();
    await block.locator(".ha-entities li", { hasText: "local" }).getByText("2 con problemas", { exact: false }).waitFor();
    portainer.state.unhealthy = 0;
    portainer.state.edgeDown = true;
    await state.getByText("Entorno caído").waitFor();
    await block.locator(".ha-entities li", { hasText: "raspberry" }).getByText("Caído", { exact: true }).waitFor();
    portainer.state.edgeDown = false;
    portainer.state.empty = true;
    await state.getByText("Sin entornos Docker").waitFor();
    portainer.state.empty = false;
    await state.getByText("Entornos en línea").waitFor();
    await toAdmin();
  }],
  ["E2E-34", "Alta de WGDashboard", async () => {
    await page.goto(`${BASE}/admin/connections/new`);
    await page.getByRole("button", { name: /WGDashboard/ }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("VPN");
    await page.getByLabel("URL", { exact: true }).fill(wgdashboard.url);
    await page.locator("dialog input[type=number]").fill("5");
    const secret = page.locator("dialog input[type=password]");
    await secret.fill("clave-incorrecta");
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Credenciales rechazadas").waitFor();
    await secret.fill(WGDASHBOARD_KEY);
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Conexión correcta").waitFor();
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("VPN").getByText("Funciona").waitFor();
  }],
  ["E2E-35", "WGDashboard en el panel: túneles, peers y estados", async () => {
    await toDashboard();
    const block = page.locator(".service", { hasText: "VPN" });
    const state = block.locator(".service-state");
    await state.getByText("Túneles activos").waitFor();
    const body = await block.innerText();
    assert.match(body, /Túneles\s+2\/2/);
    assert.match(body, /Peers conectados\s+3\/4/);
    assert.match(body, /Tráfico\s+2,5 GiB/);
    assert.match(body, /Tráfico acumulado: 768 MiB recibidos y 1,8 GiB enviados/);
    assert.match(body, /WGDashboard v4\.3-simulado/);
    await block.locator(".ha-entities li", { hasText: "wg0" }).getByText("Activo, 2/3 peers conectados").waitFor();
    await shot(block, "21-panel-wgdashboard");
    wgdashboard.state.stopped = true;
    await state.getByText("Túnel parado").waitFor();
    await block.locator(".ha-entities li", { hasText: "wg1" }).getByText("Parado", { exact: true }).waitFor();
    assert.match(await block.innerText(), /Túneles\s+1\/2/);
    wgdashboard.state.stopped = false;
    wgdashboard.state.empty = true;
    await state.getByText("Sin túneles").waitFor();
    wgdashboard.state.empty = false;
    await state.getByText("Túneles activos").waitFor();
    await toAdmin();
  }],
  ["E2E-36", "WireGuard en el bloque de OPNsense, opcional y sin nombres de peers", async () => {
    assert.doesNotMatch(await publicDashboard(), /"wireguard":/);
    await row("Cortafuegos").getByRole("button", { name: "Editar" }).click();
    await page.getByLabel(/estado de WireGuard/).check();
    opnsense.state.wireguard = false;
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Conexión correcta").waitFor();
    await page.getByText("Faltan algunos datos").waitFor();
    opnsense.state.wireguard = true;
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.locator("dialog").waitFor({ state: "detached" });
    await toDashboard();
    const block = page.locator(".service", { hasText: "Cortafuegos" });
    const state = block.locator(".service-state");
    await block.locator(".ha-entities li", { hasText: "Acceso remoto" }).getByText("Activa, 1/2 peers conectados").waitFor();
    await block.getByText("Tráfico de WireGuard: 512 MiB recibidos y 1,5 GiB enviados").waitFor();
    await state.getByText("Gateways en línea").waitFor();
    await block.getByText(/Mbit\/s/).first().waitFor({ timeout: 20000 });
    await shot(block, "22-panel-opnsense-wireguard");
    const body = await publicDashboard();
    for (const leak of ["peer-simulado", "clave-publica", "198.51.100", "10.77.0", "51777"]) {
      assert.equal(body.includes(leak), false, leak);
    }
    opnsense.state.tunnelDown = true;
    await state.getByText("Túnel WireGuard caído").waitFor();
    await block.locator(".ha-entities li", { hasText: "Acceso remoto" }).getByText("Caída", { exact: true }).waitFor();
    opnsense.state.gateway = "down";
    await state.getByText("Gateway caído").waitFor();
    opnsense.state.gateway = "none";
    opnsense.state.tunnelDown = false;
    await state.getByText("Gateways en línea").waitFor();
    // Un nombre largo y sin espacios no se parte a mitad de palabra: se reparte el estado.
    opnsense.state.tunnelName = "Acceso_remoto_principal";
    await page.setViewportSize({ width: 375, height: 800 });
    const tunnel = block.locator(".ha-entities li", { hasText: "Acceso_remoto_principal" });
    await tunnel.waitFor();
    // Se cuentan las líneas del texto, no la altura: el nombre se estira hasta la del estado.
    const lines = await tunnel.evaluate((li) => [...li.querySelectorAll("span")].map((span) => {
      const range = document.createRange();
      range.selectNodeContents(span);
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
    }));
    assert.equal(lines[0], 1, `nombre en ${lines[0]} líneas`);
    assert.ok(lines[1] > 1, "el estado se reparte en varias líneas");
    opnsense.state.tunnelName = "Acceso remoto";
    await page.setViewportSize({ width: 1280, height: 800 });
    await toAdmin();
  }],
  ["E2E-56", "OpenVPN en el bloque de OPNsense, opcional, junto a WireGuard y sin nombres de clientes", async () => {
    assert.doesNotMatch(await publicDashboard(), /"openvpn":/);
    await row("Cortafuegos").getByRole("button", { name: "Editar" }).click();
    // WireGuard sigue marcado (E2E-36): se pueden ver las dos VPN a la vez.
    assert.equal(await page.getByLabel(/estado de WireGuard/).isChecked(), true);
    await page.getByLabel(/estado de OpenVPN/).check();
    opnsense.state.openvpn = false;
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Conexión correcta").waitFor();
    await page.getByText("Faltan algunos datos").waitFor();
    opnsense.state.openvpn = true;
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.locator("dialog").waitFor({ state: "detached" });
    await toDashboard();
    const block = page.locator(".service", { hasText: "Cortafuegos" });
    const state = block.locator(".service-state");
    await block.locator(".ha-entities li", { hasText: "Acceso móvil" }).getByText("Servidor, Activo, 2 clientes conectados").waitFor();
    await block.locator(".ha-entities li", { hasText: "Sede" }).getByText("Cliente, Conectado").waitFor();
    await block.getByText("Tráfico de OpenVPN: 612 MiB recibidos y 1 GiB enviados").waitFor();
    await block.locator(".ha-entities li", { hasText: "Acceso remoto" }).getByText("Activa, 1/2 peers conectados").waitFor();
    await state.getByText("Gateways en línea").waitFor();
    await block.getByText(/Mbit\/s/).first().waitFor({ timeout: 20000 });
    await shot(block, "33-panel-opnsense-openvpn");
    const body = await publicDashboard();
    for (const leak of ["cliente-ovpn-simulado", "198.51.100.2", "203.0.113", "10.88.0", "10.89.0", "50721", "aaaa1111", ".sock", "AES-256"]) {
      assert.equal(body.includes(leak), false, leak);
    }
    opnsense.state.openvpnDown = true;
    await state.getByText("Instancia OpenVPN caída").waitFor();
    await block.locator(".ha-entities li", { hasText: "Acceso móvil" }).getByText("Servidor, Caído").waitFor();
    opnsense.state.gateway = "down";
    await state.getByText("Gateway caído").waitFor();
    opnsense.state.gateway = "none";
    opnsense.state.openvpnDown = false;
    await state.getByText("Gateways en línea").waitFor();
    // Sin la casilla, desaparece la sección y no se consulta.
    await toAdmin();
    await row("Cortafuegos").getByRole("button", { name: "Editar" }).click();
    await page.getByLabel(/estado de OpenVPN/).uncheck();
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.locator("dialog").waitFor({ state: "detached" });
    let withoutOpenVPN = false;
    for (let i = 0; i < 40 && !withoutOpenVPN; i++) {
      withoutOpenVPN = !/"openvpn":/.test(await publicDashboard());
      if (!withoutOpenVPN) await page.waitForTimeout(250);
    }
    assert.ok(withoutOpenVPN, "sin la casilla, el panel no incluye OpenVPN");
  }],
  ["E2E-39", "Alta de QNAP por SNMPv3", async () => {
    await page.goto(`${BASE}/admin/connections/new`);
    await page.getByRole("button", { name: /QNAP/ }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("NAS");
    await page.getByLabel(/^Dirección SNMP/).fill(qnap.url.replace("snmp://", "http://"));
    await page.getByLabel(/^Usuario SNMPv3/).fill("usuario-desconocido");
    await page.getByLabel(/^Clave de autenticación/).fill(QNAP_AUTH);
    await page.getByLabel(/^Clave de cifrado/).fill(QNAP_PRIV);
    await page.getByLabel(/^Protocolo de cifrado/).selectOption("aes");
    await page.locator("dialog input[type=number]").fill("5");
    // SNMP no usa TLS: la casilla del certificado no aparece.
    assert.equal(await page.getByText("No verificar el certificado TLS").count(), 0);
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.getByRole("alert").getByText("snmp://host").waitFor();
    await page.getByLabel(/^Dirección SNMP/).fill(qnap.url);
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Credenciales rechazadas").waitFor();
    await page.getByLabel(/^Usuario SNMPv3/).fill(QNAP_USER);
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Conexión correcta").waitFor();
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("NAS").getByText("Funciona").waitFor();
  }],
  ["E2E-40", "QNAP en el panel: discos, volúmenes y estados", async () => {
    await toDashboard();
    const block = page.locator(".service", { hasText: "QNAP 5.2" });
    const state = block.locator(".service-state");
    await state.getByText("Discos en buen estado").waitFor();
    // Sin enlace propio, el nombre no enlaza a la dirección snmp://.
    assert.equal(await block.locator(".service-link").count(), 0);
    const body = await block.innerText();
    assert.match(body, /CPU\s+7 %/);
    assert.match(body, /RAM\s+44 %/);
    assert.match(body, /Almacenamiento\s+50 %/);
    assert.match(body, /Disco 3\s+Correcto · 31 °C/);
    assert.match(body, /USB 1\s+Sin datos SMART/);
    assert.match(body, /Volumen 1\s+Listo · 60 % de 10 TiB/);
    assert.match(body, /CPU 52 °C · Sistema 33 °C/);
    assert.match(body, /QNAP 5\.2\.9\.9999/);
    await shot(block, "23-panel-qnap");
    const leaks = await publicDashboard();
    for (const leak of [QNAP_USER, QNAP_AUTH, QNAP_PRIV, "127.0.0.1:13006", "snmp://", "nas-simulado", "Q000SIMULADO", "MODELO-SIMULADO", "Volumen-privado", "Copias-privadas"]) {
      assert.equal(leaks.includes(leak), false, leak);
    }
    qnap.state.smartWarning = true;
    await state.getByText("Aviso SMART").waitFor();
    await block.locator(".ha-entities li.no-data", { hasText: "Disco 4" }).getByText("Aviso SMART · 32 °C").waitFor();
    qnap.state.smartWarning = false;
    qnap.state.full = true;
    await state.getByText("Volumen casi lleno").waitFor();
    qnap.state.full = false;
    qnap.state.degraded = true;
    await state.getByText("Almacenamiento degradado").waitFor();
    assert.ok(await block.evaluate((el) => el.classList.contains("tone-bad")));
    qnap.state.degraded = false;
    await state.getByText("Discos en buen estado").waitFor();
    await qnap.stop();
    // Con el puerto cerrado, el sistema rechaza el datagrama o no llega respuesta.
    await block.getByText(/No se puede conectar con el servicio|El servicio no ha respondido a tiempo/).waitFor({ timeout: 30000 });
    await qnap.start();
    await state.getByText("Discos en buen estado").waitFor({ timeout: 30000 });
    await toAdmin();
  }],
  ["E2E-41", "Alta de un SAI por NUT, sin credenciales", async () => {
    await page.goto(`${BASE}/admin/connections/new`);
    await page.getByRole("button", { name: /SAI \(NUT\)/ }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("SAI");
    const address = page.getByLabel(/^Dirección del servidor NUT/);
    await address.fill(nut.url.replace("nut://", "http://"));
    await page.locator("dialog input[type=number]").fill("5");
    // NUT no pide clave ni usa TLS.
    await page.getByText("NUT no pide usuario ni contraseña").waitFor();
    assert.equal(await page.locator("dialog input[type=password]").count(), 0);
    assert.equal(await page.getByText("No verificar el certificado TLS").count(), 0);
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.getByRole("alert").getByText("nut://host").waitFor();
    // Con varios SAI en el servidor, hay que indicar cuál.
    nut.state.several = true;
    await address.fill(nut.url);
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("No se encuentra el SAI").waitFor();
    await address.fill(`${nut.url}/${NUT_UPS}`);
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Conexión correcta").waitFor();
    nut.state.several = false;
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("SAI").getByText("Funciona").waitFor();
  }],
  ["E2E-42", "SAI en el panel: batería, autonomía y estados", async () => {
    await toDashboard();
    const block = page.locator(".service", { hasText: "Simulado 1500" });
    const state = block.locator(".service-state");
    const tone = (name) => block.evaluate((el, n) => el.classList.contains(`tone-${n}`), name);
    await state.getByText("Con red").waitFor();
    // Sin enlace propio, el nombre no enlaza a la dirección nut://.
    assert.equal(await block.locator(".service-link").count(), 0);
    const body = await block.innerText();
    assert.match(body, /Batería\s+100 %\s+Cargando/);
    assert.match(body, /Autonomía\s+40 min/);
    assert.match(body, /Simulado 1500 · NUT 2\.8\.1/);
    await shot(block, "24-panel-nut");
    const leaks = await publicDashboard();
    for (const leak of [NUT_UPS, NUT_SERIAL, "SAI del rack", "usbhid", "nut://", "127.0.0.1:13007"]) {
      assert.equal(leaks.includes(leak), false, leak);
    }
    Object.assign(nut.state, { status: "OB DISCHRG", charge: 80, runtime: 3900 });
    await state.getByText("Con batería").waitFor();
    await block.getByText("1 h 5 min").waitFor();
    assert.ok(await tone("warn"));
    assert.equal(await block.getByText("Cargando").count(), 0);
    Object.assign(nut.state, { status: "OB DISCHRG LB", charge: 9, runtime: 240 });
    await state.getByText("Batería baja").waitFor();
    await block.getByText("4 min").waitFor();
    assert.ok(await tone("bad"));
    Object.assign(nut.state, { status: "OL RB", charge: 100, runtime: 2400 });
    await state.getByText("Cambiar batería").waitFor();
    assert.ok(await tone("warn"));
    nut.state.status = "OL CHRG";
    nut.state.stale = true;
    await block.getByText("El servidor NUT no recibe datos del SAI").waitFor();
    nut.state.stale = false;
    await state.getByText("Con red").waitFor();
    await nut.stop();
    await block.getByText("No se puede conectar con el servicio").waitFor({ timeout: 30000 });
    await nut.start();
    await state.getByText("Con red").waitFor({ timeout: 30000 });
    await toAdmin();
  }],
  ["E2E-48", "Alta de dos equipos por disponibilidad, por TCP y por HTTP", async () => {
    const add = async (name, address) => {
      await page.goto(`${BASE}/admin/connections/new`);
      await page.getByRole("button", { name: /Disponibilidad/ }).click();
      await page.getByLabel("Nombre", { exact: true }).fill(name);
      await page.getByLabel(/^Dirección del equipo/).fill(address);
      await page.locator("dialog input[type=number]").fill("5");
      await page.getByText("No pide usuario ni contraseña").waitFor();
      assert.equal(await page.locator("dialog input[type=password]").count(), 0);
    };
    // Por TCP el puerto es obligatorio.
    await add("Switch salón", "tcp://127.0.0.1");
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.getByRole("alert").getByText("tcp://host:puerto").waitFor();
    await page.getByLabel(/^Dirección del equipo/).fill(`tcp://${device.host}`);
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Conexión correcta").waitFor();
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("Switch salón").getByText("Funciona").waitFor();
    await add("Switch oficina", `http://${device.host}${AVAILABILITY_PATH}`);
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Conexión correcta").waitFor();
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("Switch oficina").getByText("Funciona").waitFor();
  }],
  ["E2E-49", "Equipos en el panel: latencia, error HTTP, caída y sin direcciones", async () => {
    await toDashboard();
    const tcp = page.locator(".service", { hasText: "Switch salón" });
    const http = page.locator(".service", { hasText: "Switch oficina" });
    const tone = (block, name) => block.evaluate((el, n) => el.classList.contains(`tone-${n}`), name);
    await tcp.locator(".service-state").getByText("Responde", { exact: true }).waitFor();
    await http.locator(".service-state").getByText("Responde", { exact: true }).waitFor();
    assert.match(await tcp.innerText(), /Latencia\s+\d+ ms/);
    assert.match(await tcp.innerText(), /TCP/);
    assert.match(await http.innerText(), /HTTP 200/);
    assert.ok(await tone(http, "good"));
    await shot(http, "27-panel-disponibilidad");
    const leaks = await publicDashboard();
    for (const leak of [device.host, "13008", "tcp://", AVAILABILITY_PATH]) {
      assert.equal(leaks.includes(leak), false, leak);
    }
    // Un código que no es 2xx ni 3xx: el equipo está vivo pero da error.
    device.state.status = 503;
    await http.locator(".service-state").getByText("Responde con HTTP 503").waitFor();
    assert.ok(await tone(http, "warn"));
    assert.ok(await tone(tcp, "good"));
    device.state.status = 200;
    await device.stop();
    await tcp.getByText("No se puede conectar con el servicio").waitFor({ timeout: 30000 });
    await http.getByText("No se puede conectar con el servicio").waitFor({ timeout: 30000 });
    assert.ok(await tone(tcp, "bad"));
    await device.start();
    await tcp.locator(".service-state").getByText("Responde", { exact: true }).waitFor({ timeout: 30000 });
    await http.locator(".service-state").getByText("Responde", { exact: true }).waitFor({ timeout: 30000 });
    // Se quitan para no cambiar el resto del recorrido ni las portadas.
    await toAdmin();
    for (const name of ["Switch salón", "Switch oficina"]) {
      await row(name).getByRole("button", { name: "Eliminar" }).click();
      await row(name).getByRole("button", { name: "Eliminar" }).click();
      await row(name).waitFor({ state: "detached" });
    }
  }],
  ["E2E-52", "Alta de una impresora por IPP, sin credenciales", async () => {
    await page.goto(`${BASE}/admin/connections/new`);
    await page.getByRole("button", { name: /Impresora/ }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("Impresora");
    const address = page.getByLabel(/^Dirección IPP de la impresora/);
    await address.fill(printer.url.replace("ipp://", "http://"));
    await page.locator("dialog input[type=number]").fill("5");
    // IPP no pide clave.
    await page.getByText("IPP responde a la consulta de estado sin credenciales").waitFor();
    assert.equal(await page.locator("dialog input[type=password]").count(), 0);
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.getByRole("alert").getByText("ipp://host").waitFor();
    await address.fill(printer.url);
    const before = printer.state.requests;
    await page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog p[role=status]").getByText("Conexión correcta").waitFor();
    assert.ok(printer.state.requests > before);
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("Impresora").getByText("Funciona").waitFor();
  }],
  ["E2E-53", "Impresora en el panel: tóneres, nivel bajo, atasco, tapa abierta y caída", async () => {
    await toDashboard();
    const block = page.locator(".service", { hasText: "Brother DCP-L3550CDW" });
    const state = block.locator(".service-state");
    const tone = (name) => block.evaluate((el, n) => el.classList.contains(`tone-${n}`), name);
    await state.getByText("Lista", { exact: true }).waitFor();
    assert.ok(await tone("good"));
    // Sin enlace propio, el nombre no enlaza a la dirección ipp://.
    assert.equal(await block.locator(".service-link").count(), 0);
    const body = await block.innerText();
    assert.match(body, /Negro\s*90 %/);
    assert.match(body, /Cian\s*75 %/);
    assert.match(body, /Magenta\s*60 %/);
    assert.match(body, /Amarillo\s*45 %/);
    assert.match(body, /Brother DCP-L3550CDW series · ZA2206202233:93D6/);
    await shot(block, "30-panel-impresora");
    const leaks = await publicDashboard();
    for (const leak of [PRINTER_NAME, PRINTER_LOCATION, PRINTER_SERIAL, "Despacho", "urn:uuid", "Espera", "ipp://", printer.host]) {
      assert.equal(leaks.includes(leak), false, leak);
    }
    // Un tóner en su nivel bajo o por debajo: ámbar.
    printer.state.levels = [90, 75, 60, 8];
    await state.getByText("Nivel bajo: amarillo (8 %)").waitFor();
    assert.ok(await tone("warn"));
    printer.state.levels = [90, 75, 60, 45];
    printer.state.printerState = 4;
    await state.getByText("Imprimiendo").waitFor();
    assert.ok(await tone("good"));
    // Un error que impide imprimir: rojo, con los demás avisos en la lista.
    Object.assign(printer.state, { printerState: 5, reasons: ["media-jam-error", "toner-low-warning"] });
    await state.getByText("Atasco de papel").waitFor();
    assert.ok(await tone("bad"));
    await block.locator(".printer-alerts").getByText("Tóner bajo").waitFor();
    printer.state.reasons = ["cover-open"];
    await state.getByText("Tapa abierta").waitFor();
    printer.state.reasons = ["media-empty-error"];
    await state.getByText("Sin papel").waitFor();
    assert.ok(await tone("bad"));
    Object.assign(printer.state, { printerState: 3, reasons: ["none"] });
    await state.getByText("Lista", { exact: true }).waitFor();
    await printer.stop();
    await block.getByText("No se puede conectar con el servicio").waitFor({ timeout: 30000 });
    await printer.start();
    await state.getByText("Lista", { exact: true }).waitFor({ timeout: 30000 });
    // Se quita para no cambiar el resto del recorrido ni las portadas.
    await toAdmin();
    await row("Impresora").getByRole("button", { name: "Eliminar" }).click();
    await row("Impresora").getByRole("button", { name: "Eliminar" }).click();
    await row("Impresora").waitFor({ state: "detached" });
  }],
  ["E2E-57", "Alta de Mosquitto, con usuario y contraseña opcionales", async () => {
    await page.goto(`${BASE}/admin/connections/new`);
    await page.getByRole("button", { name: /Mosquitto/ }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("Broker MQTT");
    const address = page.getByLabel(/^Dirección del broker MQTT/);
    const username = page.getByLabel(/^Usuario \(opcional\)/);
    const password = page.locator("dialog input[type=password]");
    const result = page.locator("dialog p[role=status]");
    const test = () => page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog input[type=number]").fill("5");
    await address.fill(mqtt.url.replace("mqtt://", "http://"));
    // Sin usuario no hay contraseña que escribir.
    assert.equal(await password.isDisabled(), true);
    await test();
    await page.getByRole("alert").getByText("mqtt://host").waitFor();
    await address.fill(mqtt.url);
    await test();
    await result.getByText("Conexión correcta").waitFor();
    // El broker funciona aunque no deje leer sus estadísticas.
    mqtt.state.denySys = true;
    await address.fill(`${mqtt.url}/`);
    await test();
    await page.getByText("el broker no deja leer sus estadísticas").waitFor();
    await result.getByText("Conexión correcta").waitFor();
    mqtt.state.denySys = false;
    mqtt.state.auth = true;
    await username.fill(MQTT_USER);
    await password.fill("otra-clave");
    await test();
    await result.getByText("Credenciales rechazadas").waitFor();
    await password.fill(MQTT_PASSWORD);
    await test();
    await result.getByText("Conexión correcta").waitFor();
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("Broker MQTT").getByText("Funciona").waitFor();
  }],
  ["E2E-58", "Mosquitto en el panel: cifras, sin estadísticas y caída, sin publicar nunca", async () => {
    await toDashboard();
    const block = page.locator(".service", { hasText: "Broker MQTT" });
    const state = block.locator(".service-state");
    const tone = (name) => block.evaluate((el, n) => el.classList.contains(`tone-${n}`), name);
    await state.getByText("En marcha").waitFor();
    assert.ok(await tone("good"));
    // Sin enlace propio, el nombre no enlaza a la dirección mqtt://.
    assert.equal(await block.locator(".service-link").count(), 0);
    const body = await block.innerText();
    assert.match(body, /Clientes\s+3/);
    assert.match(body, /Mensajes por minuto\s+6,2/);
    assert.match(body, /Encendido\s+6 d 20 h/);
    assert.match(body, /Mosquitto 2\.1\.4/);
    // Su azul apenas se ve sobre el bloque oscuro: allí se pinta con el color del texto.
    assert.match((await block.locator(".service-head .brand-icon").getAttribute("class")) ?? "", /low-on-dark/);
    await shot(block, "34-panel-mosquitto");
    const leaks = await publicDashboard();
    for (const leak of [MQTT_USER, MQTT_PASSWORD, "mqtt://", "127.0.0.1:13011", "talaia-"]) {
      // Los iconos propios de Talaia también empiezan por talaia-.
      assert.equal(leaks.replace(/talaia-(nut|printer|availability)/g, "").includes(leak), false, leak);
    }
    mqtt.state.denySys = true;
    await block.getByText("Sin estadísticas").waitFor();
    assert.ok(await tone("good"));
    mqtt.state.denySys = false;
    await block.getByText("6 d 20 h").waitFor();
    await mqtt.stop();
    await block.getByText("No se puede conectar con el servicio").waitFor({ timeout: 30000 });
    assert.ok(await tone("bad"));
    await mqtt.start();
    await state.getByText("En marcha").waitFor({ timeout: 30000 });
    assert.equal(mqtt.state.published, 0, "Talaia solo lee: nunca publica en el broker");
    await toAdmin();
    // E2E-54 mide una disposición concreta de doce servicios: esta conexión no entra en ella.
    const status = await page.evaluate(async () => {
      const connections = await (await fetch("/api/admin/connections")).json();
      const { id } = connections.find((c) => c.type === "mosquitto");
      return (await fetch(`/api/admin/connections/${id}`, { method: "DELETE", headers: { "Content-Type": "application/json" } })).status;
    });
    assert.ok(status < 300, `borrado: ${status}`);
    await page.reload();
  }],
  ["E2E-59", "Alta de Zigbee2MQTT, con su topic base", async () => {
    mqtt.state.auth = false;
    Object.assign(mqtt.state.retained, z2mRetained());
    await page.goto(`${BASE}/admin/connections/new`);
    await page.getByRole("button", { name: /Zigbee2MQTT/ }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("Red Zigbee");
    const address = page.getByLabel(/^Dirección del broker MQTT/);
    const result = page.locator("dialog p[role=status]");
    const test = () => page.getByRole("button", { name: "Probar conexión" }).click();
    await page.locator("dialog input[type=number]").fill("5");
    assert.equal(await page.locator("dialog input[type=password]").isDisabled(), true);
    await address.fill(`${mqtt.url}/z+`);
    await test();
    await page.getByRole("alert").getByText("topic-base").waitFor();
    // Un topic base en el que no publica Zigbee2MQTT.
    await address.fill(`${mqtt.url}/otra-base`);
    await test();
    await result.getByText("No se encuentra Zigbee2MQTT en el broker").waitFor();
    await address.fill(mqtt.url);
    await test();
    await result.getByText("Conexión correcta").waitFor();
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("Red Zigbee").getByText("Funciona").waitFor();
  }],
  ["E2E-60", "Zigbee2MQTT en el panel: dispositivos, avisos y parada, sin nombres ni publicar", async () => {
    await toDashboard();
    const block = page.locator(".service", { hasText: "Red Zigbee" });
    const state = block.locator(".service-state");
    const tone = (name) => block.evaluate((el, n) => el.classList.contains(`tone-${n}`), name);
    await state.getByText("En línea").waitFor();
    assert.ok(await tone("good"));
    const body = await block.innerText();
    // El grupo y el dispositivo eliminado, con availability retenido, no cuentan.
    assert.match(body, /Dispositivos\s+4\/4/);
    assert.match(body, /Encendido\s+2 h 3 min/);
    assert.match(body, /Memoria\s+120 MB/);
    assert.match(body, /Zigbee2MQTT 2\.6\.0/);
    await shot(block, "35-panel-zigbee2mqtt");
    const leaks = await publicDashboard();
    for (const leak of [...Z2M_NAMES, Z2M_IEEE, "grupo-simulado", "eliminado-simulado", "192.0.2.7", "mqtt://", "127.0.0.1:13011"]) {
      assert.equal(leaks.includes(leak), false, leak);
    }
    Object.assign(mqtt.state.retained, z2mRetained({ offline: 2 }));
    await state.getByText("2 sin responder").waitFor({ timeout: 30000 });
    assert.ok(await tone("warn"));
    await block.getByText("2/4").waitFor();
    Object.assign(mqtt.state.retained, z2mRetained({ permitJoin: true }));
    await state.getByText("Red abierta").waitFor({ timeout: 30000 });
    assert.ok(await tone("warn"));
    Object.assign(mqtt.state.retained, z2mRetained({ stopped: true }));
    await state.getByText("Detenido").waitFor({ timeout: 30000 });
    assert.ok(await tone("bad"));
    Object.assign(mqtt.state.retained, z2mRetained());
    await state.getByText("En línea").waitFor({ timeout: 30000 });
    assert.equal(mqtt.state.published, 0, "Talaia solo lee: nunca publica en el broker");
    await toAdmin();
    // Como E2E-58: esta conexión no entra en la disposición que mide E2E-54.
    const status = await page.evaluate(async () => {
      const connections = await (await fetch("/api/admin/connections")).json();
      const { id } = connections.find((c) => c.type === "zigbee2mqtt");
      return (await fetch(`/api/admin/connections/${id}`, { method: "DELETE", headers: { "Content-Type": "application/json" } })).status;
    });
    assert.ok(status < 300, `borrado: ${status}`);
    await page.reload();
  }],
  ["E2E-43", "Alta de canales de Telegram, ntfy y webhook con mensaje de prueba", async () => {
    await toSettings();
    await notifications.getByText("Todavía no hay canales").waitFor();
    await addChannel("Telegram", { Nombre: "Móvil", "Token del bot": TELEGRAM_TOKEN, "Chat ID": "-1001234" });
    await shot(page, "25-canal-telegram");
    await channelDialog.getByRole("button", { name: "Enviar prueba" }).click();
    await channelDialog.getByText("Mensaje de prueba enviado.").waitFor();
    const telegram = await notifier.waitFor("telegram", (text) => text.includes("Mensaje de prueba"));
    assert.equal(telegram.chatId, "-1001234");
    assert.equal(telegram.text, "🔔 Talaia · Mensaje de prueba. Si lo ves, este canal funciona.");
    assert.equal(telegram.body.parse_mode, undefined);
    await saveChannel();

    await addChannel("ntfy", { Nombre: "ntfy propio", "Servidor (opcional)": notifier.url, Tópico: NTFY_TOPIC, "Token de acceso (opcional)": NTFY_TOKEN });
    await saveChannel();
    await notifications.locator(".channels li", { hasText: "ntfy propio" }).getByRole("button", { name: "Enviar prueba" }).click();
    await notifications.locator(".channels li", { hasText: "ntfy propio" }).getByText("Mensaje de prueba enviado.").waitFor();
    const ntfy = await notifier.waitFor("ntfy", (text) => text === "Si lo ves, este canal funciona.");
    // ntfy pone el emoji de la etiqueta: el título va sin el suyo y el cuerpo no lo repite.
    assert.equal(ntfy.body.title, "Talaia · Mensaje de prueba");
    assert.equal(ntfy.body.topic, NTFY_TOPIC);
    assert.equal(ntfy.auth, `Bearer ${NTFY_TOKEN}`);
    assert.deepEqual(ntfy.body.tags, ["bell"]);

    await addChannel("Webhook", { Nombre: "Domótica", "URL del webhook": notifier.url + WEBHOOK_PATH });
    await channelDialog.getByRole("button", { name: "Enviar prueba" }).click();
    await channelDialog.getByText("Mensaje de prueba enviado.").waitFor();
    const hook = await notifier.waitFor("webhook", (text) => text.includes("Mensaje de prueba"));
    assert.equal(hook.body.event, "test");
    assert.equal(hook.body.language, "es");
    assert.deepEqual(hook.body.services, []);
    await saveChannel();

    assert.equal(await notifications.locator(".channels li").count(), 3);
    await notifications.locator(".send-log tbody tr").nth(2).waitFor();
    // El primer canal fija el idioma de los avisos con el de la administración.
    assert.equal(await notifications.getByLabel("Idioma de los avisos").inputValue(), "es");
    // Ni la administración ni el panel devuelven los secretos.
    const responses = await page.evaluate(() =>
      Promise.all(["/api/admin/notifications/channels", "/api/admin/notifications/log", "/api/admin/settings"].map((p) => fetch(p).then((r) => r.text()))),
    );
    responses.push(await publicDashboard());
    for (const body of responses) {
      for (const secret of [TELEGRAM_TOKEN, NTFY_TOPIC, NTFY_TOKEN, WEBHOOK_PATH]) assert.equal(body.includes(secret), false, secret);
    }
    await notifications.scrollIntoViewIfNeeded();
    await shot(page, "26-ajustes-notificaciones");
  }],
  ["E2E-44", "Avisos agrupados con las etiquetas del panel y vuelta a la normalidad", async () => {
    await setNotify("Avisar si el cambio dura", "1 minuto");
    notifier.clear();
    adguard.state.protection = false;
    wgdashboard.state.stopped = true;
    const alert = await notifier.waitFor("telegram", (text) => text.includes("Necesita atención"), 100000);
    assert.equal(alert.text, ATTENTION);
    const ntfyAlert = await notifier.waitFor("ntfy", (text) => text === ATTENTION.split("\n").slice(1).join("\n"));
    assert.equal(ntfyAlert.body.title, "Talaia · Necesita atención");
    const hook = await notifier.waitFor("webhook", (text) => text === ATTENTION);
    assert.deepEqual(
      hook.body.services.map((s) => [s.name, s.type, s.tone, s.previous, s.label]),
      [
        ["AdGuard principal", "adguard", "warn", "good", "Protección desactivada"],
        ["VPN", "wgdashboard", "warn", "good", "Túnel parado"],
      ],
    );
    assert.equal(JSON.stringify(hook.body).includes(adguard.url), false);
    // Un solo aviso por canal, aunque los dos servicios se consulten por separado.
    await sleep(6000);
    assert.equal(notifier.messages.filter((m) => m.kind === "telegram").length, 1);
    await notifications.locator(".send-log tbody tr", { hasText: "AdGuard principal: aviso, VPN: aviso" }).first().waitFor();

    await setNotify("Avisar si el cambio dura", "Sin espera");
    adguard.state.protection = true;
    wgdashboard.state.stopped = false;
    for (const line of ["AdGuard principal: Protección activa", "VPN: Túneles activos"]) {
      const back = await notifier.waitFor("telegram", (text) => text.includes(line));
      assert.match(back.text, /^🟢 Talaia · Vuelve a estar en orden\n/);
    }
  }],
  ["E2E-45", "Una conexión silenciada no avisa", async () => {
    await page.goto(`${BASE}/admin`);
    await row("VPN").getByRole("button", { name: "Editar" }).click();
    await page.getByLabel("Avisar de sus cambios").uncheck();
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("VPN").getByText("Sin avisos").waitFor();
    notifier.clear();
    wgdashboard.state.stopped = true;
    await publicTone("VPN", "warn");
    await sleep(3000);
    wgdashboard.state.stopped = false;
    await publicTone("VPN", "good");
    await sleep(3000);
    assert.deepEqual(aboutVPN(), []);
    // Al volver a activarlo no llega un aviso atrasado.
    await row("VPN").getByRole("button", { name: "Editar" }).click();
    await page.getByLabel("Avisar de sus cambios").check();
    await page.getByRole("button", { name: "Guardar" }).click();
    await row("VPN").getByText("Sin avisos").waitFor({ state: "detached" });
    await sleep(6000);
    assert.deepEqual(aboutVPN(), []);
  }],
  ["E2E-46", "Avisos en inglés", async () => {
    await toSettings();
    await setNotify("Idioma de los avisos", "English");
    notifier.clear();
    adguard.state.protection = false;
    const alert = await notifier.waitFor("telegram", (text) => text.includes("Protection off"));
    assert.equal(alert.text, "🟠 Talaia · Needs attention\nAdGuard principal: Protection off");
    adguard.state.protection = true;
    const back = await notifier.waitFor("telegram", (text) => text.includes("Protection on"));
    assert.equal(back.text, "🟢 Talaia · Back to normal\nAdGuard principal: Protection on");
    await setNotify("Idioma de los avisos", "Español");
  }],
  ["E2E-47", "Un canal con errores aparece en los últimos envíos", async () => {
    await addChannel("Telegram", { Nombre: "Bot revocado", "Token del bot": BAD_TELEGRAM_TOKEN, "Chat ID": "-1001234" });
    await channelDialog.getByRole("button", { name: "Enviar prueba" }).click();
    await channelDialog.getByText("No se ha podido enviar: el canal rechaza el token o la clave").waitFor();
    await saveChannel();
    const failed = notifications.locator(".send-log tbody tr", { hasText: "Bot revocado" }).first();
    await failed.getByText("Bot revocado").waitFor();
    await failed.getByText("el canal rechaza el token o la clave").waitFor();
    const item = notifications.locator(".channels li", { hasText: "Bot revocado" });
    await item.getByRole("button", { name: "Eliminar" }).click();
    await item.getByRole("button", { name: "Eliminar" }).click();
    await item.waitFor({ state: "detached" });
    // El registro conserva el envío aunque el canal ya no exista.
    await failed.getByText("Bot revocado").waitFor();
  }],
  ["E2E-38", "Bloques apilados por su altura real, panel a todo el ancho y editor sin cambios falsos", async () => {
    // Dos bloques cortos a la izquierda, uno encima de otro, y uno largo a la derecha.
    const layout = await page.evaluate(async () => {
      const connections = await (await fetch("/api/admin/connections")).json();
      const id = (name) => connections.find((c) => c.name === name).id;
      const place = [
        ["VPN", 0, 0], ["AdGuard principal", 0, 10], ["Domótica", 6, 0],
        ["Cortafuegos", 0, 20], ["Clúster de casa", 6, 20], ["Contenedores", 0, 30],
      ];
      const { pages } = await (await fetch("/api/admin/panel")).json();
      pages[0].widgets = place.map(([name, x, y], i) => ({ id: `apilado-${i}`, connection_id: id(name), x, y, w: 6, h: 10 }));
      pages.splice(1, pages.length, { id: "otra", name: "Otra", widgets: [{ id: "otra-0", connection_id: id("AdGuard principal"), x: 0, y: 0, w: 6, h: 10 }] });
      const response = await fetch("/api/admin/panel", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pages }),
      });
      return response.status;
    });
    assert.equal(layout, 200);
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.getByRole("link", { name: "Ver el panel" }).click();
    const cell = (name) => page.locator(".panel-cell", { hasText: name });
    const box = async (name) => (await cell(name).boundingBox());
    const stacked = async () => {
      const vpn = await box("VPN");
      const adguard = await box("AdGuard principal");
      const home = await box("Domótica");
      return { vpn, adguard, home };
    };
    await page.waitForFunction(() => document.querySelectorAll(".panel-grid.measured > .panel-cell").length === 6);
    // Al pasar a su sitio, cada bloque vuelve a medirse con su ancho: se espera a que se asiente.
    const settled = await page
      .waitForFunction(() => {
        const rect = (n) => [...document.querySelectorAll(".panel-cell")].find((el) => el.textContent.includes(n)).getBoundingClientRect();
        const [vpn, adguard] = [rect("VPN"), rect("AdGuard principal")];
        return Math.abs(adguard.top - (vpn.bottom + 16)) <= 2;
      }, null, { timeout: 5000 })
      .then(() => true, () => false);
    const { vpn, adguard, home } = await stacked();
    assert.ok(settled, `AdGuard empieza en ${adguard.y}, VPN acaba en ${vpn.y + vpn.height}`);
    assert.ok(adguard.y < home.y + home.height, "AdGuard debe quedar al lado de Home Assistant, no debajo");
    // La columna lateral ocupa 264 px; el resto es para los bloques.
    assert.ok((await page.locator(".panel-grid").boundingBox()).width > 1600 - 264 - 96, "los bloques deben usar todo el ancho que deja la columna");
    // Si el bloque de arriba cambia de altura, el de debajo se recoloca sin solaparse.
    wgdashboard.state.empty = true;
    await page.getByText("Sin túneles").first().waitFor();
    await page.waitForFunction(() => {
      const [a, b] = ["VPN", "AdGuard principal"].map((n) =>
        [...document.querySelectorAll(".panel-cell")].find((el) => el.textContent.includes(n)).getBoundingClientRect());
      return Math.abs(b.top - (a.bottom + 16)) <= 2;
    });
    wgdashboard.state.empty = false;
    await page.getByText("Túneles activos").first().waitFor();
    // En una pantalla mediana, nada se sale ni se solapa.
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.waitForFunction(() => {
      const boxes = [...document.querySelectorAll(".panel-cell")].map((el) => el.getBoundingClientRect());
      const inside = boxes.every((b) => b.left >= 0 && b.right <= window.innerWidth);
      const apart = boxes.every((a, i) => boxes.every((b, j) => i === j || a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1));
      return inside && apart;
    });
    // Al volver de otra página, ningún fotograma pinta los bloques uno encima de otro.
    await page.setViewportSize({ width: 1600, height: 1000 });
    const tabs = page.locator(".page-tabs");
    await tabs.getByRole("link", { name: "Otra" }).click();
    await page.waitForFunction(() => document.querySelectorAll(".panel-grid.measured > .panel-cell").length === 1);
    await page.evaluate(() => {
      window.__overlap = false;
      const check = () => {
        // Solo cuenta lo que se ve: un bloque aún sin medir está oculto.
        const boxes = [...document.querySelectorAll(".panel-cell")]
          .filter((el) => getComputedStyle(el).visibility !== "hidden")
          .map((el) => el.getBoundingClientRect());
        if (boxes.some((a, i) => boxes.some((b, j) => i < j && a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1))) window.__overlap = true;
        if (performance.now() < window.__until) requestAnimationFrame(check);
      };
      window.__until = performance.now() + 1500;
      requestAnimationFrame(check);
    });
    await tabs.getByRole("link", { name: "Inicio" }).click();
    await sleep(1600);
    assert.equal(await page.evaluate(() => window.__overlap), false, "al cambiar de página no deben solaparse los bloques");

    // En el editor, una disposición guardada antes del hito no aparece como cambiada, aunque
    // al medir las alturas un bloque corto de la derecha adelante a uno de la izquierda.
    const reordered = await page.evaluate(async () => {
      const connections = await (await fetch("/api/admin/connections")).json();
      const id = (name) => connections.find((c) => c.name === name).id;
      const place = [["Clúster de casa", 0, 0], ["VPN", 6, 0], ["Cortafuegos", 0, 10], ["AdGuard principal", 6, 10], ["Domótica", 0, 20], ["Contenedores", 6, 20]];
      const { pages } = await (await fetch("/api/admin/panel")).json();
      pages[0].widgets = place.map(([name, x, y], i) => ({ id: `orden-${i}`, connection_id: id(name), x, y, w: 6, h: 10 }));
      const response = await fetch("/api/admin/panel", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pages }),
      });
      return response.status;
    });
    assert.equal(reordered, 200);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("link", { name: "Administración" }).click();
    await toEditor();
    await sleep(6000);
    await page.getByRole("status").getByText("Sin cambios").waitFor({ timeout: 1000 });
    // Tras descartar un cambio de orden, cada tarjeta sigue midiendo lo que su contenido.
    await widget("VPN").getByRole("button", { name: "Después" }).click();
    await page.getByRole("status").getByText("Cambios sin guardar").waitFor();
    await page.getByRole("button", { name: "Descartar" }).click();
    await sleep(600);
    const fits = await page.evaluate(() =>
      [...document.querySelectorAll(".editor-widget")].map((card) => {
        const content = card.querySelector(".editor-widget-content").getBoundingClientRect();
        const box = card.getBoundingClientRect();
        return box.bottom - content.bottom;
      }),
    );
    assert.ok(fits.every((gap) => gap > -2 && gap < 60), `holgura de cada tarjeta: ${fits.map(Math.round)}`);
    // Deja una sola página, como esperan los escenarios siguientes.
    const status = await page.evaluate(async () => {
      const { pages } = await (await fetch("/api/admin/panel")).json();
      const response = await fetch("/api/admin/panel", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pages: pages.slice(0, 1) }),
      });
      return response.status;
    });
    assert.equal(status, 200);
    await page.getByRole("link", { name: "Conexiones" }).click();
  }],
  ["E2E-54", "El panel completo cabe sin scroll en el monitor y conserva la columna en el portátil", async () => {
    // Doce servicios, a un cuarto de fila y por filas de cuatro, como en el uso real. Una conexión
    // solo puede estar una vez en el panel: se completan con equipos por disponibilidad.
    const placed = await page.evaluate(async (host) => {
      const json = { "Content-Type": "application/json" };
      let connections = await (await fetch("/api/admin/connections")).json();
      for (let n = connections.length; n < 12; n++) {
        await fetch("/api/admin/connections", {
          method: "POST", headers: json,
          body: JSON.stringify({ name: `Equipo ${n + 1}`, type: "availability", base_url: `tcp://${host}`, username: "", interval_seconds: 60, tls_skip_verify: false, options: {}, entities: [], link_url: "", notify: false, icon: "" }),
        });
      }
      connections = await (await fetch("/api/admin/connections")).json();
      const { pages } = await (await fetch("/api/admin/panel")).json();
      pages[0].widgets = connections.map((c, i) => ({ id: `cuarto-${i}`, connection_id: c.id, x: (i % 4) * 3, y: Math.floor(i / 4) * 10, w: 3, h: 10 }));
      const response = await fetch("/api/admin/panel", {
        method: "PUT", headers: json, body: JSON.stringify({ pages: pages.slice(0, 1) }),
      });
      return { status: response.status, count: connections.length };
    }, device.host);
    assert.equal(placed.status, 200);
    assert.equal(placed.count, 12);
    const measured = () => page.waitForFunction((n) => document.querySelectorAll(".panel-grid.measured > .panel-cell").length === n, placed.count);
    const lefts = () => page.locator(".panel-cell").evaluateAll((cells) => [...new Set(cells.map((c) => Math.round(c.getBoundingClientRect().left)))]);
    await page.setViewportSize({ width: 2000, height: 1100 });
    await page.getByRole("link", { name: "Ver el panel" }).click();
    await measured();
    // Las alturas se asientan cuando llegan los datos de todos los servicios.
    await page.getByText("Protección activa").waitFor();
    await sleep(500);
    const monitor = await page.evaluate(() => ({ scroll: document.documentElement.scrollHeight, height: innerHeight }));
    assert.ok(monitor.scroll <= monitor.height, `en el monitor el panel mide ${monitor.scroll} px de ${monitor.height}`);
    assert.equal((await lefts()).length, 4, "cuatro bloques por fila en el monitor");
    await page.setViewportSize({ width: 1470, height: 830 });
    await page.getByRole("navigation", { name: "Panel" }).waitFor();
    await page.waitForFunction(() => {
      const lefts = new Set([...document.querySelectorAll(".panel-cell")].map((c) => Math.round(c.getBoundingClientRect().left)));
      return lefts.size === 3;
    });
    const laptop = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      narrowest: Math.min(...[...document.querySelectorAll(".panel-cell")].map((c) => c.getBoundingClientRect().width)),
    }));
    assert.equal(laptop.overflow, false, "sin desbordamiento horizontal en el portátil");
    assert.ok(laptop.narrowest >= 340, `el bloque más estrecho mide ${laptop.narrowest} px`);
    // El panel se queda así para las capturas de portada.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("link", { name: "Administración" }).click();
  }],
  ["E2E-55", "Enlaces guardados en grupos y accesos a elegir", async () => {
    await page.setViewportSize({ width: 1470, height: 830 });
    const side = page.locator(".lookout-side");
    const adguardAccess = side.getByRole("link", { name: "Abrir AdGuard principal en una pestaña nueva" });
    const setShowAccess = async (on) => {
      await row("AdGuard principal").getByRole("button", { name: "Editar" }).click();
      const dialog = page.locator("dialog");
      await dialog.getByRole("checkbox", { name: /Mostrar en los accesos/ }).setChecked(on);
      await dialog.getByRole("button", { name: "Guardar" }).click();
      await dialog.waitFor({ state: "detached" });
    };
    // Un servicio desmarcado sale de los accesos y vuelve al marcarlo.
    await setShowAccess(false);
    await toDashboard();
    await page.getByText("Protección activa").first().waitFor();
    assert.equal(await adguardAccess.count(), 0);
    await toAdmin();
    await setShowAccess(true);
    await toDashboard();
    await adguardAccess.waitFor();
    await toAdmin();

    // Pestaña Enlaces, vacía.
    await page.getByRole("link", { name: "Enlaces", exact: true }).click();
    await page.getByText("Aún no hay enlaces").waitFor();
    const group = (name) => page.getByRole("region", { name, exact: true });
    const addGroup = async (name) => {
      await page.getByRole("button", { name: "Añadir grupo" }).click();
      const last = page.locator(".link-group").last();
      await last.getByLabel("Nombre del grupo").fill(name);
      return group(name);
    };
    const addLink = async (inGroup, name, url) => {
      await inGroup.getByRole("button", { name: "Añadir enlace" }).click();
      const added = inGroup.locator(".link-row").last();
      await added.getByLabel("Nombre", { exact: true }).fill(name);
      await added.getByLabel("URL").fill(url);
      return inGroup.getByRole("listitem", { name, exact: true });
    };
    const red = await addGroup("Red");
    await addLink(red, "Router", "http://router.example.com/");
    const sw = await addLink(red, "Switch", "ftp://switch.example.com/");
    const externos = await addGroup("Externos");
    const docs = await addLink(externos, "Documentación", "https://example.com/docs");
    await docs.getByRole("button", { name: /^Icono/ }).click();
    await docs.getByRole("combobox", { name: "Buscar un icono" }).fill("github");
    await docs.getByRole("option", { name: "GitHub", exact: true }).click();
    await docs.getByRole("button", { name: /^Icono GitHub/ }).waitFor();
    await addGroup("Vacío");
    await page.getByRole("status").filter({ hasText: "Cambios sin guardar" }).waitFor();
    // Una URL que no es http ni https no se guarda.
    await page.getByRole("button", { name: "Guardar enlaces" }).click();
    await page.getByRole("alert").getByText("El enlace debe empezar por http:// o https://").waitFor();
    assert.deepEqual((await page.request.get(`${BASE}/api/admin/links`).then((r) => r.json())).groups, []);
    await sw.getByLabel("URL").fill("http://switch.example.com/");
    // Reordenar: Switch delante de Router y Externos delante de Red.
    await red.getByRole("button", { name: "Bajar Router" }).click();
    await externos.getByRole("button", { name: "Subir grupo" }).click();
    assert.deepEqual(await page.locator(".link-group-head input").evaluateAll((all) => all.map((i) => i.value)), ["Externos", "Red", "Vacío"]);
    await shot(page, "31-editor-enlaces");
    await page.getByRole("button", { name: "Guardar enlaces" }).click();
    await page.getByRole("status").filter({ hasText: "Sin cambios" }).waitFor();

    // En la columna: Servicios, luego cada grupo en su orden; el grupo vacío no sale.
    await toDashboard();
    await side.getByRole("heading", { name: "Externos" }).waitFor();
    assert.deepEqual(await side.locator(".side-section h2").allInnerTexts(), ["Servicios", "Externos", "Red"]);
    const redLinks = side.locator(".side-section", { has: page.getByRole("heading", { name: "Red" }) }).getByRole("link");
    assert.deepEqual(await redLinks.allInnerTexts(), ["Switch", "Router"]);
    assert.equal(await side.locator('.brand-icon[data-icon="github"]').count(), 1);
    await context.route("http://router.example.com/**", (route) => route.fulfill({ body: "router", contentType: "text/html" }));
    const router = side.getByRole("link", { name: "Abrir Router en una pestaña nueva" });
    assert.equal(await router.getAttribute("rel"), "noopener noreferrer");
    const [tab] = await Promise.all([page.waitForEvent("popup"), router.click()]);
    await tab.waitForLoadState("domcontentloaded");
    assert.equal(tab.url(), "http://router.example.com/");
    await tab.close();
    await context.unroute("http://router.example.com/**");
    await page.mouse.move(0, 0);
    await shot(page, "32-panel-con-enlaces");
    // Con un aviso y un fallo a la vez, el título plegado marca el fallo, esté donde esté.
    const services = side.getByRole("button", { name: /^Servicios/ });
    await services.click();
    adguard.state.protection = false;
    await services.locator(".access-tone.warn").waitFor();
    await wgdashboard.stop();
    await services.locator(".access-tone.bad").waitFor();
    assert.equal(await services.locator(".access-tone").count(), 1);
    await wgdashboard.start();
    adguard.state.protection = true;
    await services.locator(".access-tone").waitFor({ state: "detached" });
    await services.click();

    // En el móvil, una sola fila con el nombre de cada grupo delante de sus enlaces.
    await page.setViewportSize({ width: 375, height: 800 });
    const strip = page.getByRole("navigation", { name: "Accesos" });
    await strip.locator(".access-group").first().waitFor();
    assert.deepEqual(await strip.locator(".access-group").allInnerTexts(), ["Externos", "Red"]);
    for (const box of await strip.getByRole("link").evaluateAll((all) => all.map((a) => a.getBoundingClientRect().height))) assert.ok(box >= 44, `acceso de ${box} px`);
    await page.setViewportSize({ width: 1280, height: 800 });
    await toAdmin();
  }],
  ["E2E-12", "Cambio de idioma recordado y aplicado a las demás pestañas", async () => {
    await page.getByRole("button", { name: "English" }).click();
    await page.getByRole("heading", { name: "Connections", exact: true }).waitFor();
    await page.reload();
    await page.getByRole("heading", { name: "Connections", exact: true }).waitFor();
    await coverShots();
    await page.getByRole("heading", { name: "Connections", exact: true }).waitFor();
    // Cambiarlo en otra pestaña lo cambia también en esta, sin recargar.
    const other = await context.newPage();
    await other.goto(BASE);
    await other.getByRole("button", { name: "Español" }).click();
    await page.getByRole("heading", { name: "Conexiones", exact: true }).waitFor();
    await other.close();
  }],
  ["E2E-13", "Móvil y modo oscuro sin desbordamiento", async () => {
    const mobile = await browser.newContext({
      locale: "es-ES",
      viewport: { width: 375, height: 800 },
      colorScheme: "dark",
      storageState: await context.storageState(),
    });
    const phone = await mobile.newPage();
    for (const path of ["/", "/admin", "/admin/connections/new"]) {
      await phone.goto(BASE + path);
      await phone.locator("h1").first().waitFor({ state: "attached" });
      await phone.waitForLoadState("load");
      assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, path);
    }
    await phone.goto(BASE);
    await phone.getByText("Protección activa").waitFor();
    // En el móvil, los accesos van en una fila que se desliza por sí sola, sin mover la página.
    const row = phone.getByRole("navigation", { name: "Accesos" });
    await row.waitFor();
    const links = row.getByRole("link");
    assert.ok((await links.count()) > 0);
    for (const box of await links.evaluateAll((all) => all.map((a) => a.getBoundingClientRect().height))) assert.ok(box >= 44, `acceso de ${box} px`);
    const fits = await row.evaluate((el) => el.scrollWidth <= el.clientWidth);
    const many = await links.evaluateAll((all) => all.length > 4);
    if (many) assert.equal(fits, false, "con más accesos de los que caben, la fila se desliza");
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "la fila no desborda la página");
    await shot(phone, "10-movil-oscuro");
    await mobile.close();
  }],
  ["E2E-14", "La API pública no expone configuración ni credenciales", async () => {
    const body = await publicDashboard();
    for (const leak of [USER, PASSWORD, TOKEN, HA_TOKEN, OPN_KEY, OPN_SECRET, "localhost:13002", "192.0.2.11", "192.0.2.50", "cortafuegos.simulado", "proceso-simulado", "pppoe1", PORTAINER_TOKEN, "192.0.2.60", "docker.simulado", "instancia-simulada", WGDASHBOARD_KEY, "clave-privada-simulada", "clave-publica-simulada", "10.66.0", "51666", "wg-simulado", "cliente-ovpn-simulado", "10.88.0", "10.89.0", "203.0.113.30", "aaaa1111-simulada", ".sock", "AES-256", "vpn.simulado", "192.0.2.53", QNAP_USER, QNAP_AUTH, QNAP_PRIV, "snmp://", NUT_UPS, NUT_SERIAL, "nut://", "127.0.0.1:13007", device.host, "tcp://", AVAILABILITY_PATH, "ipp://", printer.host, PRINTER_NAME, PRINTER_LOCATION, PRINTER_SERIAL, MQTT_USER, MQTT_PASSWORD, "mqtt://", "127.0.0.1:13011", ...Z2M_NAMES, Z2M_IEEE, "grupo-simulado", "eliminado-simulado", "base_url", "link_url", "secret", "privacy_secret", TELEGRAM_TOKEN, NTFY_TOPIC, NTFY_TOKEN, WEBHOOK_PATH, "chat_id", "-1001234"]) {
      assert.equal(body.includes(leak), false, leak);
    }
    const headers = (await fetch(BASE)).headers;
    assert.match(headers.get("content-security-policy"), /default-src 'self'/);
    assert.equal(headers.get("x-content-type-options"), "nosniff");
  }],
  ["E2E-15", "Sin errores de JavaScript durante el recorrido", async () => {
    assert.deepEqual(consoleErrors, []);
  }],
];

let failed = 0;
try {
  await adguard.start();
  await proxmox.start();
  await homeAssistant.start();
  await opnsense.start();
  await portainer.start();
  await wgdashboard.start();
  await qnap.start();
  await nut.start();
  await device.start();
  await printer.start();
  await notifier.start();
  await mqtt.start();
  await waitForServer();
  for (const [id, title, run] of scenarios) {
    try {
      await run();
      console.log(`ok    ${id} ${title}`);
    } catch (error) {
      failed++;
      console.error(`FALLO ${id} ${title}\n${String(error).slice(0, 800)}`);
      break; // Cada escenario parte del estado que deja el anterior.
    }
  }
} finally {
  await browser.close();
  talaia.kill("SIGTERM");
  await adguard.stop().catch(() => {});
  await proxmox.stop().catch(() => {});
  await homeAssistant.stop().catch(() => {});
  await opnsense.stop().catch(() => {});
  await portainer.stop().catch(() => {});
  await wgdashboard.stop().catch(() => {});
  await qnap.stop().catch(() => {});
  await nut.stop().catch(() => {});
  await device.stop().catch(() => {});
  await printer.stop().catch(() => {});
  await notifier.stop().catch(() => {});
  await mqtt.stop().catch(() => {});
  rmSync(dataDir, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log(`${scenarios.length} escenarios correctos`);
