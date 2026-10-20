"use client";

import { Brain, Check, Desktop, DeviceMobile, DownloadSimple, Globe, LockSimple, Moon, SignOut, Sun, WarningCircle } from "@phosphor-icons/react";
import Link from "next/link";
import { motion } from "motion/react";
import { useActionState, useState, useSyncExternalStore, useTransition } from "react";
import type { Device, Me } from "@/lib/backend";
import { changePassword, endDevice, signOut, signOutEverywhere, type FormState } from "../../auth-actions";
import { FormMessage, PasswordField, Submit } from "@/components/form";
import { deleteAccount, disablePin, lockNow, saveSettings, setPin } from "../../actions";

// The zone list differs slightly between Node and browsers, so it is only read in the browser.
const noop = () => () => {};
let zones: string[] | null = null;
const browserZones = () => (zones ??= Intl.supportedValuesOf("timeZone")); // same array every call, as React requires
const serverZones = () => null;
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function Settings({ me, devices }: { me: Me | null; devices: Device[] }) {
  return (
    <div className="divide-y divide-line">
      <Profile me={me} />
      <Appearance />
      <Account me={me} />
      <Devices devices={devices} />
      <Checkins enabled={me?.checkins_enabled ?? true} />
      <Passcode enabled={me?.pin_enabled ?? false} hasAccount={me !== null} />
      <Data hasAccount={me !== null} />
      <Danger hasAccount={me !== null} />
    </div>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="py-8 first:pt-0">
      <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
      {description && <p className="mt-1 max-w-[60ch] text-ink-soft">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Profile({ me }: { me: Me | null }) {
  const [name, setName] = useState(me?.name ?? "");
  const [timezone, setTimezone] = useState(me?.timezone ?? "UTC");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const zones = useSyncExternalStore(noop, browserZones, serverZones);
  const device = useSyncExternalStore(noop, deviceZone, () => null);

  const save = () =>
    start(async () => {
      const result = await saveSettings({ name, timezone });
      setStatus(result.ok ? { ok: true, text: "Saved" } : { ok: false, text: result.error });
    });

  return (
    <Section title="About you">
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-6">
        <div className="flex flex-col gap-2">
          <label htmlFor="name" className="text-sm font-medium">
            What should Lifelog call you?
          </label>
          <input
            id="name"
            value={name}
            maxLength={60}
            autoComplete="given-name"
            onChange={(e) => { setName(e.target.value); setStatus(null); }}
            className="rounded-full bg-raised px-4 py-3 text-[15px] ring-1 ring-line outline-none transition focus:ring-2 focus:ring-accent"
          />
          <p className="text-sm text-ink-faint">Lifelog uses it now and then. Leave it empty if you prefer.</p>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="timezone" className="text-sm font-medium">
            Time zone
          </label>
          <select
            id="timezone"
            value={timezone}
            onChange={(e) => { setTimezone(e.target.value); setStatus(null); }}
            className="rounded-full bg-raised px-4 py-3 text-[15px] ring-1 ring-line outline-none transition focus:ring-2 focus:ring-accent"
          >
            {(zones ?? [timezone]).includes(timezone) ? null : <option value={timezone}>{timezone}</option>}
            {(zones ?? [timezone]).map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll("_", " ")}
              </option>
            ))}
          </select>
          <p className="text-sm text-ink-faint">
            So Lifelog knows when your Saturday is.
            {device && device !== timezone && (
              <>
                {" "}
                <button
                  type="button"
                  onClick={() => { setTimezone(device); setStatus(null); }}
                  className="inline-flex items-center gap-1 font-medium text-accent underline-offset-4 hover:underline"
                >
                  <Globe size={14} aria-hidden /> Use this device&apos;s zone ({device.replaceAll("_", " ")})
                </button>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={pending}
            className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition active:scale-[0.98] disabled:opacity-60"
          >
            Save changes
          </button>
          {status && (
            <motion.p
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              role={status.ok ? "status" : "alert"}
              className={`inline-flex items-center gap-1.5 text-sm font-medium ${status.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}
            >
              {status.ok ? <Check size={16} weight="bold" aria-hidden /> : <WarningCircle size={16} aria-hidden />}
              {status.text}
            </motion.p>
          )}
        </div>
      </form>
    </Section>
  );
}

const themes = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Desktop },
] as const;

// <html data-theme> is the source of truth (no attribute means System); app/layout.tsx restores it on load.
const watchTheme = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
};
const currentTheme = () => document.documentElement.dataset.theme ?? "system";
const chooseTheme = (value: string) => {
  if (value === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = value;
  try {
    localStorage.setItem("theme", value);
  } catch {} // storage can be off (private windows); the choice still holds until the page reloads
};

function Appearance() {
  const theme = useSyncExternalStore(watchTheme, currentTheme, () => null);

  return (
    <Section title="Appearance" description="System follows your device's light or dark setting.">
      <fieldset>
        <legend className="sr-only">Theme</legend>
        <div className="inline-flex gap-1 rounded-full bg-sunken p-1 ring-1 ring-line">
          {themes.map(({ value, label, Icon }) => (
            <label
              key={value}
              className="flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-ink-soft transition hover:text-ink has-checked:bg-raised has-checked:text-ink has-checked:shadow-sm has-checked:ring-1 has-checked:ring-line has-focus-visible:outline-2 has-focus-visible:outline-accent"
            >
              <input type="radio" name="theme" value={value} checked={theme === value} onChange={() => chooseTheme(value)} className="sr-only" />
              <Icon size={16} weight={theme === value ? "fill" : "regular"} aria-hidden /> {label}
            </label>
          ))}
        </div>
      </fieldset>
    </Section>
  );
}

function Account({ me }: { me: Me | null }) {
  const [state, action] = useActionState<FormState, FormData>(changePassword, null);
  const [open, setOpen] = useState(false);
  return (
    <Section title="Account">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-medium">{me?.email}</p>
        {me && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              me.email_verified ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200" : "bg-sunken text-ink-soft"
            }`}
          >
            {me.email_verified ? "Confirmed" : "Not confirmed yet"}
          </span>
        )}
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="rounded-full px-5 py-2.5 text-sm font-semibold ring-1 ring-line hover:bg-raised">
          Change password
        </button>
        <form action={signOut}>
          <button className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-ink-soft hover:bg-sunken hover:text-ink">
            <SignOut size={16} aria-hidden /> Sign out
          </button>
        </form>
        <Link href="/memory" className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-ink-soft hover:bg-sunken hover:text-ink lg:hidden">
          <Brain size={16} aria-hidden /> What Lifelog remembers
        </Link>
      </div>
      {open && (
        <form action={action} className="mt-5 flex max-w-sm flex-col gap-4">
          <PasswordField label="Current password" name="current" autoComplete="current-password" required />
          <PasswordField label="New password" name="new" autoComplete="new-password" required minLength={10} hint="At least 10 characters." />
          <PasswordField label="Type the new one again" name="confirm" autoComplete="new-password" required minLength={10} />
          <FormMessage state={state} />
          <Submit pendingText="Saving...">Save new password</Submit>
        </form>
      )}
    </Section>
  );
}

function deviceName(ua: string) {
  const os = /iPhone|iPad/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Mac OS/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return browser ? `${browser} on ${os}` : os;
}

function Devices({ devices }: { devices: Device[] }) {
  const [state, setState] = useState<FormState>(null);
  const [pending, start] = useTransition();
  return (
    <Section title="Signed-in devices" description="Sign out anywhere you don't recognise. Changing your password signs out all the others too.">
      <ul className="divide-y divide-line rounded-[24px] bg-raised ring-1 ring-line">
        {devices.map((d) => {
          const Icon = /iPhone|Android/.test(d.user_agent) ? DeviceMobile : Desktop;
          return (
            <li key={d.id} className="flex items-center gap-3 px-4 py-3">
              <Icon size={22} className="shrink-0 text-ink-faint" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {deviceName(d.user_agent)}
                  {d.current && <span className="ml-2 text-xs font-medium text-accent">This device</span>}
                </p>
                <p className="text-sm text-ink-faint">
                  Last active {new Date(d.last_used_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  {d.ip ? `, ${d.ip}` : ""}
                </p>
              </div>
              {!d.current && (
                <button
                  onClick={() => start(async () => setState(await endDevice(d.id)))}
                  disabled={pending}
                  className="rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-line hover:bg-sunken disabled:opacity-60"
                >
                  Sign out
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-3">
        <FormMessage state={state} />
      </div>
      <form action={signOutEverywhere} className="mt-3">
        <button className="text-sm font-semibold text-red-700 hover:underline dark:text-red-400">Sign out of every device</button>
      </form>
    </Section>
  );
}

function Checkins({ enabled: initial }: { enabled: boolean }) {
  const [enabled, setEnabled] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  const toggle = () => {
    const next = !enabled;
    setEnabled(next); // flip right away; put it back if saving fails
    start(async () => {
      const result = await saveSettings({ checkins_enabled: next });
      if (!result.ok) {
        setEnabled(!next);
        setError(result.error);
      } else setError(null);
    });
  };

  return (
    <Section
      title="Check-ins"
      description="Now and then Lifelog can start the conversation, to ask how something went. Never more than three times a week, and only with a reason."
    >
      <div className="flex items-center justify-between gap-4 rounded-[24px] bg-raised p-4 ring-1 ring-line">
        <span id="checkins-label" className="font-medium">
          Let Lifelog check in
        </span>
        <button
          role="switch"
          aria-checked={enabled}
          aria-labelledby="checkins-label"
          onClick={toggle}
          className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors ${
            enabled ? "justify-end bg-accent" : "justify-start bg-sunken ring-1 ring-line"
          }`}
        >
          <motion.span
            layout
            transition={{ type: "spring", stiffness: 500, damping: 32 }}
            className={`size-6 rounded-full shadow-sm ${enabled ? "bg-accent-ink" : "bg-ink-faint"}`}
          />
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </Section>
  );
}

type PinMode = "set" | "change" | "off" | null;

function Passcode({ enabled, hasAccount }: { enabled: boolean; hasAccount: boolean }) {
  const [mode, setMode] = useState<PinMode>(null);
  const [current, setCurrent] = useState("");
  const [pin, setPinValue] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const open = (m: PinMode) => {
    setMode(m);
    setCurrent("");
    setPinValue("");
    setConfirm("");
    setStatus(null);
  };
  const submit = () =>
    start(async () => {
      if (mode !== "off" && !/^\d{4,8}$/.test(pin)) return setStatus({ ok: false, text: "Passcodes are 4 to 8 digits." });
      if (mode !== "off" && pin !== confirm) return setStatus({ ok: false, text: "The two passcodes don't match." });
      const result =
        mode === "off" ? await disablePin(current) : await setPin(pin, mode === "change" ? current : undefined);
      if (!result.ok) return setStatus({ ok: false, text: result.error });
      setStatus({ ok: true, text: mode === "off" ? "Passcode turned off" : "Passcode saved" });
      setMode(null);
    });

  if (!hasAccount) return null;

  return (
    <Section
      title="Passcode"
      description="Lock the journal behind a 4 to 8 digit passcode. It locks again when you close the browser."
    >
      {mode ? (
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="max-w-sm space-y-4">
          {mode !== "set" && <PinField id="pin-current" label="Current passcode" value={current} onChange={setCurrent} />}
          {mode !== "off" && (
            <>
              <PinField id="pin-new" label={mode === "change" ? "New passcode" : "Passcode"} value={pin} onChange={setPinValue} />
              <PinField id="pin-confirm" label="Type it again" value={confirm} onChange={setConfirm} />
            </>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={pending}
              className={`rounded-full px-5 py-2.5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-60 ${
                mode === "off" ? "bg-red-700 text-white dark:bg-red-500 dark:text-stone-950" : "bg-accent text-accent-ink"
              }`}
            >
              {mode === "off" ? "Turn off passcode" : "Save passcode"}
            </button>
            <button type="button" onClick={() => open(null)} className="rounded-full px-5 py-2.5 text-sm font-medium hover:bg-sunken">
              Cancel
            </button>
          </div>
        </form>
      ) : enabled ? (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => start(() => lockNow())}
            className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition active:scale-[0.98]"
          >
            <LockSimple size={16} weight="fill" aria-hidden /> Lock now
          </button>
          <button onClick={() => open("change")} className="rounded-full px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:bg-raised">
            Change passcode
          </button>
          <button onClick={() => open("off")} className="rounded-full px-5 py-2.5 text-sm font-medium text-ink-soft hover:bg-sunken hover:text-ink">
            Turn off
          </button>
        </div>
      ) : (
        <button
          onClick={() => open("set")}
          className="inline-flex items-center gap-2 rounded-full bg-raised px-5 py-2.5 text-sm font-semibold ring-1 ring-line transition hover:ring-accent/60 active:scale-[0.98]"
        >
          <LockSimple size={16} aria-hidden /> Turn on passcode
        </button>
      )}
      {status && (
        <p role={status.ok ? "status" : "alert"} className={`mt-3 text-sm font-medium ${status.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
          {status.text}
        </p>
      )}
      <p className="mt-4 max-w-[60ch] text-sm text-ink-faint">
        Forgot it? Your account password unlocks the journal and removes the passcode.
      </p>
    </Section>
  );
}

function PinField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="password"
        inputMode="numeric"
        autoComplete={id === "pin-current" ? "current-password" : "new-password"}
        maxLength={8}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 8))}
        className="rounded-full bg-raised px-4 py-3 text-lg tracking-[0.4em] ring-1 ring-line outline-none transition focus:ring-2 focus:ring-accent"
      />
    </div>
  );
}

function Data({ hasAccount }: { hasAccount: boolean }) {
  return (
    <Section title="Your data" description="Everything you've said and everything Lifelog remembers, in one file.">
      {hasAccount ? (
        <a
          href="/export"
          download
          className="inline-flex items-center gap-2 rounded-full bg-raised px-5 py-2.5 text-sm font-semibold ring-1 ring-line transition hover:ring-accent/60 active:scale-[0.98]"
        >
          <DownloadSimple size={18} aria-hidden /> Download everything
        </a>
      ) : (
        <p className="text-sm text-ink-faint">Nothing to download yet. Start a chat first.</p>
      )}
    </Section>
  );
}

function Danger({ hasAccount }: { hasAccount: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!hasAccount) return null;

  return (
    <Section title="Delete account" description="Deletes your chats and everything Lifelog remembers about you. This can't be undone.">
      {confirming ? (
        <div className="rounded-[24px] bg-red-50 p-5 ring-1 ring-red-200 dark:bg-red-500/10 dark:ring-red-500/30">
          <p className="font-medium text-red-900 dark:text-red-200">Delete everything for good? Enter your password to confirm.</p>
          <div className="mt-3 max-w-sm">
            <label htmlFor="delete-password" className="sr-only">
              Password
            </label>
            <input
              id="delete-password"
              type="password"
              autoComplete="current-password"
              value={password}
              maxLength={128}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
              className="w-full rounded-full bg-raised px-4 py-2.5 text-[15px] ring-1 ring-line outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => start(async () => { const r = await deleteAccount(password); if (!r.ok) setError(r.error); })}
              disabled={pending || !password}
              className="rounded-full bg-red-700 px-5 py-2.5 text-sm font-semibold text-white transition active:scale-[0.98] disabled:opacity-60 dark:bg-red-500 dark:text-stone-950"
            >
              {pending ? "Deleting..." : "Yes, delete it all"}
            </button>
            <button
              onClick={() => setConfirming(false)}
              className="rounded-full px-5 py-2.5 text-sm font-medium transition hover:bg-black/5 dark:hover:bg-white/10"
            >
              Cancel
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">
              {error}
            </p>
          )}
        </div>
      ) : (
        <button
          onClick={() => setConfirming(true)}
          className="rounded-full px-5 py-2.5 text-sm font-semibold text-red-700 ring-1 ring-red-200 transition hover:bg-red-50 active:scale-[0.98] dark:text-red-400 dark:ring-red-500/40 dark:hover:bg-red-500/10"
        >
          Delete my account
        </button>
      )}
    </Section>
  );
}
