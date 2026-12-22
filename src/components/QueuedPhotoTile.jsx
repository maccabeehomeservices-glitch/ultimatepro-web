import { useEffect, useState } from 'react';
import { retryPhoto, removePhoto } from '../lib/photoQueue';

// A job photo kept in this browser and not on the server yet (David 2026-12-22; Android QueuedPhotoTile.kt).
export default function QueuedPhotoTile({ item }) {
  const [src, setSrc] = useState(null);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    const u = URL.createObjectURL(item.blob);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [item.blob]);
  return (
    <div className="relative w-full aspect-square" data-testid="queued-photo">
      {src && <img src={src} alt="" className="w-full h-full object-cover rounded-lg" />}
      {!item.failed ? (
        <div className="absolute inset-0 rounded-lg bg-black/30 flex flex-col items-center justify-center text-white text-[11px]">
          <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
          <span className="mt-1">Uploading</span>
        </div>
      ) : (
        <div className="absolute bottom-0 inset-x-0 rounded-b-lg bg-red-700/90 text-white text-[11px] p-1 text-center">
          <p className="line-clamp-2">Not uploaded: {item.failed}</p>
          {confirm ? (
            <div className="flex justify-center gap-2 mt-0.5">
              <button className="underline min-h-[28px]" onClick={() => removePhoto(item.id)}>Remove it</button>
              <button className="underline min-h-[28px]" onClick={() => setConfirm(false)}>Keep</button>
            </div>
          ) : (
            <div className="flex justify-center gap-2 mt-0.5">
              <button className="underline min-h-[28px]" onClick={() => retryPhoto(item.id)}>Retry</button>
              <button className="underline min-h-[28px]" onClick={() => setConfirm(true)}>Remove</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
