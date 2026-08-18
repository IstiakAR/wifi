import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { invoke } from "@tauri-apps/api/core";
import { loadCachedNetworks, computeStartupNetworks, parseWarmScan } from "./cache";

function Root() {
  const [wifiOn, setWifiOn] = useState(true);
  const [initialNetworks, setInitialNetworks] = useState([]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!localStorage.getItem("wifi:bootServiceInstalled:v2")) {
        try {
          await invoke("setup_boot_scan");
          localStorage.setItem("wifi:bootServiceInstalled:v2", "1");
        } catch {
          // systemd not available – non-critical
        }
      }
    })();

    let warmApplied = false;

    (async () => {
      const [activeSsid, cachedNetworks, actuallyOn] = await Promise.all([
        invoke("active_wifi_connection").catch(() => null),
        Promise.resolve().then(loadCachedNetworks),
        invoke("wifi_is_on").catch(() => true),
      ]);

      if (cancelled) return;
      setWifiOn(actuallyOn);
      if (!warmApplied) {
        setInitialNetworks(computeStartupNetworks({ cachedNetworks, activeSsid }));
      }
    })();

    (async () => {
      const warmOutput = await invoke("scan_networks_warm").catch(() => null);
      if (cancelled) return;
      const warmNetworks = parseWarmScan(warmOutput);
      if (warmNetworks.length < 3) return;
      warmApplied = true;
      setInitialNetworks((current) =>
        current.length === 0 || warmNetworks.length >= current.length ? warmNetworks : current
      );
    })();

    return () => { cancelled = true; };
  }, []);

  return (
    <React.StrictMode>
      <App wifiOn={wifiOn} setWifiOn={setWifiOn} initialNetworks={initialNetworks} />
    </React.StrictMode>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<Root />);
