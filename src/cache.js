export const NETWORK_CACHE_KEY = "wifi:lastNetworks";

export const loadCachedNetworks = () => {
  try {
    const cached = localStorage.getItem(NETWORK_CACHE_KEY);
    if (!cached) return [];
    const parsed = JSON.parse(cached);
    if (!Array.isArray(parsed)) return [];
    const deduped = new Map();
    for (const net of parsed) {
      const key = net.ssid;
      const existing = deduped.get(key);
      if (!existing || (net.active && !existing.active)) {
        deduped.set(key, net);
      }
    }
    return Array.from(deduped.values());
  } catch {
    return [];
  }
};

export const saveCachedNetworks = (networks) => {
  try {
    localStorage.setItem(NETWORK_CACHE_KEY, JSON.stringify(networks));
  } catch {
    // Ignore storage failures and keep the in-memory list.
  }
};

export const computeStartupNetworks = ({ cachedNetworks, activeSsid }) => {
  const activeValue = String(activeSsid || "").trim();
  const base = Array.isArray(cachedNetworks) ? cachedNetworks : [];

  if (!activeValue) {
    return base.map((net) => ({ ...net, active: false }));
  }

  const normalized = base.map((net) => ({
    ...net,
    active: net.ssid === activeValue,
  }));

  if (!normalized.some((net) => net.active)) {
    normalized.unshift({
      active: true,
      bssid: `active:${activeValue}`,
      ssid: activeValue,
      rate: "",
      rateLevel: 4,
      signal: "",
      security: "",
    });
  }

  return normalized;
};

const parseSignalValue = (signal) => {
  const match = String(signal || "").match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
};

const getWifiStrengthLevel = (signal) => {
  const strength = parseSignalValue(signal);
  if (strength > 80) return 4;
  if (strength > 55) return 3;
  if (strength > 30) return 2;
  return 1;
};

export const parseWarmScan = (output) => {
  if (!output) return [];

  const parseFields = (line) => {
    const fields = [];
    let current = "";

    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];

      if (char === "\\" && index + 1 < line.length) {
        current += line[index + 1];
        index += 1;
        continue;
      }

      if (char === ":") {
        fields.push(current);
        current = "";
        continue;
      }

      current += char;
    }

    fields.push(current);
    return fields;
  };

  const all = output
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [inUse = "", bssid = "", ssid = "Unknown", rate = "", signal = "", security = "Open"] = parseFields(line);
      return {
        active: inUse.startsWith("*"),
        bssid,
        ssid,
        rate,
        rateLevel: getWifiStrengthLevel(signal),
        signal,
        security: security || "Open",
      };
    })
    .filter((net) => String(net.ssid || "").trim().length > 0);

  const deduped = new Map();
  for (const net of all) {
    const key = net.ssid;
    const existing = deduped.get(key);
    if (!existing || (net.active && !existing.active)) {
      deduped.set(key, net);
    }
  }

  return Array.from(deduped.values());
};
