"use client";

import { Backspace, LockSimple } from "@phosphor-icons/react";
import { motion, useAnimationControls } from "motion/react";
import { useEffect, useRef, useState, useTransition } from "react";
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
    <div className="mt-12 flex w-full flex-col items-center">
      <span className="grid size-14 place-items-center rounded-full bg-accent-soft text-accent-soft-ink">
        <LockSimple size={26} weight="fill" aria-hidden />
      </span>
      <h1 className="mt-5 font-display text-2xl font-semibold tracking-tight">Your journal is locked</h1>
      <p className="mt-1 text-ink-soft">Enter your passcode.</p>

      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="mt-8 flex w-full flex-col items-center">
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
        <motion.div animate={shake} className="flex h-6 items-center gap-3 rounded-full px-3 peer-focus-visible:ring-2 peer-focus-visible:ring-accent" aria-hidden>
          {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
            <span key={i} className={`size-3.5 rounded-full transition ${i < pin.length ? "scale-110 bg-accent" : "bg-sunken ring-1 ring-line"}`} />
          ))}
        </motion.div>
        <p role="alert" className="mt-3 h-5 text-sm font-medium text-red-700 dark:text-red-400">
          {error}
        </p>

        <div className="mt-4 grid grid-cols-3 gap-3">
          {KEYS.map((k) => (
            <Key key={k} onClick={() => press(k)}>
              {k}
            </Key>
          ))}
          <button
            type="submit"
            onMouseDown={keepFocus}
            disabled={pin.length < 4 || pending}
            className="grid size-18 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-ink transition active:scale-95 disabled:opacity-30"
          >
            {pending ? "..." : "Unlock"}
          </button>
          <Key onClick={() => press("0")}>0</Key>
          <button
            type="button"
            aria-label="Delete last digit"
            onMouseDown={keepFocus}
            onClick={() => setPin((p) => p.slice(0, -1))}
            className="grid size-18 place-items-center rounded-full text-ink-soft transition hover:bg-sunken active:scale-95"
          >
            <Backspace size={24} />
          </button>
        </div>
      </form>

      <div className="mt-10 text-center">
        {forgot ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => { const r = await resetPasscode(password, next); if (!r.ok) setForgotError(r.error); });
            }}
            className="w-72 rounded-[24px] bg-sunken p-5 text-left"
          >
            <label htmlFor="account-password" className="text-sm font-medium">
              Your account password
            </label>
            <p className="mt-1 text-sm text-ink-soft">It removes the passcode. You can set a new one in Settings.</p>
            <input
              id="account-password"
              type="password"
              autoComplete="current-password"
              value={password}
              maxLength={128}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-3 w-full rounded-full bg-raised px-4 py-2.5 ring-1 ring-line outline-none focus:ring-2 focus:ring-accent"
            />
            {forgotError && (
              <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
                {forgotError}
              </p>
            )}
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={!password || pending} className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink disabled:opacity-50">
                Remove passcode
              </button>
              <button type="button" onClick={() => setForgot(false)} className="rounded-full px-4 py-2 text-sm font-medium hover:bg-raised">
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button onClick={() => setForgot(true)} className="text-sm font-medium text-ink-faint underline-offset-4 hover:text-ink hover:underline">
            Forgot your passcode?
          </button>
        )}
      </div>
    </div>
  );
}

// Keypad taps leave focus in the passcode field, so you can mix tapping and typing.
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

function Key({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onMouseDown={keepFocus}
      onClick={onClick}
      className="grid size-18 place-items-center rounded-full bg-raised font-display text-2xl font-medium ring-1 ring-line transition hover:bg-sunken active:scale-95"
    >
      {children}
    </button>
  );
}
