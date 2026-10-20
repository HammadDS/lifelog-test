"use client";

import { Camera, CaretLeft, CaretRight, ImageSquare, X } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { addPhoto, deletePhoto } from "@/app/actions";
import type { Photo } from "@/lib/backend";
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

  return (
    <section
      aria-labelledby={`photos-heading-${day}`}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); void add(e.dataTransfer.files); }}
      className={`rounded-[24px] transition ${dragging ? "ring-2 ring-accent ring-offset-4 ring-offset-surface" : ""}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={`photos-heading-${day}`} className="font-display text-xl font-semibold">
          Photos
        </h2>
        {photos.length > 0 && photos.length + uploading < PER_DAY && (
          <button
            onClick={choose}
            className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium ring-1 ring-line transition hover:bg-raised"
          >
            <Camera size={16} aria-hidden /> Add photos
          </button>
        )}
      </div>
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
          className="mt-4 flex w-full flex-col items-center justify-center gap-2 rounded-[24px] border-2 border-dashed border-line py-10 text-ink-faint transition hover:border-accent/50 hover:text-ink"
        >
          <ImageSquare size={30} aria-hidden />
          <span className="font-medium">Add a photo from this day</span>
          <span className="text-sm">or drop one here</span>
        </button>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((p, i) => (
            <li key={p.id} className="group relative">
              <button onClick={() => setOpen(i)} aria-label={`Open photo ${i + 1}`} className="block w-full overflow-hidden rounded-[24px]">
                {/* eslint-disable-next-line @next/next/no-img-element -- private photo, see on-this-day.tsx */}
                <img src={`/photos/${p.id}`} alt="" loading="lazy" className="aspect-square w-full object-cover transition duration-300 group-hover:scale-[1.03]" />
              </button>
              <button
                aria-label={`Remove photo ${i + 1}`}
                onClick={() => void remove(p.id)}
                className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-stone-950/60 text-white backdrop-blur transition focus:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
              >
                <X size={16} weight="bold" />
              </button>
            </li>
          ))}
          {Array.from({ length: uploading }, (_, i) => (
            <li key={`uploading-${i}`} aria-label="Uploading photo" className="aspect-square rounded-[24px] bg-sunken motion-safe:animate-pulse" />
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {open !== null && photos[open] && (
        <Lightbox photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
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

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`Photo ${index + 1} of ${photos.length}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      onClick={onClose}
      className="fixed inset-0 z-30 flex items-center justify-center bg-stone-950/90 p-4 backdrop-blur-sm md:px-20"
    >
      {/* Private photo, so a plain image rather than next/image (see on-this-day.tsx). */}
      <motion.img
        key={photos[index].id}
        src={`/photos/${photos[index].id}`}
        alt=""
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88dvh] max-w-full rounded-[24px] object-contain"
      />
      <button
        ref={closeButton}
        aria-label="Close"
        onClick={onClose}
        className="absolute right-4 top-4 grid size-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
      >
        <X size={22} />
      </button>
      {many && (
        <>
          <button
            aria-label="Previous photo"
            onClick={(e) => { e.stopPropagation(); step(-1); }}
            className="absolute left-4 grid size-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <CaretLeft size={22} />
          </button>
          <button
            aria-label="Next photo"
            onClick={(e) => { e.stopPropagation(); step(1); }}
            className="absolute right-4 grid size-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <CaretRight size={22} />
          </button>
          <p className="absolute bottom-5 rounded-full bg-white/10 px-3 py-1 text-sm text-white">
            {index + 1} of {photos.length}
          </p>
        </>
      )}
    </motion.div>
  );
}
