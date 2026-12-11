import "./styles/ListView.css"
import ArrowDown from "./assets/down-arrow.png"
import PasswordDialog from "./PasswordDialog"
import { useEffect, useMemo, useRef, useState } from "react"
import { invoke } from "@tauri-apps/api/core"
import { loadCachedNetworks as loadCachedNetworksFromStorage, saveCachedNetworks } from "./cache"

const SCAN_TIMEOUT_MS = 15000;
const AUTO_REFRESH_INTERVAL_MS = 15000;
const FIRST_REFRESH_DELAY_MS = 10000;

const scanWithTimeout = (rescan = true) =>
    new Promise((resolve, reject) => {
        const timeoutId = setTimeout(() => {
            reject(new Error("Scan timed out. Please try again."));
        }, SCAN_TIMEOUT_MS);

        invoke("scan_networks", { rescan })
            .then((result) => {
                clearTimeout(timeoutId);
                resolve(result);
            })
            .catch((err) => {
                clearTimeout(timeoutId);
                reject(err);
            });
    });

const parseSignalValue = (signal) => {
    const match = String(signal || "").match(/\d+(?:\.\d+)?/)
    return match ? Number(match[0]) : 0
}

const isUnknownSsid = (ssid) => {
    const value = String(ssid || "").trim().toLowerCase()
    return !value
}

const PASSWORD_ERROR_PATTERNS = [
    "secrets were required",
    "secrets required",
    "no secrets",
    "password",
    "802-1x",
    "psk",
];

const isPasswordError = (message) => {
    const value = String(message || "").toLowerCase();
    if (!value) return false;
    return PASSWORD_ERROR_PATTERNS.some((pattern) => value.includes(pattern));
}

const parseKnownNetworks = (output) => {
    const known = new Set();
    output.split("\n").forEach((line) => {
        const trimmed = line.trim();
        if (trimmed) {
            const [name = "", type = ""] = trimmed.split(":");
            if (!name) return;

            const normalizedType = String(type || "").trim().toLowerCase();
            if (!normalizedType || normalizedType.includes("wireless") || normalizedType === "wifi") {
                known.add(name.trim().toLowerCase());
            }
        }
    });
    return known;
};

const parseRateValue = (rate) => {
    const raw = String(rate || "").trim();
    if (!raw) return 0;

    const match = raw.match(/\d+(?:\.\d+)?/);
    if (!match) return 0;

    const value = Number(match[0]);
    const lower = raw.toLowerCase();

    if (lower.includes("gbit")) return value * 1000;
    if (lower.includes("kbit")) return value / 1000;
    return value;
};

const sortNetworks = (list, knownSet) => {
    const arr = [...(Array.isArray(list) ? list : [])];

    const sorted = arr
        .sort((a, b) => String(a.ssid || "").localeCompare(String(b.ssid || ""), undefined, { sensitivity: "base" }))
        .sort((a, b) => parseRateValue(b.rate) - parseRateValue(a.rate))
        .sort((a, b) => getWifiStrengthLevel(b.signal) - getWifiStrengthLevel(a.signal))
        .sort((a, b) => {
            const aKnown = knownSet?.has((a.ssid || "").trim().toLowerCase()) ? 1 : 0;
            const bKnown = knownSet?.has((b.ssid || "").trim().toLowerCase()) ? 1 : 0;
            return bKnown - aKnown;
        })
        .sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0));

    return sorted;
};


const getWifiStrengthLevel = (signal) => {
    const strength = parseSignalValue(signal)

    if (strength > 80) return 4
    if (strength > 55) return 3
    if (strength > 30) return 2
    return 1
}

const WifiStrengthIcon = ({ level }) => {
    const activeBars = Math.max(1, Math.min(4, level))
    const color = ["#d34d4d", "#f0a22e", "#6fba53", "#117aee"][activeBars - 1]

    return (
        <svg className="wifi-strength-icon" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="17" width="3" height="4" rx="1" fill={activeBars >= 1 ? color : "#c8c8c8"} />
            <rect x="8" y="13" width="3" height="8" rx="1" fill={activeBars >= 2 ? color : "#c8c8c8"} />
            <rect x="13" y="9" width="3" height="12" rx="1" fill={activeBars >= 3 ? color : "#c8c8c8"} />
            <rect x="18" y="5" width="3" height="16" rx="1" fill={activeBars >= 4 ? color : "#c8c8c8"} />
        </svg>
    )
}


const parseScanOutput = (output) => {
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

    const all = output.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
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
    });

    const deduped = new Map();
    for (const net of all) {
        const key = net.ssid;
        const existing = deduped.get(key);
        if (!existing || (net.active && !existing.active) || (!existing.active && parseSignalValue(net.signal) > parseSignalValue(existing.signal))) {
            deduped.set(key, net);
        }
    }

    return Array.from(deduped.values());
};

export function ListView({ wifiOn, initialNetworks = [] }) {
    const [networks, setNetworks] = useState(() => sortNetworks(initialNetworks, new Set()));
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [expandedBssid, setExpandedBssid] = useState("");
    const [focusedBssid, setFocusedBssid] = useState("");
    const [connectingBssid, setConnectingBssid] = useState("");
    const [disconnectingBssid, setDisconnectingBssid] = useState("");
    const [forgettingBssid, setForgettingBssid] = useState("");
    const [passwordDialog, setPasswordDialog] = useState({ open: false, ssid: "", bssid: "", errorMessage: "" });
    const [knownNetworks, setKnownNetworks] = useState(new Set());
    const knownNetworksRef = useRef(knownNetworks);
    const [connectionAttemptActive, setConnectionAttemptActive] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");

    const scanAppliedRef = useRef(false);
    const refreshQueuedRef = useRef(null);

    useEffect(() => {
        if (scanAppliedRef.current) return;
        if (!Array.isArray(initialNetworks) || initialNetworks.length === 0) return;
        setNetworks(sortNetworks(initialNetworks, knownNetworksRef.current));
    }, [initialNetworks]);

    const refreshInFlightRef = useRef(null);
    const autoRefreshTimerRef = useRef(null);
    const autoRefreshPausedRef = useRef(false);

    const clearAutoRefreshTimer = () => {
        if (autoRefreshTimerRef.current) {
            clearTimeout(autoRefreshTimerRef.current);
            autoRefreshTimerRef.current = null;
        }
    };

    const scheduleAutoRefresh = (delay = AUTO_REFRESH_INTERVAL_MS) => {
        clearAutoRefreshTimer();
        if (!wifiOn || autoRefreshPausedRef.current) return;

        autoRefreshTimerRef.current = setTimeout(() => {
            refreshNetworks().finally(() => {
                scheduleAutoRefresh();
            });
        }, delay);
    };

    const pauseAutoRefresh = () => {
        autoRefreshPausedRef.current = true;
        clearAutoRefreshTimer();
    };

    const resumeAutoRefresh = () => {
        autoRefreshPausedRef.current = false;
        scheduleAutoRefresh();
    };

    const loadKnownNetworks = async () => {
        try {
            const output = await invoke("scan_saved_networks");
            const parsed = parseKnownNetworks(String(output));
            setKnownNetworks(parsed);
        } catch (err) {
            console.error("Failed to load known networks", err);
        }
    };

    const refreshNetworks = async ({ rescan = true } = {}) => {
        if (refreshInFlightRef.current) {
            refreshQueuedRef.current = { rescan };
            return refreshInFlightRef.current;
        }

        setRefreshing(true);
        setError("");

        const promise = (async () => {
            const output = await scanWithTimeout(rescan);
            const parsed = parseScanOutput(String(output));
            const filtered = parsed.filter((net) => !isUnknownSsid(net.ssid))
            if (filtered.length > 0) {
                const sorted = sortNetworks(filtered, knownNetworksRef.current);
                scanAppliedRef.current = true;
                setNetworks(sorted);
                saveCachedNetworks(sorted);
            }
        })();

        refreshInFlightRef.current = promise;

        try {
            await promise;
        } catch (err) {
            setError(err?.message || String(err));
        } finally {
            refreshInFlightRef.current = null;
            setRefreshing(false);
            if (refreshQueuedRef.current) {
                const queued = refreshQueuedRef.current;
                refreshQueuedRef.current = null;
                refreshNetworks(queued);
            }
        }
    };

    useEffect(() => {
        if (!wifiOn) {
            setNetworks([]);
            setError("");
            setConnectionAttemptActive(false);
            autoRefreshPausedRef.current = false;
            clearAutoRefreshTimer();
            refreshInFlightRef.current = null;
            return;
        }

        setNetworks((current) => {
            if (current.length > 0) return current;
            const cached = loadCachedNetworksFromStorage().map((net) => ({ ...net, active: false }));
            return sortNetworks(cached, knownNetworks);
        });

        loadKnownNetworks();
        scheduleAutoRefresh(FIRST_REFRESH_DELAY_MS);

        return () => {
            clearAutoRefreshTimer();
        };
    }, [wifiOn]);

    useEffect(() => {
        knownNetworksRef.current = knownNetworks;
    }, [knownNetworks]);

    useEffect(() => {
        setNetworks((current) => sortNetworks(current, knownNetworks));
    }, [knownNetworks]);

    const networkCount = useMemo(() => networks.length, [networks]);

    const visibleNetworks = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return networks;
        const qCompact = q.replace(/[:\-]/g, "");
        return networks.filter((net) => {
            const ssid = String(net.ssid || "").toLowerCase();
            const bssid = String(net.bssid || "").toLowerCase();
            const bssidCompact = bssid.replace(/[:\-]/g, "");
            return ssid.includes(q) || bssid.includes(q) || bssidCompact.includes(qCompact);
        });
    }, [networks, searchQuery]);

    const toggleNetworkDetails = (bssid) => {
        setExpandedBssid((currentBssid) => (currentBssid === bssid ? "" : bssid));
    };

    const closePasswordDialog = () => {
        setPasswordDialog({ open: false, ssid: "", bssid: "", errorMessage: "" });
    };

    const cancelPasswordDialog = () => {
        closePasswordDialog();
        if (connectionAttemptActive) {
            setConnectionAttemptActive(false);
            resumeAutoRefresh();
        }
    };

    const openPasswordDialog = (net) => {
        setPasswordDialog({ open: true, ssid: net.ssid, bssid: net.bssid, errorMessage: "" });
    };

    const markConnected = (ssid, bssid) => {
        setNetworks((current) => current.map((net) => ({ ...net, active: net.ssid === ssid && (!bssid || net.bssid === bssid) })));
    };

    const markDisconnected = (ssid, bssid) => {
        setNetworks((current) => current.map((net) => (net.ssid === ssid && (!bssid || net.bssid === bssid) ? { ...net, active: false } : net)));
    };

    const connectToWifi = async (bssid, ssid, net) => {
        pauseAutoRefresh();
        setConnectionAttemptActive(true);
        setConnectingBssid(bssid);
        let waitingForPassword = false;
        const isKnownNetwork = knownNetworksRef.current.has(String(ssid || "").trim().toLowerCase());
        try {
            // `connect_known` only works for saved connection profiles.
            // Unknown SSIDs need `device wifi connect`, which creates the profile.
            if (isKnownNetwork) {
                await invoke("connect_known", { ssid });
            } else {
                await invoke("connect_new", { ssid, password: null });
            }
            setConnectingBssid("");
            markConnected(ssid, bssid);
            refreshNetworks({ rescan: false }).finally(() => scheduleAutoRefresh());
        } catch (err) {
            const message = err?.message || String(err);
            if (isPasswordError(message)) {
                waitingForPassword = true;
                openPasswordDialog(net);
            } else {
                setError(message);
            }
        } finally {
            setConnectingBssid("");
            if (!waitingForPassword) {
                setConnectionAttemptActive(false);
                resumeAutoRefresh();
            }
        }
    };

    return (
        <div className="main-container">
            <div className="TextRow">
                <span>Available Networks{networkCount ? ` (${visibleNetworks.length})` : ""}:</span>
                <button className="Refresh" onClick={() => refreshNetworks({ rescan: true }).finally(() => scheduleAutoRefresh())} disabled={refreshing || !wifiOn || connectionAttemptActive}>
                    {refreshing ? "Refreshing..." : "Refresh"}
                </button>
            </div>

            {!wifiOn && <div className="error-text">WiFi is off.</div>}
            {error && <div className="error-text">{error}</div>}

            <div className="search-bar">
                <input
                    className="search-input"
                    type="text"
                    value={searchQuery}
                    placeholder="Search by SSID or BSSID"
                    onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                    <button className="search-clear" onClick={() => setSearchQuery("")} aria-label="Clear search">
                        ×
                    </button>
                )}
            </div>

            <div className="ListView">
                {refreshing && networks.length === 0 && (
                    <div className="ListRow">
                        <div className="upper-row">
                            <span>Scanning for networks…</span>
                        </div>
                    </div>
                )}

                {visibleNetworks.map((net) => (
                    <div className="ListRow" key={`${net.bssid}-${net.ssid}`}>
                        <div className={`upper-row ${expandedBssid === net.bssid ? "expanded" : ""}`} onClick={async ()=>{
                                if (!net.active) {
                                    setFocusedBssid(net.bssid);
                                } else {
                                    setFocusedBssid("");
                                    toggleNetworkDetails(net.bssid);
                                }
                        }}>
                            <div className="row-left">
                                <div className={"icon-wrap " + (net.active ? "active" : "") }>
                                    <WifiStrengthIcon level={net.rateLevel} />
                                </div>
                                <div className="ssid-wrap">
                                    <div className="ssid">{net.ssid || "Unknown network"}</div>
                                    {(net.active || focusedBssid === net.bssid) && <div className="meta-inline">{net.rate} · {net.security}</div>}
                                </div>
                            </div>
                            {(net.active || focusedBssid === net.bssid) && (
                            <div className="row-right">
                                {net.active ? (
                                    <button
                                        type="button"
                                        className="small-disconnect"
                                        disabled={disconnectingBssid === net.bssid}
                                        onClick={async (e) => {
                                            e.stopPropagation();
                                            try {
                                                setDisconnectingBssid(net.bssid);
                                                await invoke("disconnect_wifi", { ssid: net.ssid });
                                                setDisconnectingBssid("");
                                                markDisconnected(net.ssid, net.bssid);
                                                refreshNetworks({ rescan: false }).finally(() => scheduleAutoRefresh());
                                            } catch (e) {
                                                setError(e?.message || String(e));
                                            } finally {
                                                setDisconnectingBssid("");
                                            }
                                        }}
                                        aria-label={`Disconnect ${net.ssid || "network"}`}
                                    >
                                        {disconnectingBssid === net.bssid ? "Disconnecting" : "Disconnect"}
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        className="small-connect"
                                        disabled={connectingBssid === net.bssid}
                                        onClick={async (e) => {
                                            e.stopPropagation();
                                            await connectToWifi(net.bssid, net.ssid, net);
                                        }}
                                        aria-label={`Connect to ${net.ssid || "network"}`}
                                    >
                                        {connectingBssid === net.bssid ? "Connecting" : "Connect"}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="details-button"
                                    onClick={(e) => { e.stopPropagation(); toggleNetworkDetails(net.bssid); }}
                                    aria-expanded={expandedBssid === net.bssid}
                                    aria-label={`Show details for ${net.ssid || "network"}`}
                                >
                                    <img
                                        src={ArrowDown}
                                        height={24}
                                        alt="details"
                                        className={expandedBssid === net.bssid ? "details-arrow open" : "details-arrow"}
                                    />
                                </button>
                            </div>
                            )}
                        </div>
                        {expandedBssid === net.bssid && (
                            <div className="lower-row">
                                <div className="details-grid">
                                    <div className="details-col">
                                        <div className="label">MAC ADDRESS</div>
                                        <div className="value mono">{net.bssid}</div>

                                        <div className="label">SIGNAL</div>
                                        <div className="value">{net.signal ? `${net.signal} / 100` : ""}</div>
                                    </div>
                                    <div className="details-col">
                                        <div className="label">SPEED</div>
                                        <div className="value">{net.rate}</div>

                                        <div className="label">SECURITY</div>
                                        <div className="value">{net.security}</div>
                                    </div>
                                </div>
                                <div className="details-actions">
                                    {net.active && (
                                        <button
                                            className="btn forget"
                                            disabled={forgettingBssid === net.bssid}
                                            onClick={async () => {
                                                try {
                                                    setForgettingBssid(net.bssid);
                                                    await invoke("forget_wifi", { ssid: net.ssid });
                                                    await refreshNetworks({ rescan: false });
                                                } catch (e) {
                                                    setError(e?.message || String(e));
                                                } finally {
                                                    setForgettingBssid("");
                                                }
                                            }}
                                        >
                                            {forgettingBssid === net.bssid ? "Forgetting..." : "Forget"}
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                ))}

                <PasswordDialog
                    open={passwordDialog.open}
                    ssid={passwordDialog.ssid}
                    errorMessage={passwordDialog.errorMessage}
                    submitting={connectingBssid === passwordDialog.bssid}
                    onCancel={cancelPasswordDialog}
                    onSubmit={async (password) => {
                        try {
                            pauseAutoRefresh();
                            setConnectionAttemptActive(true);
                            setConnectingBssid(passwordDialog.bssid);
                            setPasswordDialog((current) => ({ ...current, errorMessage: "" }));
                            await invoke("connect_new", { ssid: passwordDialog.ssid, password });
                            closePasswordDialog();
                            setConnectingBssid("");
                            markConnected(passwordDialog.ssid, passwordDialog.bssid);
                            setConnectionAttemptActive(false);
                            resumeAutoRefresh();
                            refreshNetworks({ rescan: false }).finally(() => scheduleAutoRefresh());
                        } catch (err) {
                            const message = err?.message || String(err);
                            const feedback = isPasswordError(message) ? "Incorrect password" : message;
                            setPasswordDialog((current) => ({ ...current, errorMessage: feedback }));
                        } finally {
                            setConnectingBssid("");
                        }
                    }}
                />

                {!refreshing && networks.length === 0 && !error && (
                    <div className="ListRow">
                        <div className="upper-row">
                            <span>No networks found.</span>
                        </div>
                    </div>
                )}

                {!refreshing && networks.length > 0 && visibleNetworks.length === 0 && (
                    <div className="ListRow">
                        <div className="upper-row">
                            <span>No matching networks.</span>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
