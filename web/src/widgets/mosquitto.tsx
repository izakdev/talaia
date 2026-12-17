import type { MosquittoData } from "../api";
import { useI18n, type Translate } from "../i18n";
import type { Widget } from "./types";

// El tiempo encendido viene en segundos: «52 min», «3 h 5 min» o «6 d 20 h».
export function formatUptime(seconds: number, t: Translate): string {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours < 1) return t("uptime.minutes", { m: minutes });
  if (hours < 24) return t("uptime.hours", { h: hours, m: minutes % 60 });
  return t("uptime.days", { d: Math.floor(hours / 24), h: hours % 24 });
}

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
