import type { Zigbee2MQTTData } from "../api";
import { useI18n } from "../i18n";
import { formatUptime } from "./uptime";
import type { Widget } from "./types";

function Zigbee2MQTT({ data }: { data: Zigbee2MQTTData }) {
  const { t, lang } = useI18n();
  const whole = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
  const figures: [string, string][] = [];
  if (data.running) {
    // «3/4» con la disponibilidad activada; si no, solo el total.
    const devices = data.devices_online != null ? `${data.devices_online}/${data.devices_total}` : String(data.devices_total);
    figures.push([t("zigbee2mqtt.devices"), devices]);
  }
  if (data.uptime_seconds != null) figures.push([t("zigbee2mqtt.uptime"), formatUptime(data.uptime_seconds, t)]);
  if (data.memory_mb != null) figures.push([t("zigbee2mqtt.memory"), `${whole.format(data.memory_mb)} MB`]);
  return (
    <>
      {figures.length > 0 && (
        <dl className="figures compact">
          {figures.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {data.running && data.devices_online == null && <p className="service-foot">{t("zigbee2mqtt.noAvailability")}</p>}
    </>
  );
}

export const zigbee2mqttWidget: Widget<Zigbee2MQTTData> = {
  Body: Zigbee2MQTT,
  footer: (data) => (data.version ? `Zigbee2MQTT ${data.version}` : "Zigbee2MQTT"),
};
