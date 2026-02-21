import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClockIcon, DiskIcon, KeyIcon, LogoutIcon, ScanIcon, ShieldIcon } from "../components/Icons";
import { getAuthStatus, getScanStatus, getSettings, login, logoutTelegram, saveTmdbApiKey, startScan, stopScan } from "../lib/api";

function formatDateTime(value) {
  if (!value) {
    return "-";
  }
  const date = new Date(Number(value));
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  return date.toLocaleString();
}

function SettingsPage() {
  const queryClient = useQueryClient();
  const [apiId, setApiId] = useState("");
  const [apiHash, setApiHash] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [password, setPassword] = useState("");
  const [tmdbKey, setTmdbKey] = useState("");
  const [tmdbTouched, setTmdbTouched] = useState(false);
  const [loginPhase, setLoginPhase] = useState("start");
  const [statusText, setStatusText] = useState("");

  const authQuery = useQuery({ queryKey: ["auth", "status"], queryFn: getAuthStatus, refetchInterval: 10_000 });
  const settingsQuery = useQuery({ queryKey: ["settings"], queryFn: getSettings, refetchInterval: 10_000 });
  const scanQuery = useQuery({ queryKey: ["scan", "status"], queryFn: getScanStatus, refetchInterval: 4_000 });
  const info = settingsQuery.data?.info || {};

  const loginMutation = useMutation({
    mutationFn: login,
    onSuccess: (data) => {
      if (data.status === "code_sent") {
        setLoginPhase("verify");
        setStatusText("Code sent. Enter the OTP from Telegram.");
      } else if (data.status === "password_required") {
        setLoginPhase("password");
        setStatusText("Two-step password required.");
      } else if (data.status === "authenticated") {
        setStatusText("Authentication successful.");
        setLoginPhase("done");
        queryClient.invalidateQueries({ queryKey: ["auth"] });
        queryClient.invalidateQueries({ queryKey: ["settings"] });
      }
    },
    onError: (error) => {
      setStatusText(error?.response?.data?.error || error.message || "Login failed");
    }
  });

  const scanMutation = useMutation({
    mutationFn: startScan,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["scan"] });
      setStatusText("Scan started in background.");
    }
  });

  const stopScanMutation = useMutation({
    mutationFn: stopScan,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["scan"] });
      setStatusText("Stop requested. Scanner will stop shortly.");
    },
    onError: (error) => {
      setStatusText(error?.response?.data?.error || error.message || "Failed to stop scan");
    }
  });

  const logoutMutation = useMutation({
    mutationFn: logoutTelegram,
    onSuccess: () => {
      setLoginPhase("start");
      setPhoneCode("");
      setPassword("");
      queryClient.invalidateQueries({ queryKey: ["auth"] });
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      setStatusText("Logged out from Telegram API.");
    },
    onError: (error) => {
      setStatusText(error?.response?.data?.error || error.message || "Logout failed");
    }
  });

  const tmdbMutation = useMutation({
    mutationFn: saveTmdbApiKey,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      setTmdbTouched(false);
      setStatusText("TMDB key saved securely.");
    },
    onError: (error) => {
      setStatusText(error?.response?.data?.error || error.message || "Failed to save TMDB key");
    }
  });

  useEffect(() => {
    if (authQuery.data?.authenticated) {
      setLoginPhase("done");
    }
  }, [authQuery.data]);

  useEffect(() => {
    if (!tmdbTouched) {
      setTmdbKey(settingsQuery.data?.tmdbMaskedKey || "");
    }
  }, [settingsQuery.data?.tmdbMaskedKey, tmdbTouched]);

  const handleSaveTmdb = () => {
    const nextKey = tmdbKey.trim();
    if (!nextKey) {
      setStatusText("Enter a TMDB API key.");
      return;
    }

    if (nextKey === settingsQuery.data?.tmdbMaskedKey) {
      setStatusText("Enter a new TMDB API key to replace the current key.");
      return;
    }

    tmdbMutation.mutate(nextKey);
  };

  return (
    <div className="space-y-5">
      <section className="panel space-y-4 p-4 sm:p-5">
        <h2 className="inline-flex items-center gap-2 text-lg font-semibold">
          <KeyIcon className="h-5 w-5 text-accent" />
          Telegram Authentication
        </h2>

        {loginPhase === "start" ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <input className="input" placeholder="API ID" value={apiId} onChange={(e) => setApiId(e.target.value)} />
            <input className="input" placeholder="API Hash" value={apiHash} onChange={(e) => setApiHash(e.target.value)} />
            <input className="input" placeholder="Phone Number (+1...)" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} />
            <button
              className="button sm:col-span-2 lg:col-span-3"
              onClick={() => loginMutation.mutate({ action: "start", apiId, apiHash, phoneNumber })}
            >
              <span className="inline-flex items-center gap-2">
                <KeyIcon className="h-4 w-4" />
                Send OTP
              </span>
            </button>
          </div>
        ) : null}

        {loginPhase === "verify" ? (
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <input className="input" placeholder="OTP code" value={phoneCode} onChange={(e) => setPhoneCode(e.target.value)} />
            <button className="button" onClick={() => loginMutation.mutate({ action: "verify", phoneCode })}>
              Verify
            </button>
          </div>
        ) : null}

        {loginPhase === "password" ? (
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <input className="input" type="password" placeholder="2FA password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button className="button" onClick={() => loginMutation.mutate({ action: "password", password })}>
              Submit Password
            </button>
          </div>
        ) : null}

        <div className="text-sm text-slate-300">
          Authenticated: <span className="font-semibold">{authQuery.data?.authenticated ? "Yes" : "No"}</span>
        </div>
        <button
          className="button"
          onClick={() => logoutMutation.mutate()}
          disabled={!(authQuery.data?.authenticated || authQuery.data?.pending) || logoutMutation.isPending}
        >
          <span className="inline-flex items-center gap-2">
            <LogoutIcon className="h-4 w-4" />
            {logoutMutation.isPending ? "Logging out..." : "Logout Telegram"}
          </span>
        </button>
        {statusText ? <p className="text-sm text-accentWarm">{statusText}</p> : null}
      </section>

      <section className="panel space-y-4 p-4 sm:p-5">
        <h2 className="inline-flex items-center gap-2 text-lg font-semibold">
          <KeyIcon className="h-5 w-5 text-accent" />
          TMDB
        </h2>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <input
            className="input"
            type="text"
            placeholder="TMDB API Key"
            value={tmdbKey}
            onChange={(e) => {
              setTmdbTouched(true);
              setTmdbKey(e.target.value);
            }}
          />
          <button className="button" onClick={handleSaveTmdb}>
            <span className="inline-flex items-center gap-2">
              <KeyIcon className="h-4 w-4" />
              Save Key
            </span>
          </button>
        </div>
        <p className="text-sm text-slate-400">Configured: {settingsQuery.data?.tmdbConfigured ? "Yes" : "No"}</p>
      </section>

      <section className="panel space-y-4 p-4 sm:p-5">
        <h2 className="inline-flex items-center gap-2 text-lg font-semibold">
          <ScanIcon className="h-5 w-5 text-accent" />
          Scanner
        </h2>
        <button
          className="button"
          onClick={() => {
            if (scanQuery.data?.running) {
              stopScanMutation.mutate();
              return;
            }
            scanMutation.mutate();
          }}
          disabled={scanMutation.isPending || stopScanMutation.isPending}
        >
          <span className="inline-flex items-center gap-2">
            <ScanIcon className="h-4 w-4" />
            {scanQuery.data?.running
              ? (scanQuery.data?.stopRequested ? "Stopping..." : "Stop Scan")
              : "Start Full Scan"}
          </span>
        </button>
        <div className="grid gap-2 text-sm text-slate-300 sm:grid-cols-2">
          <span>Running: {scanQuery.data?.running ? "Yes" : "No"}</span>
          <span>Stop Requested: {scanQuery.data?.stopRequested ? "Yes" : "No"}</span>
          <span>Chats Processed: {scanQuery.data?.processedChats || 0}</span>
          <span>Media Processed: {scanQuery.data?.processedMedia || 0}</span>
          <span>Error: {scanQuery.data?.error || "None"}</span>
          <span>Stopped: {scanQuery.data?.stopped ? "Yes" : "No"}</span>
        </div>
      </section>

      <section className="panel p-4 text-sm text-slate-300 sm:p-5">
        <h2 className="mb-3 inline-flex items-center gap-2 text-lg font-semibold">
          <DiskIcon className="h-5 w-5 text-accent" />
          Information
        </h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-lg border border-slate-700 bg-panelAlt px-3 py-2">
            <p className="text-xs text-slate-400">Total Items Fetched</p>
            <p className="text-lg font-semibold text-slate-100">{info.totalMedia ?? 0}</p>
          </div>
          <div className="rounded-lg border border-slate-700 bg-panelAlt px-3 py-2">
            <p className="text-xs text-slate-400">Total Chats Indexed</p>
            <p className="text-lg font-semibold text-slate-100">{info.totalChats ?? 0}</p>
          </div>
          <div className="rounded-lg border border-slate-700 bg-panelAlt px-3 py-2">
            <p className="text-xs text-slate-400">In Watchlist</p>
            <p className="text-lg font-semibold text-slate-100">{info.totalWatchlist ?? 0}</p>
          </div>
          <div className="rounded-lg border border-slate-700 bg-panelAlt px-3 py-2">
            <p className="text-xs text-slate-400">In Progress</p>
            <p className="text-lg font-semibold text-slate-100">{info.totalInProgress ?? 0}</p>
          </div>
          <div className="rounded-lg border border-slate-700 bg-panelAlt px-3 py-2">
            <p className="text-xs text-slate-400">Transcoding Failed Items</p>
            <p className="text-lg font-semibold text-rose-300">{info.transcodeFailedItems ?? 0}</p>
          </div>
          <div className="rounded-lg border border-slate-700 bg-panelAlt px-3 py-2">
            <p className="text-xs text-slate-400">Transcoding Failed Attempts</p>
            <p className="text-lg font-semibold text-rose-300">{info.transcodeFailedAttempts ?? 0}</p>
          </div>
        </div>
        <p className="mt-3 inline-flex items-center gap-2 text-xs text-slate-400">
          <ClockIcon className="h-4 w-4" />
          Last transcode failure: {formatDateTime(info.transcodeLastFailedAt)}
        </p>
      </section>

      <section className="panel p-4 text-sm text-slate-300 sm:p-5">
        <h2 className="mb-2 inline-flex items-center gap-2 text-lg font-semibold">
          <ShieldIcon className="h-5 w-5 text-accent" />
          Privacy
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-slate-400">
          <li>No telemetry or analytics.</li>
          <li>No external storage of Telegram data.</li>
          <li>Sessions and sensitive keys are encrypted locally.</li>
        </ul>
      </section>
    </div>
  );
}

export default SettingsPage;
