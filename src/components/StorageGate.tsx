import { useEffect, useState } from "react";
import App from "../App";
import { storageCoordinator, type StorageReview } from "../lib/storage-runtime";

function download(name: string, text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function StorageGate() {
  const desktop = storageCoordinator.isDesktop;
  const [review, setReview] = useState<StorageReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    storageCoordinator
      .initialize()
      .then((result) => {
        if (active) setReview(result);
      })
      .catch((reason) => {
        if (active) setError(String(reason));
      });
    return () => {
      active = false;
    };
  }, []);

  async function perform(action: () => StorageReview | Promise<StorageReview>) {
    setBusy(true);
    setError("");
    try {
      setReview(await action());
    } catch (reason) {
      setError(String(reason));
      setReview(await storageCoordinator.inspect());
    } finally {
      setBusy(false);
    }
  }

  if (review && review.mode !== "review")
    return (
      <div className="flex flex-col w-full h-full">
        {review.mode !== "browser" && (
          <div className="px-4 py-2 bg-blue-50 border-b text-sm flex justify-between gap-3">
            <span>
              {review.mode === "legacy"
                ? "Using legacy browser storage. Original records remain here."
                : "Using the desktop database."}
            </span>
            <button
              disabled={busy}
              className="underline"
              onClick={() => {
                setReview(null);
                void perform(() => storageCoordinator.inspect());
              }}
            >
              Storage & recovery
            </button>
          </div>
        )}
        <div className="flex flex-1 min-h-0">
          <App />
        </div>
      </div>
    );

  return (
    <main className="max-w-2xl mx-auto my-12 px-6 space-y-4" aria-busy={busy}>
      <h1 className="text-2xl font-semibold">
        {desktop ? "Desktop storage & recovery" : "Browser storage & recovery"}
      </h1>
      {!review && !error ? (
        <p>Checking saved records…</p>
      ) : (
        <>
          {desktop && (
            <p>
              Earlier desktop versions saved records in browser storage. The
              desktop database is a separate copy. Choose which records to use
              before continuing.
            </p>
          )}
          {desktop && review && (
            <p>
              Legacy records:{" "}
              <strong>
                {review.legacyReadable === false
                  ? "Unreadable"
                  : review.legacyCount}
              </strong>{" "}
              · Desktop records: <strong>{review.nativeCount}</strong>{" "}
              (including history and audit entries)
            </p>
          )}
          {(error || review?.message) && (
            <p role="alert" className="text-red-700">
              {error || review?.message}
            </p>
          )}
          {desktop && (
            <>
              <p>
                Recovery downloads preserve the original browser values,
                including settings. Migration keeps those values and a verified
                recovery snapshot; it never replaces a populated desktop
                database.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  disabled={busy || !review?.snapshot}
                  className="px-3 py-2 border rounded disabled:opacity-50"
                  onClick={() =>
                    download(
                      "cell-culture-legacy-recovery.json",
                      review!.snapshot!,
                    )
                  }
                >
                  Download legacy recovery
                </button>
                <button
                  disabled={busy || !review?.nativeBackup}
                  className="px-3 py-2 border rounded disabled:opacity-50"
                  onClick={() =>
                    download(
                      "cell-culture-native-backup.json",
                      JSON.stringify(review!.nativeBackup, null, 2),
                    )
                  }
                >
                  Download desktop backup
                </button>
              </div>
            </>
          )}
          <div className="flex flex-wrap gap-3">
            {review?.canMigrate && (
              <button
                disabled={busy}
                className="px-3 py-2 bg-blue-600 text-white rounded disabled:opacity-50"
                onClick={() => void perform(() => storageCoordinator.migrate())}
              >
                Migrate legacy records to desktop
              </button>
            )}
            {review?.nativeBackup &&
              (!review.legacyCount || review.nativeCount > 0) && (
                <button
                  disabled={busy}
                  className="px-3 py-2 border rounded disabled:opacity-50"
                  onClick={() =>
                    void perform(() => storageCoordinator.useNative())
                  }
                >
                  Use desktop records
                </button>
              )}
            {desktop && (
              <button
                disabled={busy || !review?.snapshot}
                className="px-3 py-2 border rounded disabled:opacity-50"
                onClick={() =>
                  void perform(() => storageCoordinator.useLegacy())
                }
              >
                Continue with legacy records
              </button>
            )}
            <button
              disabled={busy}
              className="px-3 py-2 border rounded disabled:opacity-50"
              onClick={() => void perform(() => storageCoordinator.inspect())}
            >
              Check again
            </button>
          </div>
          {desktop && (
            <p className="text-sm text-gray-600">
              If both copies contain records, download both before choosing.
              They are not merged. Your choice is remembered; return through
              Storage & recovery to review it.
            </p>
          )}
          {busy && <p role="status">Checking and preserving records…</p>}
        </>
      )}
    </main>
  );
}
