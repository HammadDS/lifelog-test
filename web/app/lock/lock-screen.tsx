"use client";

import { LockSimple } from "@phosphor-icons/react";
import { motion, useAnimationControls } from "motion/react";
import { useEffect, useRef, useState, useTransition } from "react";
import { SPRING } from "@/lib/motion";
import { resetPasscode, unlock } from "../actions";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

export default function LockScreen({ next }: { next: string }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [password, setPassword] = useState("");
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const shake = useAnimationControls();
  const input = useRef<HTMLInputElement>(null);

  // With a mouse and keyboard, typing just works. On touch screens the keypad is the keyboard,
  // so the phone's own keyboard isn't opened on top of it.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus();
  }, []);

  const submit = (value = pin) => {
    if (value.length < 4) return;
    start(async () => {
      const result = await unlock(value, next); // redirects on success
      if (!result.ok) {
        setError(result.error);
        setPin("");
        if (window.matchMedia("(pointer: fine)").matches) input.current?.focus();
        void shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.4 } });
      }
    });
  };
  const press = (digit: string) => {
    if (pending || pin.length >= 8) return;
    setError(null);
    setPin((p) => p + digit);
  };

  return (
    <div className="flex w-full flex-col items-center">
      <LockSimple size={28} weight="fill" className="text-ink" aria-hidden />
      <h1 className="mt-4 text-title-3">Your journal is locked</h1>
      <p className="mt-1 text-subhead text-ink-soft">Enter your passcode.</p>

      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="mt-6 flex w-full flex-col items-center">
        <label htmlFor="pin" className="sr-only">
          Passcode
        </label>
        {/* A real input, so typing and password managers work; the dots and keypad are a view of it. */}
        <input
          id="pin"
          ref={input}
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          value={pin}
          maxLength={8}
          onChange={(e) => { setError(null); setPin(e.target.value.replace(/\D/g, "").slice(0, 8)); }}
          className="peer sr-only"
        />
        <motion.div animate={shake} className="flex h-7 items-center gap-5 rounded-full px-3 peer-focus-visible:ring-2 peer-focus-visible:ring-accent" aria-hidden>
          {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
            <span key={i} className={`size-[13px] rounded-full border border-ink transition-colors ${i < pin.length ? "bg-ink" : ""}`} />
          ))}
        </motion.div>
        <p role="alert" className="mt-2 h-5 text-footnote text-danger">
          {error}
        </p>

        <div className="mt-6 grid grid-cols-3 gap-x-6 gap-y-4">
          {KEYS.map((k) => (
            <Key key={k} onClick={() => press(k)} letters={LETTERS[k]}>
              {k}
            </Key>
          ))}
          <button
            type="submit"
            onMouseDown={keepFocus}
            disabled={pin.length < 4 || pending}
            className="grid size-19 place-items-center rounded-full bg-accent text-headline text-accent-ink transition-opacity active:opacity-80 disabled:opacity-30"
          >
            {pending ? "..." : "Unlock"}
          </button>
          <Key onClick={() => press("0")}>0</Key>
          <button
            type="button"
            aria-label="Delete last digit"
            onMouseDown={keepFocus}
            onClick={() => setPin((p) => p.slice(0, -1))}
            className="btn btn-plain size-19 place-self-center"
          >
            Delete
          </button>
        </div>
      </form>

      <div className="mt-8 flex w-full justify-center">
        {forgot ? (
          <motion.form
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRING}
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => { const r = await resetPasscode(password, next); if (!r.ok) setForgotError(r.error); });
            }}
            className="card w-full max-w-xs p-5"
          >
            <label htmlFor="account-password" className="text-headline">
              Your account password
            </label>
            <p className="mt-1 text-footnote text-ink-soft">It removes the passcode. You can set a new one in Settings.</p>
            <input
              id="account-password"
              type="password"
              autoComplete="current-password"
              value={password}
              maxLength={128}
              enterKeyHint="done"
              onChange={(e) => setPassword(e.target.value)}
              className="field mt-3 transition-shadow focus:ring-2 focus:ring-accent"
            />
            {forgotError && (
              <p role="alert" className="mt-2 text-footnote text-danger">
                {forgotError}
              </p>
            )}
            <div className="mt-4 flex flex-col gap-1">
              <button type="submit" disabled={!password || pending} className="btn btn-filled btn-sm">
                Remove passcode
              </button>
              <button type="button" onClick={() => setForgot(false)} className="btn btn-plain btn-sm">
                Cancel
              </button>
            </div>
          </motion.form>
        ) : (
          <button onClick={() => setForgot(true)} className="btn btn-plain btn-sm">
            Forgot your passcode?
          </button>
        )}
      </div>
    </div>
  );
}

// Keypad taps leave focus in the passcode field, so you can mix tapping and typing.
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

// The letters under each digit, as on the iPhone keypad. Decoration only: screen readers hear the digit.
const LETTERS: Record<string, string> = { "2": "ABC", "3": "DEF", "4": "GHI", "5": "JKL", "6": "MNO", "7": "PQRS", "8": "TUV", "9": "WXYZ" };

function Key({ onClick, letters, children }: { onClick: () => void; letters?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onMouseDown={keepFocus}
      onClick={onClick}
      className="flex size-19 flex-col items-center justify-center rounded-full bg-sunken transition-colors duration-300 active:bg-fill-strong active:duration-0"
    >
      <span className="text-title-1 font-normal leading-none">{children}</span>
      {/* Always there, so 1 and 0 sit on the same line as the digits with letters. */}
      <span aria-hidden className={`mt-0.5 text-caption-2 font-semibold tracking-widest ${letters ? "" : "invisible"}`}>
        {letters ?? "-"}
      </span>
    </button>
  );
}
