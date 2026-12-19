import type { Translate } from "../i18n";

// El tiempo encendido viene en segundos: «52 min», «3 h 5 min» o «6 d 20 h».
export function formatUptime(seconds: number, t: Translate): string {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours < 1) return t("uptime.minutes", { m: minutes });
  if (hours < 24) return t("uptime.hours", { h: hours, m: minutes % 60 });
  return t("uptime.days", { d: Math.floor(hours / 24), h: hours % 24 });
}
