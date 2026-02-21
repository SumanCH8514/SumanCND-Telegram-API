import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getAuthStatus, getScanStatus, getSettings, login, saveTmdbApiKey, startScan } from "../lib/api";

function SettingsPage() {
  const queryClient = useQueryClient();
  const [apiId, setApiId] = useState("");
  const [apiHash, setApiHash] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [password, setPassword] = useState("");
  const [tmdbKey, setTmdbKey] = useState("");
  const [loginPhase, setLoginPhase] = useState("start");
  const [statusText, setStatusText] = useState("");

  const authQuery = useQuery({ queryKey: ["auth", "status"], queryFn: getAuthStatus, refetchInterval: 10_000 });
  const settingsQuery = useQuery({ queryKey: ["settings"], queryFn: getSettings, refetchInterval: 10_000 });
  const scanQuery = useQuery({ queryKey: ["scan", "status"], queryFn: getScanStatus, refetchInterval: 4_000 });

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

  const tmdbMutation = useMutation({
    mutationFn: saveTmdbApiKey,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      setTmdbKey("");
      setStatusText("TMDB key saved securely.");
    }
  });

  useEffect(() => {
    if (authQuery.data?.authenticated) {
      setLoginPhase("done");
    }
  }, [authQuery.data]);

  return (
    <div className="space-y-5">
      <section className="panel space-y-4 p-5">
        <h2 className="text-lg font-semibold">Telegram Authentication</h2>

        {loginPhase === "start" ? (
          <div className="grid gap-3 md:grid-cols-3">
            <input className="input" placeholder="API ID" value={apiId} onChange={(e) => setApiId(e.target.value)} />
            <input className="input" placeholder="API Hash" value={apiHash} onChange={(e) => setApiHash(e.target.value)} />
            <input className="input" placeholder="Phone Number (+1...)" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} />
            <button
              className="button md:col-span-3"
              onClick={() => loginMutation.mutate({ action: "start", apiId, apiHash, phoneNumber })}
            >
              Send OTP
            </button>
          </div>
        ) : null}

        {loginPhase === "verify" ? (
          <div className="grid gap-3 md:grid-cols-[1fr_auto]">
            <input className="input" placeholder="OTP code" value={phoneCode} onChange={(e) => setPhoneCode(e.target.value)} />
            <button className="button" onClick={() => loginMutation.mutate({ action: "verify", phoneCode })}>
              Verify
            </button>
          </div>
        ) : null}

        {loginPhase === "password" ? (
          <div className="grid gap-3 md:grid-cols-[1fr_auto]">
            <input className="input" type="password" placeholder="2FA password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button className="button" onClick={() => loginMutation.mutate({ action: "password", password })}>
              Submit Password
            </button>
          </div>
        ) : null}

        <div className="text-sm text-slate-300">
          Authenticated: <span className="font-semibold">{authQuery.data?.authenticated ? "Yes" : "No"}</span>
        </div>
        {statusText ? <p className="text-sm text-accentWarm">{statusText}</p> : null}
      </section>

      <section className="panel space-y-4 p-5">
        <h2 className="text-lg font-semibold">TMDB</h2>
        <div className="grid gap-3 md:grid-cols-[1fr_auto]">
          <input
            className="input"
            type="password"
            placeholder="TMDB API Key"
            value={tmdbKey}
            onChange={(e) => setTmdbKey(e.target.value)}
          />
          <button className="button" onClick={() => tmdbMutation.mutate(tmdbKey)}>
            Save Key
          </button>
        </div>
        <p className="text-sm text-slate-400">Configured: {settingsQuery.data?.tmdbConfigured ? "Yes" : "No"}</p>
      </section>

      <section className="panel space-y-4 p-5">
        <h2 className="text-lg font-semibold">Scanner</h2>
        <button className="button" onClick={() => scanMutation.mutate()} disabled={scanQuery.data?.running}>
          {scanQuery.data?.running ? "Scanning..." : "Start Full Scan"}
        </button>
        <div className="grid gap-2 text-sm text-slate-300 md:grid-cols-2">
          <span>Running: {scanQuery.data?.running ? "Yes" : "No"}</span>
          <span>Chats Processed: {scanQuery.data?.processedChats || 0}</span>
          <span>Media Processed: {scanQuery.data?.processedMedia || 0}</span>
          <span>Error: {scanQuery.data?.error || "None"}</span>
        </div>
      </section>

      <section className="panel p-5 text-sm text-slate-300">
        <h2 className="mb-2 text-lg font-semibold">Privacy</h2>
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
