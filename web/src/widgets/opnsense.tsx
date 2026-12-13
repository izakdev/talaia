import type { OPNsenseData, OPNsenseGateway, OPNsenseOpenVPNInstance, OPNsenseTunnel } from "../api";
import { useI18n } from "../i18n";
import { formatBytes } from "./homeassistant";
import type { Widget } from "./types";

function formatBits(value: number, format: Intl.NumberFormat) {
  const units = ["bit/s", "kbit/s", "Mbit/s", "Gbit/s"];
  let size = value;
  let unit = 0;
  while (size >= 1000 && unit < units.length - 1) {
    size /= 1000;
    unit++;
  }
  return `${format.format(size)} ${units[unit]}`;
}

function GatewayRow({ gateway }: { gateway: OPNsenseGateway }) {
  const { t, lang } = useI18n();
  const decimal = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const details = [t(`opnsense.gateway.${gateway.state}`)];
  if (gateway.delay_ms !== undefined) details.push(t("opnsense.gateway.delay", { delay: decimal.format(gateway.delay_ms) }));
  if (gateway.loss_percent) details.push(t("opnsense.gateway.loss", { loss: decimal.format(gateway.loss_percent) }));
  return (
    <li className={gateway.state === "unmonitored" ? "no-data" : undefined}>
      <span>{gateway.name}</span>
      <span>{details.join(", ")}</span>
    </li>
  );
}

function TunnelRow({ tunnel }: { tunnel: OPNsenseTunnel }) {
  const { t } = useI18n();
  const details = [t(tunnel.up ? "opnsense.wireguard.up" : "opnsense.wireguard.down")];
  if (tunnel.up) details.push(t("opnsense.wireguard.peers", { connected: tunnel.connected_peers, total: tunnel.total_peers }));
  return (
    <li className={tunnel.up ? undefined : "no-data"}>
      <span>{tunnel.name}</span>
      <span>{details.join(", ")}</span>
    </li>
  );
}

function WireGuard({ tunnels }: { tunnels: OPNsenseTunnel[] }) {
  const { t, lang } = useI18n();
  const decimal = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const received = tunnels.reduce((total, tunnel) => total + tunnel.received_bytes, 0);
  const sent = tunnels.reduce((total, tunnel) => total + tunnel.sent_bytes, 0);
  return (
    <div className="ha-section">
      <h3>{t("opnsense.wireguard")}</h3>
      {tunnels.length === 0 ? (
        <p className="service-foot">{t("opnsense.wireguard.none")}</p>
      ) : (
        <ul className="ha-entities gateways">
          {tunnels.map((tunnel) => (
            <TunnelRow key={tunnel.name} tunnel={tunnel} />
          ))}
        </ul>
      )}
      {received + sent > 0 && (
        <p className="service-foot">
          {t("opnsense.wireguard.traffic", { received: formatBytes(received, decimal), sent: formatBytes(sent, decimal) })}
        </p>
      )}
    </div>
  );
}

function OpenVPNRow({ instance }: { instance: OPNsenseOpenVPNInstance }) {
  const { t } = useI18n();
  const role = t(`opnsense.openvpn.${instance.role}`);
  const details = instance.name ? [role] : [];
  details.push(t(instance.up ? `opnsense.openvpn.up.${instance.role}` : "opnsense.openvpn.down"));
  if (instance.up && instance.role === "server") {
    details.push(
      instance.connected_clients === 1
        ? t("opnsense.openvpn.clients.one")
        : t("opnsense.openvpn.clients.other", { count: instance.connected_clients }),
    );
  }
  return (
    <li className={instance.up ? undefined : "no-data"}>
      <span>{instance.name || role}</span>
      <span>{details.join(", ")}</span>
    </li>
  );
}

function OpenVPN({ instances }: { instances: OPNsenseOpenVPNInstance[] }) {
  const { t, lang } = useI18n();
  const decimal = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const received = instances.reduce((total, instance) => total + instance.received_bytes, 0);
  const sent = instances.reduce((total, instance) => total + instance.sent_bytes, 0);
  return (
    <div className="ha-section">
      <h3>{t("opnsense.openvpn")}</h3>
      {instances.length === 0 ? (
        <p className="service-foot">{t("opnsense.openvpn.none")}</p>
      ) : (
        <ul className="ha-entities gateways">
          {instances.map((instance, i) => (
            <OpenVPNRow key={i} instance={instance} />
          ))}
        </ul>
      )}
      {received + sent > 0 && (
        <p className="service-foot">
          {t("opnsense.openvpn.traffic", { received: formatBytes(received, decimal), sent: formatBytes(sent, decimal) })}
        </p>
      )}
    </div>
  );
}

function OPNsense({ data }: { data: OPNsenseData }) {
  const { t, lang } = useI18n();
  const percent = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
  const decimal = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const age = new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(-Math.floor(data.uptime_seconds / 86400), "day");
  const speed = (bits?: number) => (bits === undefined ? t("opnsense.measuring") : formatBits(bits, decimal));
  const usage = (used: number, total: number) => (
    <>
      {percent.format((used / total) * 100)} %
      <small>{t("opnsense.of", { used: formatBytes(used, decimal), total: formatBytes(total, decimal) })}</small>
    </>
  );
  return (
    <>
      <dl className="figures compact">
        <div>
          <dt>{t("opnsense.cpu")}</dt>
          <dd>{percent.format(data.cpu_percent)} %</dd>
        </div>
        {!!data.memory_total && !!data.memory_used && (
          <div>
            <dt>{t("opnsense.memory")}</dt>
            <dd>{usage(data.memory_used, data.memory_total)}</dd>
          </div>
        )}
        {!!data.disk_total && !!data.disk_used && (
          <div>
            <dt>{t("opnsense.disk")}</dt>
            <dd>{usage(data.disk_used, data.disk_total)}</dd>
          </div>
        )}
      </dl>
      {data.uptime_seconds > 0 && <p className="service-foot">{t("opnsense.booted", { age })}</p>}
      {data.gateways.length > 0 && (
        <div className="ha-section">
          <h3>{t("opnsense.gateways")}</h3>
          <ul className="ha-entities gateways">
            {data.gateways.map((gateway) => (
              <GatewayRow key={gateway.name} gateway={gateway} />
            ))}
          </ul>
        </div>
      )}
      {data.wan && (
        <div className="ha-section">
          <h3>{t("opnsense.wan")}</h3>
          <dl className="figures compact">
            <div>
              <dt>{t("opnsense.download")}</dt>
              <dd>
                {speed(data.wan.receive_bits_per_second)}
                <small>{t("opnsense.total", { total: formatBytes(data.wan.received_bytes, decimal) })}</small>
              </dd>
            </div>
            <div>
              <dt>{t("opnsense.upload")}</dt>
              <dd>
                {speed(data.wan.transmit_bits_per_second)}
                <small>{t("opnsense.total", { total: formatBytes(data.wan.sent_bytes, decimal) })}</small>
              </dd>
            </div>
          </dl>
        </div>
      )}
      {data.wireguard && <WireGuard tunnels={data.wireguard.tunnels} />}
      {data.openvpn && <OpenVPN instances={data.openvpn.instances} />}
    </>
  );
}

export const opnsenseWidget: Widget<OPNsenseData> = {
  Body: OPNsense,
  footer: (data) => (data.version ? `OPNsense ${data.version}` : ""),
};
