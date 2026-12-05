"use client";

import { useEffect, useState } from "react";
import { Bell, Download } from "lucide-react";

type InstallPrompt = Event & { prompt(): Promise<{ outcome: "accepted" | "dismissed" }> };

export function useAppInstall() {
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [installed, setInstalled] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const check = () => setInstalled(standalone.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
    const capture = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const complete = () => {
      setInstalled(true);
      setPrompt(undefined);
    };
    check();
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", complete);
    standalone.addEventListener("change", check);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", complete);
      standalone.removeEventListener("change", check);
    };
  }, []);

  async function install() {
    if (!prompt) { setShowHelp(value => !value); return; }
    setPrompt(undefined);
    try {
      const result = await prompt.prompt();
      if (result.outcome === "accepted") setShowHelp(false);
    } catch {
      setShowHelp(true);
    }
  }

  return installed ? null : <div className="device-action">
    <button type="button" className="secondary" onClick={() => void install()}><Download size={16} aria-hidden="true" /> Install app</button>
    {showHelp && <p role="status">On iPhone or iPad, open Share and select Add to Home Screen. On Android or desktop, look for Install app in your browser menu.</p>}
  </div>;
}

async function requestPush<T>(body?: object): Promise<T> {
  const response = await fetch("/api/push", body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
  } : { cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
  return result;
}

export async function currentPushEndpoint() {
  if (!("serviceWorker" in navigator)) return undefined;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager?.getSubscription())?.endpoint;
}

export function DeviceNotifications() {
  const [supported, setSupported] = useState<boolean>();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const available = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupported(available);
    if (!available) return;
    let active = true;
    async function check() {
      try {
        const endpoint = await currentPushEndpoint();
        const status = endpoint && await requestPush<{ enabled: boolean }>({ action: "status", endpoint });
        if (active) setEnabled(!!status && status.enabled && Notification.permission === "granted");
      } catch {
        if (active) setNotice("Could not check notifications on this device.");
      } finally {
        if (active) setBusy(false);
      }
    }
    void check();
    return () => { active = false; };
  }, []);

  async function toggle() {
    setBusy(true);
    setNotice("");
    try {
      if (!enabled && await Notification.requestPermission() !== "granted") {
        setNotice("Allow notifications in this device's browser settings to turn them on.");
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      const active = registration.active ? registration : await navigator.serviceWorker.ready;
      const existing = await active.pushManager.getSubscription();
      if (enabled) {
        if (existing) {
          await requestPush({ action: "disable", endpoint: existing.endpoint });
          await existing.unsubscribe().catch(() => false);
        }
        setEnabled(false);
        return;
      }
      const { publicKey } = await requestPush<{ publicKey: string }>();
      const bytes = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
      if (existing) await existing.unsubscribe();
      const subscription = await active.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
      await requestPush({ ...subscription.toJSON(), action: "enable" });
      setEnabled(true);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not update device notifications.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    setNotice("");
    try {
      const endpoint = await currentPushEndpoint();
      if (!endpoint) {
        setEnabled(false);
        setNotice("Enable device notifications before sending a test.");
        return;
      }
      await requestPush({ action: "test", endpoint });
      setNotice("Test sent. Check this device's notifications.");
    } catch (error) {
      if ((error as { status?: number }).status === 410) setEnabled(false);
      setNotice(error instanceof Error ? error.message : "Could not send the test notification.");
    } finally {
      setBusy(false);
    }
  }

  if (supported === undefined) return null;
  return <div className="device-action">
    {supported ? <button type="button" className="secondary" disabled={busy} onClick={() => void toggle()}>
      <Bell size={16} aria-hidden="true" /> {enabled ? "Turn off device notifications" : "Enable device notifications"}
    </button> : <p>Device notifications require a supported browser. On iPhone or iPad, install MealMeter to your Home Screen first.</p>}
    {enabled && <button type="button" className="secondary" disabled={busy} onClick={() => void sendTest()}>Send test notification</button>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}
