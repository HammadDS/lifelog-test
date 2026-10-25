"use client";

import { CaretLeft, CaretRight, ImageSquare, Plus, X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { addPhoto, deletePhoto } from "@/app/actions";
import type { Photo } from "@/lib/backend";
import { EASE_OUT } from "@/lib/motion";
import { shrink } from "@/lib/resize";

const PER_DAY = 6;

/** The day's photos: add (button or drop), remove, and open full size. */
export default function Photos({ day, initial }: { day: string; initial: Photo[] }) {
  const [photos, setPhotos] = useState(initial);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const add = async (files: FileList | null) => {
    const images = Array.from(files ?? []).filter((f) => f.type.startsWith("image/"));
    const room = PER_DAY - photos.length;
    const chosen = images.slice(0, room);
    setError(images.length > room ? `Six photos a day at most, so only the first ${room} went in.` : null);
    setUploading(chosen.length);
    for (const file of chosen) {
      const form = new FormData();
      form.append("photo", await shrink(file).catch(() => file));
      const result = await addPhoto(day, form);
      if (result.ok) setPhotos((p) => [...p, result.photo]);
      else setError(result.error);
      setUploading((n) => n - 1);
    }
  };

  const remove = async (id: number) => {
    const before = photos;
    setPhotos((p) => p.filter((x) => x.id !== id));
    const result = await deletePhoto(id);
    if (!result.ok) {
      setPhotos(before);
      setError(result.error);
    }
  };

  const choose = () => picker.current?.click();

  const room = photos.length + uploading < PER_DAY;

  return (
    <section
      aria-labelledby={`photos-heading-${day}`}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); void add(e.dataTransfer.files); }}
      className={`rounded-[14px] transition ${dragging ? "ring-2 ring-accent ring-offset-4 ring-offset-surface" : ""}`}
    >
      <h2 id={`photos-heading-${day}`} className="mb-3 text-title-3">
        Photos
      </h2>
      <label htmlFor={`photos-${day}`} className="sr-only">
        Add photos
      </label>
      <input
        id={`photos-${day}`}
        ref={picker}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => { void add(e.target.files); e.target.value = ""; }}
      />

      {photos.length === 0 && uploading === 0 ? (
        <button
          onClick={choose}
          className="flex w-full flex-col items-center justify-center gap-1 rounded-[24px] border-2 border-dashed border-fill-strong py-8 transition-opacity active:opacity-60"
        >
          <ImageSquare size={44} weight="light" className="mb-1 text-ink-faint" aria-hidden />
          <span className="text-headline text-accent">Add a photo from this day</span>
          <span className="text-subhead text-ink-faint">or drop one here</span>
        </button>
      ) : (
        // A Photos-style grid: square thumbnails, 2px apart, the add tile last while there is room.
        <ul className="grid grid-cols-3 gap-0.5">
          {photos.map((p, i) => (
            <li key={p.id} className="group relative">
              <button onClick={() => setOpen(i)} aria-label={`Open photo ${i + 1}`} className="block w-full overflow-hidden rounded-[6px] transition-opacity active:opacity-70">
                {/* eslint-disable-next-line @next/next/no-img-element -- private photo, see on-this-day.tsx */}
                <img src={`/photos/${p.id}`} alt="" loading="lazy" className="aspect-square w-full object-cover" />
              </button>
              <button
                aria-label={`Remove photo ${i + 1}`}
                onClick={() => void remove(p.id)}
                className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/50 text-white backdrop-blur transition focus:opacity-100 active:scale-90 lg:opacity-0 lg:group-hover:opacity-100"
              >
                <X size={14} weight="bold" />
              </button>
            </li>
          ))}
          {Array.from({ length: uploading }, (_, i) => (
            <li key={`uploading-${i}`} aria-label="Uploading photo" className="aspect-square rounded-[6px] bg-sunken motion-safe:animate-pulse" />
          ))}
          {room && (
            <li>
              <button
                onClick={choose}
                aria-label="Add photos"
                className="grid aspect-square w-full place-items-center rounded-[6px] bg-sunken text-accent transition-opacity active:opacity-60"
              >
                <Plus size={28} />
              </button>
            </li>
          )}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-2 text-footnote text-danger">
          {error}
        </p>
      )}
      <AnimatePresence>
        {open !== null && photos[open] && (
          <Lightbox photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
        )}
      </AnimatePresence>
    </section>
  );
}

function Lightbox({
  photos,
  index,
  onIndex,
  onClose,
}: {
  photos: Photo[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const many = photos.length > 1;
  const step = (n: number) => onIndex((index + n + photos.length) % photos.length);

  // Focus moves into the viewer and back to where it was when it closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    return () => before?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (many && e.key === "ArrowRight") onIndex((index + 1) % photos.length);
      if (many && e.key === "ArrowLeft") onIndex((index - 1 + photos.length) % photos.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, many, photos.length, onClose, onIndex]);

  // Full screen on black, like Photos. The glass buttons are fixed white-on-grey: the ground is always black here.
  const glass = "grid size-11 place-items-center rounded-full bg-sys-gray/30 text-white backdrop-blur transition active:scale-90";
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`Photo ${index + 1} of ${photos.length}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } }}
      onClick={onClose}
      className="fixed inset-0 z-30 flex items-center justify-center bg-black"
    >
      {/* Private photo, so a plain image rather than next/image (see on-this-day.tsx). */}
      <motion.img
        key={photos[index].id}
        src={`/photos/${photos[index].id}`}
        alt=""
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[100dvh] max-w-full object-contain"
      />
      <button
        ref={closeButton}
        aria-label="Close"
        onClick={onClose}
        className={`absolute right-4 top-[max(1rem,env(safe-area-inset-top))] ${glass}`}
      >
        <X size={20} weight="bold" />
      </button>
      {many && (
        <>
          <button aria-label="Previous photo" onClick={(e) => { e.stopPropagation(); step(-1); }} className={`absolute left-4 ${glass}`}>
            <CaretLeft size={20} weight="bold" />
          </button>
          <button aria-label="Next photo" onClick={(e) => { e.stopPropagation(); step(1); }} className={`absolute right-4 ${glass}`}>
            <CaretRight size={20} weight="bold" />
          </button>
          <p className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] text-subhead font-semibold text-white tabular-nums">
            {index + 1} of {photos.length}
          </p>
        </>
      )}
    </motion.div>
  );
}
