"use client";

import { useEffect, useState } from "react";
import { Bell, Download } from "lucide-react";

type InstallPrompt = Event & { prompt(): Promise<{ outcome: "accepted" | "dismissed" }> };
type InstallWindow = Window & { mealMeterInstallPrompt?: InstallPrompt };
type AppNavigator = Navigator & {
  standalone?: boolean;
  install?: () => Promise<unknown>;
  getInstalledRelatedApps?: () => Promise<{ platform: string }[]>;
};
const installedKey = "mealmeter-app-installed";
const appleMobile = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standaloneApp = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as AppNavigator).standalone === true;

function storedInstallation() {
  try { return localStorage.getItem(installedKey) === "yes"; } catch { return false; }
}

function storeInstallation(installed: boolean) {
  try {
    if (installed) localStorage.setItem(installedKey, "yes");
    else localStorage.removeItem(installedKey);
  } catch {
    // The install state still works for the current tab if storage is blocked.
  }
}

function installInstructions() {
  const agent = navigator.userAgent;
  if (/WhatsApp|Instagram|FBAN|FBAV|; wv\)/i.test(agent)) {
    return appleMobile()
      ? "Open this link in Safari, then use Share → Add to Home Screen. Turn on Open as Web App if shown."
      : "Open this link in Chrome using the menu in your current app. In Chrome, tap ⋮ → Add to Home screen → Install.";
  }
  if (appleMobile()) return "In Safari, tap Share → Add to Home Screen. Turn on Open as Web App if shown, then tap Add.";
  if (/Android/i.test(agent)) return "In Chrome, tap ⋮ → Add to Home screen, then choose Install if offered. If the option is missing, open this link in a regular Chrome tab.";
  return "In Chrome or Edge, use the install icon in the address bar or look for Install MealMeter in the browser menu.";
}

export function useAppInstall() {
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [webInstall, setWebInstall] = useState(false);
  const [installed, setInstalled] = useState<boolean>();
  const [showHelp, setShowHelp] = useState(false);

  function complete() {
    storeInstallation(true);
    setInstalled(true);
    setPrompt(undefined);
    setShowHelp(false);
  }

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    let active = true;
    const check = () => {
      if (standaloneApp() || storedInstallation()) {
        setInstalled(true);
        return;
      }
      const detect = (navigator as AppNavigator).getInstalledRelatedApps?.();
      if (!detect) { setInstalled(false); return; }
      void detect.then(apps => {
        if (!active) return;
        if (apps.some(app => app.platform === "webapp")) complete();
        else setInstalled(standaloneApp() || storedInstallation());
      }).catch(() => { if (active) setInstalled(standaloneApp() || storedInstallation()); });
    };
    const capture = () => {
      const event = (window as InstallWindow).mealMeterInstallPrompt;
      if (!event || standaloneApp()) return;
      // A new browser offer can also mean the app was uninstalled.
      storeInstallation(false);
      setPrompt(event);
      setInstalled(false);
    };
    const sync = (event: StorageEvent) => { if (event.key === installedKey) check(); };
    const refreshWorker = () => {
      if (document.visibilityState === "visible" && "serviceWorker" in navigator) {
        void navigator.serviceWorker.getRegistration().then(registration => registration?.update()).catch(() => {});
      }
    };
    check();
    capture();
    setWebInstall(typeof (navigator as AppNavigator).install === "function");
    window.addEventListener("mealmeterinstallready", capture);
    window.addEventListener("appinstalled", complete);
    window.addEventListener("storage", sync);
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", refreshWorker);
    standalone.addEventListener("change", check);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    return () => {
      active = false;
      window.removeEventListener("mealmeterinstallready", capture);
      window.removeEventListener("appinstalled", complete);
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", refreshWorker);
      standalone.removeEventListener("change", check);
    };
  }, []);

  async function install() {
    try {
      if (prompt) {
        delete (window as InstallWindow).mealMeterInstallPrompt;
        setPrompt(undefined);
        const result = await prompt.prompt();
        if (result.outcome === "accepted") complete();
        else setShowHelp(true);
      } else if (webInstall) {
        await (navigator as AppNavigator).install?.();
        complete();
      } else {
        setShowHelp(value => !value);
      }
    } catch {
      setShowHelp(true);
    }
  }

  return installed !== false ? null : <div className="device-action">
    <button type="button" className="secondary" onClick={() => void install()}>
      <Download size={16} aria-hidden="true" /> {prompt || webInstall ? "Install app" : "How to install MealMeter"}
    </button>
    {showHelp && <p role="status">{installInstructions()}</p>}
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

type PushSetup = { manager: PushManager; key: Uint8Array<ArrayBuffer>; subscription: PushSubscription | null };

export function DeviceNotifications({ onHome = false }: { onHome?: boolean }) {
  const [support, setSupport] = useState<"ready" | "install-first" | "unsupported">();
  const [setup, setSetup] = useState<PushSetup>();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (appleMobile() && !standaloneApp()) {
      setSupport("install-first");
      return;
    }
    const available = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupport(available ? "ready" : "unsupported");
    if (!available) return;
    let active = true;
    async function check() {
      try {
        const [registration, { publicKey }] = await Promise.all([
          navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }),
          requestPush<{ publicKey: string }>()
        ]);
        const worker = registration.active ? registration : await navigator.serviceWorker.ready;
        const subscription = await worker.pushManager.getSubscription();
        const status = subscription && await requestPush<{ enabled: boolean }>({ action: "status", endpoint: subscription.endpoint });
        const key = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
        if (active) {
          setSetup({ manager: worker.pushManager, key, subscription });
          setEnabled(!!status?.enabled && Notification.permission === "granted");
        }
      } catch {
        if (active) setNotice("Could not check notifications on this device.");
      } finally {
        if (active) setBusy(false);
      }
    }
    void check();
    return () => { active = false; };
  }, [attempt]);

  async function toggle() {
    setBusy(true);
    setNotice("");
    if (!setup) {
      setAttempt(value => value + 1);
      return;
    }
    try {
      if (!enabled && Notification.permission === "denied") {
        setNotice("Allow notifications in this device's browser settings to turn them on.");
        return;
      }
      const { manager, key, subscription } = setup;
      if (enabled) {
        if (subscription) {
          await requestPush({ action: "disable", endpoint: subscription.endpoint });
          const removed = await subscription.unsubscribe().catch(() => false);
          if (removed) setSetup({ ...setup, subscription: null });
        }
        setEnabled(false);
        return;
      }
      // Safari can require the subscription call to run directly inside the tap.
      const device = subscription ?? await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      await requestPush({ ...device.toJSON(), action: "enable" });
      setSetup({ ...setup, subscription: device });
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
      if ((error as { status?: number }).status === 410) {
        setEnabled(false);
        if (setup?.subscription) {
          await setup.subscription.unsubscribe().catch(() => false);
          setSetup({ ...setup, subscription: null });
        }
      }
      setNotice(error instanceof Error ? error.message : "Could not send the test notification.");
    } finally {
      setBusy(false);
    }
  }

  if (!support || (onHome && (busy || enabled))) return null;
  return <div className="device-action">
    {support === "ready" ? <button type="button" className="secondary" disabled={busy} onClick={() => void toggle()}>
      <Bell size={16} aria-hidden="true" /> {enabled ? "Turn off device notifications" : "Enable device notifications"}
    </button> : <p>{support === "install-first"
      ? "To get iPhone or iPad alerts, add MealMeter to your Home Screen, then open it from the app icon."
      : "This browser cannot receive device notifications."}</p>}
    {enabled && <button type="button" className="secondary" disabled={busy} onClick={() => void sendTest()}>Send test notification</button>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}
