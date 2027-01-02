// The Photos tab of the cover picker. A picked photo is fetched once and saved on this device like an
// uploaded picture, so it works offline, syncs, and no longer depends on the photo host.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Spinner, cn, toast } from "@dovli/ui";
import { saveFile } from "@/lib/files";
import { COVER_PHOTOS, PHOTO_GROUPS, photoUrl, type CoverPhoto } from "./photoCatalogue";

const watchOnline = (changed: () => void) => {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
};

/** `onPick` gets the cover value to store on the page ("file:<id>"). */
export function CoverPhotos({ onPick }: { onPick: (cover: string) => void }) {
  const online = useSyncExternalStore(watchOnline, () => navigator.onLine, () => true);
  const [group, setGroup] = useState<CoverPhoto["group"]>(PHOTO_GROUPS[0].id);
  const [saving, setSaving] = useState<number | null>(null);
  const request = useRef<AbortController | null>(null);
  // Closing the picker drops a photo still on its way, so it can't replace a later choice.
  useEffect(() => () => request.current?.abort(), []);

  const pick = async (photo: CoverPhoto) => {
    const { signal } = (request.current = new AbortController());
    setSaving(photo.id);
    try {
      const res = await fetch(photoUrl(photo, 1920, 640), { signal });
      if (!res.ok) throw new Error();
      const url = await saveFile(await res.blob(), `Photo by ${photo.author}.jpg`);
      if (!signal.aborted) onPick(`file:${url.replace("dovli-file://", "")}`);
    } catch {
      if (!signal.aborted) toast("Couldn't get that photo. Check your connection and try again.", { tone: "danger" });
    } finally {
      setSaving(null);
    }
  };

  if (!online)
    return (
      <p role="status" className="m-0 px-2 py-8 text-center text-sm text-ink-2">
        You're offline. Photos need a connection; designs, uploads and links still work.
      </p>
    );

  return (
    <>
      <div role="group" aria-label="Kind of photo" className="mb-2 flex flex-wrap gap-1">
        {PHOTO_GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={group === g.id}
            onClick={() => setGroup(g.id)}
            className={cn("h-7 rounded-full px-2.5 text-xs transition-colors", group === g.id ? "bg-active font-semibold text-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}
          >
            {g.label}
          </button>
        ))}
      </div>
      <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
        {COVER_PHOTOS.filter((p) => p.group === group).map((p) => (
          <li key={p.id} className="min-w-0">
            <button
              type="button"
              aria-label={`${p.alt}, by ${p.author}`}
              aria-busy={saving === p.id}
              disabled={saving !== null}
              onClick={() => void pick(p)}
              className="relative block aspect-[2/1] w-full overflow-hidden rounded-md bg-well shadow-[inset_0_0_0_1px_rgba(0,0,0,0.06)] transition-transform hover:scale-[1.02] disabled:hover:scale-100"
            >
              <img src={photoUrl(p, 320, 160)} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />
              {saving === p.id && (
                <span className="absolute inset-0 grid place-items-center bg-black/35">
                  <Spinner />
                </span>
              )}
            </button>
            <a href={p.source} target="_blank" rel="noreferrer" className="block truncate px-0.5 pt-0.5 text-xs text-ink-3 no-underline hover:text-ink hover:underline">
              {p.author}
            </a>
          </li>
        ))}
      </ul>
      <p className="m-0 pt-2 text-xs text-ink-3">Photos from Unsplash, through Lorem Picsum.</p>
    </>
  );
}
