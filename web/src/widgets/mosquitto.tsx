import type { MosquittoData } from "../api";
import { useI18n } from "../i18n";
import { formatUptime } from "./uptime";
import type { Widget } from "./types";

function Mosquitto({ data }: { data: MosquittoData }) {
  const { t, lang } = useI18n();
  const decimal = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const figures: [string, string][] = [];
  if (data.clients_connected != null) figures.push([t("mosquitto.clients"), decimal.format(data.clients_connected)]);
  if (data.messages_per_minute != null) figures.push([t("mosquitto.messages"), decimal.format(data.messages_per_minute)]);
  if (data.uptime_seconds != null) figures.push([t("mosquitto.uptime"), formatUptime(data.uptime_seconds, t)]);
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
      {data.limited && <p className="service-foot">{t("mosquitto.limited")}</p>}
    </>
  );
}

export const mosquittoWidget: Widget<MosquittoData> = {
  Body: Mosquitto,
  footer: (data) => (data.version ? `Mosquitto ${data.version}` : "Mosquitto"),
};
