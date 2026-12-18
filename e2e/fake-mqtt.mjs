// Broker MQTT 3.1.1 simulado, con la forma de las estadísticas de un Mosquitto 2.1.4 real.
// Solo entrega mensajes retenidos; cuenta los PUBLISH recibidos, que Talaia nunca debe enviar.
import { createServer } from "node:net";

export const MQTT_USER = "lector-mqtt-simulado";
export const MQTT_PASSWORD = "clave-mqtt-simulada";

const string = (text) => {
  const body = Buffer.from(text);
  return Buffer.concat([Buffer.from([body.length >> 8, body.length & 255]), body]);
};

const packet = (head, body) => {
  const length = [];
  let size = body.length;
  do {
    const digit = size % 128;
    size = Math.floor(size / 128);
    length.push(size ? digit | 128 : digit);
  } while (size);
  return Buffer.concat([Buffer.from([head, ...length]), body]);
};

// Separa el primer paquete completo de buffer, o devuelve null si aún no ha llegado entero.
const cut = (buffer) => {
  let size = 0;
  for (let i = 1, factor = 1; i < buffer.length && i < 5; i++, factor *= 128) {
    size += (buffer[i] & 127) * factor;
    if (buffer[i] & 128) continue;
    const end = i + 1 + size;
    return buffer.length < end ? null : { type: buffer[0] >> 4, body: buffer.subarray(i + 1, end), rest: buffer.subarray(end) };
  }
  return null;
};

// Nombres e IEEE inventados de un Zigbee2MQTT 2.6.0; ninguno debe salir en la API pública.
export const Z2M_NAMES = ["sensor-simulado-uno", "enchufe-simulado-dos", "luz/cocina-simulada", "sensor-simulado-cuatro"];
export const Z2M_IEEE = "0x00124b00000000";

// Mensajes retenidos de un Zigbee2MQTT con cuatro dispositivos (uno con barra
// en el nombre), un grupo y restos de uno eliminado, que no deben contar.
export function z2mRetained({ offline = 0, permitJoin = false, stopped = false } = {}) {
  const base = "zigbee2mqtt";
  const id = (n) => `${Z2M_IEEE}${String(n).padStart(2, "0")}`;
  const devices = [{ ieee_address: id(0), friendly_name: "Coordinator", type: "Coordinator", disabled: false }];
  const out = {};
  Z2M_NAMES.forEach((name, i) => {
    devices.push({ ieee_address: id(i + 1), friendly_name: name, type: i % 2 ? "Router" : "EndDevice", disabled: false, network_address: 4000 + i });
    out[`${base}/${name}/availability`] = JSON.stringify({ state: i < offline ? "offline" : "online" });
  });
  out[`${base}/bridge/state`] = JSON.stringify({ state: stopped ? "offline" : "online" });
  out[`${base}/bridge/info`] = JSON.stringify({
    version: "2.6.0",
    permit_join: permitJoin,
    restart_required: false,
    network: { pan_id: 6754, channel: 11 },
    config: {
      availability: { enabled: true },
      health: { interval: 10 },
      mqtt: { server: "mqtt://192.0.2.7" },
      devices: Object.fromEntries(devices.map((d) => [d.ieee_address, { friendly_name: d.friendly_name }])),
    },
  });
  out[`${base}/bridge/devices`] = JSON.stringify(devices);
  out[`${base}/bridge/health`] = JSON.stringify({ response_time: Date.now(), process: { uptime_sec: 7380, memory_used_mb: 120.4 } });
  out[`${base}/grupo-simulado/availability`] = JSON.stringify({ state: "offline" });
  out[`${base}/eliminado-simulado/availability`] = JSON.stringify({ state: "offline" });
  return out;
}

export function fakeMQTT(port) {
  // auth exige usuario y contraseña; denySys rechaza las suscripciones a $SYS.
  const state = {
    auth: false,
    denySys: false,
    published: 0,
    retained: {
      "$SYS/broker/version": "mosquitto version 2.1.4",
      "$SYS/broker/uptime": "590400 seconds",
      "$SYS/broker/clients/connected": "3",
      "$SYS/broker/load/messages/received/1min": "6.19",
    },
  };
  const accepted = (body) => {
    if (!state.auth) return true;
    const fields = [];
    for (let at = 10; at + 2 <= body.length; ) {
      const size = body.readUInt16BE(at);
      fields.push(body.toString("utf8", at + 2, at + 2 + size));
      at += 2 + size;
    }
    return fields[1] === MQTT_USER && fields[2] === MQTT_PASSWORD;
  };
  const subscribe = (socket, body) => {
    const codes = [];
    const messages = [];
    for (let at = 2; at < body.length; ) {
      const size = body.readUInt16BE(at);
      const topic = body.toString("utf8", at + 2, at + 2 + size);
      at += 3 + size;
      const denied = state.denySys && topic.startsWith("$SYS/");
      codes.push(denied ? 0x80 : 0);
      if (!denied && topic in state.retained) messages.push(packet(0x31, Buffer.concat([string(topic), Buffer.from(state.retained[topic])])));
    }
    socket.write(Buffer.concat([packet(0x90, Buffer.concat([body.subarray(0, 2), Buffer.from(codes)])), ...messages]));
  };
  const handler = (socket) => {
    let buffer = Buffer.alloc(0);
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (let next = cut(buffer); next; next = cut(buffer)) {
        buffer = next.rest;
        if (next.type === 1) {
          const ok = accepted(next.body);
          socket.write(Buffer.from([0x20, 2, 0, ok ? 0 : 5]));
          if (!ok) return socket.end();
        } else if (next.type === 3) {
          state.published++;
        } else if (next.type === 8) {
          subscribe(socket, next.body);
        } else if (next.type === 14) {
          return socket.end();
        }
      }
    });
  };
  let server;
  const sockets = new Set();
  return {
    state,
    url: `mqtt://127.0.0.1:${port}`,
    start: () =>
      new Promise((resolve, reject) => {
        server = createServer(handler);
        server.on("connection", (s) => {
          sockets.add(s);
          s.on("close", () => sockets.delete(s));
        });
        server.once("error", reject);
        server.listen(port, "127.0.0.1", resolve);
      }),
    stop: () =>
      new Promise((resolve) => {
        server.close(resolve);
        for (const s of sockets) s.destroy();
      }),
  };
}
