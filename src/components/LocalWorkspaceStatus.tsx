import { useEffect, useRef, useState } from "react";
import { HardDrive, Settings, ShieldCheck, X } from "lucide-react";
import { formatReferenceBytes } from "../utils/annotationPresentation";

let registrationPromise: Promise<ServiceWorkerRegistration> | undefined;

export function LocalWorkspaceStatus({ referenceRevision }: { referenceRevision: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [offlineReady, setOfflineReady] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [offlineError, setOfflineError] = useState(() => !("serviceWorker" in navigator));
  const [storage, setStorage] = useState<{ usage?: number; quota?: number; persisted?: boolean }>({});
  const [storageMessage, setStorageMessage] = useState("");

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    let current = true;
    const cleanups: Array<() => void> = [];
    registrationPromise ??= navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
      updateViaCache: "none",
    });
    void registrationPromise
      .then(async (registration) => {
        const update = () => {
          if (!current) return;
          setOfflineReady(Boolean(registration.active));
          setUpdateReady(Boolean(registration.waiting));
        };
        const watch = () => {
          update();
          if (!registration.installing) return;
          const worker = registration.installing;
          const changed = () => {
            update();
            if (current && worker.state === "redundant" && !registration.active) setOfflineError(true);
          };
          worker.addEventListener("statechange", changed);
          cleanups.push(() => worker.removeEventListener("statechange", changed));
        };
        if (!current) return;
        registration.addEventListener("updatefound", watch);
        cleanups.push(() => registration.removeEventListener("updatefound", watch));
        watch();
        await navigator.serviceWorker.ready;
        update();
      })
      .catch(() => {
        registrationPromise = undefined;
        if (current) setOfflineError(true);
      });
    return () => {
      current = false;
      for (const cleanup of cleanups) cleanup();
    };
  }, []);

  useEffect(() => {
    let current = true;
    if (navigator.storage?.estimate) {
      void Promise.all([navigator.storage.estimate(), navigator.storage.persisted?.() ?? Promise.resolve(false)])
        .then(([estimate, persisted]) => {
          if (current) setStorage({ ...estimate, persisted });
        })
        .catch(() => undefined);
    }
    return () => {
      current = false;
    };
  }, [referenceRevision]);

  const keepDownloads = async () => {
    try {
      const persisted = await navigator.storage.persist();
      setStorage((value) => ({ ...value, persisted }));
      setStorageMessage(
        persisted
          ? "Downloads are protected from automatic storage eviction."
          : "Your browser did not grant persistent storage. You can still use downloaded references.",
      );
    } catch {
      setStorageMessage("Persistent storage is unavailable in this browser.");
    }
  };

  return (
    <>
      <button
        type="button"
        className="relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950"
        aria-label="Workspace settings"
        title="Workspace settings"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <Settings aria-hidden="true" className="size-5" />
        {(updateReady || !online) && (
          <span className="absolute top-1 right-1 size-2 rounded-full bg-brand-500">
            <span className="sr-only">{online ? "App update ready" : "Offline"}</span>
          </span>
        )}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="workspace-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-5 text-sm leading-6 text-slate-600 shadow-xl backdrop:bg-slate-950/35 sm:p-7"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight text-slate-950" id="workspace-title">
            Workspace settings
          </h2>
          <button
            className="icon-button"
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Close settings"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        <p className="mt-2 text-xs font-medium text-slate-500">
          {online ? "Online" : "Offline"} ·{" "}
          {offlineReady
            ? "App saved for offline use"
            : import.meta.env.DEV
              ? "Development preview"
              : offlineError
                ? "Offline setup unavailable"
                : "Preparing offline app"}
        </p>
        {updateReady && (
          <p role="status" className="mt-3 text-brand-700">
            An update is ready. Close all tabs for this site and reopen it to use the new version.
          </p>
        )}
        <h3 className="mt-6 mb-2 flex items-center gap-2 font-semibold text-slate-950">
          <ShieldCheck className="size-[18px] text-emerald-600" aria-hidden="true" /> On-device analysis
        </h3>
        <p>
          Your DNA and results stay in this tab’s memory. Reopen your file after closing or reloading. Only public app
          files, references, and source preferences are saved here.
        </p>
        <h3 className="mt-5 mb-2 flex items-center gap-2 font-semibold text-slate-950">
          <HardDrive className="size-[18px] text-brand-600" aria-hidden="true" /> Browser storage
        </h3>
        <p>
          {storage.usage !== undefined && (
            <>
              {formatReferenceBytes(storage.usage)} used by this site
              {storage.quota ? ` · ${formatReferenceBytes(storage.quota)} browser allowance` : ""}.{" "}
            </>
          )}
          Saved references work offline.
        </p>
        {storage.persisted ? (
          <p className="mt-3 font-medium text-brand-700">Persistent storage enabled</p>
        ) : (
          typeof navigator.storage?.persist === "function" && (
            <button type="button" onClick={() => void keepDownloads()} className="secondary-button mt-4">
              Keep reference downloads
            </button>
          )
        )}
        {storageMessage && (
          <p role="status" className="mt-2">
            {storageMessage}
          </p>
        )}
      </dialog>
    </>
  );
}
