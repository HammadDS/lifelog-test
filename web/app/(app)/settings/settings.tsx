"use client";

import {
  Bell,
  BellRinging,
  Brain,
  CaretRight,
  CaretUpDown,
  Check,
  CheckCircle,
  Clock,
  Desktop,
  DeviceMobile,
  DownloadSimple,
  GenderIntersex,
  Globe,
  Key,
  LockSimple,
  Moon,
  Sun,
  Trash,
  User,
  WarningCircle,
} from "@phosphor-icons/react";
import Link from "next/link";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useActionState, useEffect, useId, useState, useSyncExternalStore, useTransition } from "react";
import type { Device, Me } from "@/lib/backend";
import { EASE_OUT, SPRING } from "@/lib/motion";
import { PALETTES, applyPalette, type PaletteId } from "@/lib/palettes";
import { currentPush, pushSupported, subscribePush } from "@/lib/push";
import { changePassword, endDevice, signOut, signOutEverywhere, type FormState } from "../../auth-actions";
import { FormMessage, PasswordField, Submit } from "@/components/form";
import { deleteAccount, disablePin, lockNow, removePush, savePush, saveSettings, setPin } from "../../actions";

// The zone list differs slightly between Node and browsers, so it is only read in the browser.
const noop = () => () => {};
let zones: string[] | null = null;
const browserZones = () => (zones ??= Intl.supportedValuesOf("timeZone")); // same array every call, as React requires
const serverZones = () => null;
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// A grey filled field, for fields inside a grouped list (where `field` is clear) and its disclosure panels.
const field = "field bg-sunken transition-shadow focus:ring-2 focus:ring-accent";
const fieldLabel = "mb-1.5 block px-4 text-footnote font-medium text-ink-soft";

export default function Settings({ me, devices, pushKey }: { me: Me | null; devices: Device[]; pushKey: string | null }) {
  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col gap-8">
        <Header me={me} />
        <Profile me={me} />
        <Appearance />
        {me && <Themes gender={me.gender} saved={me.palette} />}
        <Group title="Lifelog">
          <Checkins enabled={me?.checkins_enabled ?? true} />
          {pushKey && <Notifications pushKey={pushKey} />}
          <Link href="/memory" className="row pressable">
            <Icon icon={Brain} tile="bg-sys-purple" />
            <RowText title="What Lifelog remembers" detail="Every detail, in your own words" />
            <Chevron />
          </Link>
        </Group>
        {me && (
          <Group title="Privacy and security">
            <Passcode enabled={me.pin_enabled} />
            <Password />
            <Devices devices={devices} />
          </Group>
        )}
        <Group title="Your data">
          {me ? (
            <a href="/export" download className="row pressable">
              <Icon icon={DownloadSimple} tile="bg-sys-green" />
              <RowText title="Download everything" detail="Every chat and everything Lifelog remembers, in one file" />
              <Chevron />
            </a>
          ) : (
            <div className="row">
              <Icon icon={DownloadSimple} tile="bg-sys-gray" />
              <RowText title="Nothing to download yet" detail="Start a chat first" />
            </div>
          )}
        </Group>
        {me && <Danger />}
        {/* Sign out sits alone at the bottom, as on an iPhone. */}
        <section>
          <form action={signOut} className="grouped">
            <button aria-labelledby="sign-out-title" aria-describedby="sign-out-detail" className="row pressable justify-center text-center text-danger">
              <span id="sign-out-title">Sign out</span>
            </button>
          </form>
          <p id="sign-out-detail" className="section-note text-center">
            On this device only
          </p>
        </section>
      </div>
    </MotionConfig>
  );
}

/** Who is signed in, at a glance: the card at the top of iOS Settings. */
function Header({ me }: { me: Me | null }) {
  const initial = (me?.name || me?.email || "?").trim().charAt(0).toUpperCase();
  return (
    <div className="card flex items-center gap-4 p-4">
      <span className="grid size-16 shrink-0 place-items-center rounded-full bg-accent text-title-1 text-accent-ink" aria-hidden>
        {initial}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-title-3">{me?.name || "Hello"}</p>
        <p className="truncate text-subhead text-ink-faint">{me?.email}</p>
        {me && (
          <p className="mt-1 inline-flex items-center gap-1 text-footnote text-ink-soft">
            {me.email_verified ? (
              <CheckCircle size={15} weight="fill" className="text-sys-green" aria-hidden />
            ) : (
              <WarningCircle size={15} weight="fill" className="text-sys-orange" aria-hidden />
            )}
            {me.email_verified ? "Confirmed" : "Not confirmed"}
          </p>
        )}
      </div>
    </div>
  );
}

/** A titled inset grouped list, like a phone's settings screen. */
function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="section-label">
        {title}
      </h2>
      <div className="grouped">{children}</div>
      {note && <p className="section-note">{note}</p>}
    </section>
  );
}

/** The iOS Settings icon: a white glyph on a small square of a system colour. */
function Icon({ icon: Glyph, tile }: { icon: React.ElementType; tile: string }) {
  return (
    <span className={`icon-tile ${tile}`}>
      <Glyph size={18} weight="fill" aria-hidden />
    </span>
  );
}

const Chevron = () => <CaretRight size={14} weight="bold" className="shrink-0 text-ink-faint" aria-hidden />;

/** Title and a quieter line under it. With an id, the control can name itself by the title and describe itself by
    the detail (`${id}-title`, `${id}-detail`), so a button isn't also named by every word of its detail. */
function RowText({ title, detail, danger = false, id }: { title: string; detail?: string; danger?: boolean; id?: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span id={id && `${id}-title`} className={`block text-body ${danger ? "text-danger" : ""}`}>
        {title}
      </span>
      {detail && (
        <span id={id && `${id}-detail`} className="block text-subhead text-ink-faint">
          {detail}
        </span>
      )}
    </span>
  );
}

/** A row that opens a panel under it, in place. The chevron turns down while it's open. */
function Disclosure({
  icon,
  tile,
  title,
  detail,
  badge,
  danger = false,
  open,
  onToggle,
  children,
}: {
  icon: React.ElementType;
  tile: string;
  title: string;
  detail: string;
  badge?: string;
  danger?: boolean;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={id}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-detail`}
        className="row pressable"
      >
        <Icon icon={icon} tile={tile} />
        <RowText title={title} detail={detail} danger={danger} id={id} />
        {badge && <span className="shrink-0 whitespace-nowrap text-body text-ink-faint tabular-nums">{badge}</span>}
        <CaretRight
          size={14}
          weight="bold"
          className={`shrink-0 text-ink-faint motion-safe:transition-transform motion-safe:duration-200 ${open ? "rotate-90" : ""}`}
          aria-hidden
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="ml-4 border-t-[0.5px] border-line pb-5 pr-4 pt-4"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Status({ status }: { status: { ok: boolean; text: string } | null }) {
  return (
    <AnimatePresence>
      {status && (
        <motion.p
          initial={{ opacity: 0, x: -6 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } }}
          role={status.ok ? "status" : "alert"}
          className={`inline-flex items-center gap-1.5 text-subhead font-medium ${status.ok ? "text-ink-soft" : "text-danger"}`}
        >
          {status.ok ? <Check size={16} weight="bold" className="text-sys-green" aria-hidden /> : <WarningCircle size={16} aria-hidden />}
          {status.text}
        </motion.p>
      )}
    </AnimatePresence>
  );
}

/** A Settings row that shows its value on the right and opens the system picker when tapped. The real <select> lies
    invisibly over the row's top line, so the picker is native everywhere and the value can sit flush right. */
function SelectRow({
  id,
  icon,
  tile,
  label,
  value,
  shown,
  onChange,
  hint,
  children,
  after,
}: {
  id: string;
  icon: React.ElementType;
  tile: string;
  label: React.ReactNode;
  value: string;
  shown: string;
  onChange: (value: string) => void;
  hint: string;
  children: React.ReactNode;
  after?: React.ReactNode;
}) {
  return (
    <div className="row items-start">
      <Icon icon={icon} tile={tile} />
      <div className="min-w-0 flex-1">
        {/* The value wraps under the label, flush right, when both don't fit on one line. */}
        <div className="relative -my-1 flex min-h-[2.125rem] flex-wrap items-center gap-x-2 rounded-lg has-focus-visible:outline-2 has-focus-visible:outline-accent">
          <label htmlFor={id} className="text-body">
            {label}
          </label>
          <span className="ml-auto flex min-w-0 items-center gap-2 text-body text-ink-faint" aria-hidden>
            <span className="truncate">{shown}</span>
            <CaretUpDown size={15} weight="bold" className="shrink-0" />
          </span>
          <select
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-describedby={`${id}-hint`}
            className="absolute inset-0 cursor-pointer appearance-none opacity-0"
          >
            {children}
          </select>
        </div>
        <p id={`${id}-hint`} className="mt-1 text-subhead text-ink-faint">
          {hint}
        </p>
        {after}
      </div>
    </div>
  );
}

function Profile({ me }: { me: Me | null }) {
  const [saved, setSaved] = useState({ name: me?.name ?? "", timezone: me?.timezone ?? "UTC", gender: me?.gender ?? "" });
  const [name, setName] = useState(saved.name);
  const [timezone, setTimezone] = useState(saved.timezone);
  const [gender, setGender] = useState<string>(saved.gender);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const zones = useSyncExternalStore(noop, browserZones, serverZones);
  const device = useSyncExternalStore(noop, deviceZone, () => null);
  const changed = name !== saved.name || timezone !== saved.timezone || gender !== saved.gender;
  const genderLabel = { "": "Prefer not to say", woman: "Woman", man: "Man" }[gender] ?? gender;

  const save = () =>
    start(async () => {
      const result = await saveSettings({ name, timezone, gender });
      if (result.ok) setSaved({ name, timezone, gender });
      setStatus(result.ok ? { ok: true, text: "Saved" } : { ok: false, text: result.error });
    });

  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Group title="You">
        <div className="row items-start">
          <Icon icon={User} tile="bg-sys-blue" />
          <div className="min-w-0 flex-1">
            <label htmlFor="name" className="block text-body">
              What should Lifelog call you?
            </label>
            <input
              id="name"
              value={name}
              maxLength={60}
              autoComplete="given-name"
              aria-describedby="name-hint"
              onChange={(e) => { setName(e.target.value); setStatus(null); }}
              className={`${field} mt-2`}
            />
            <p id="name-hint" className="mt-1.5 text-subhead text-ink-faint">
              Lifelog uses it now and then. Leave it empty if you prefer.
            </p>
          </div>
        </div>

        <SelectRow
          id="timezone"
          icon={Clock}
          tile="bg-sys-indigo"
          label="Time zone"
          value={timezone}
          shown={timezone.replaceAll("_", " ")}
          onChange={(v) => { setTimezone(v); setStatus(null); }}
          hint="So Lifelog knows when your day starts, and when it's Saturday."
          after={
            device &&
            device !== timezone && (
              <button type="button" onClick={() => { setTimezone(device); setStatus(null); }} className="btn btn-plain btn-sm -ml-2 mt-1">
                <Globe size={16} aria-hidden /> Use this device&apos;s zone ({device.replaceAll("_", " ")})
              </button>
            )
          }
        >
          {(zones ?? [timezone]).includes(timezone) ? null : <option value={timezone}>{timezone}</option>}
          {(zones ?? [timezone]).map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll("_", " ")}
            </option>
          ))}
        </SelectRow>

        <SelectRow
          id="gender"
          icon={GenderIntersex}
          tile="bg-sys-teal"
          label={
            <>
              Gender <span className="text-ink-faint">(optional)</span>
            </>
          }
          value={gender}
          shown={genderLabel}
          onChange={(v) => { setGender(v); setStatus(null); }}
          hint="Only used to put the themes you are likeliest to want first."
        >
          <option value="">Prefer not to say</option>
          <option value="woman">Woman</option>
          <option value="man">Man</option>
        </SelectRow>
      </Group>
      <div className="mt-3 flex min-h-11 flex-wrap items-center gap-4 px-4">
        <button type="submit" disabled={pending || !changed} className="btn btn-filled btn-sm">
          {pending ? "Saving..." : "Save changes"}
        </button>
        <Status status={status} />
      </div>
    </form>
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
    <Group title="Appearance" note="System follows your device's light or dark setting.">
      <fieldset className="row">
        <legend className="sr-only">Theme</legend>
        <div className="segmented w-full">
          {themes.map(({ value, label, Icon: Glyph }) => (
            <label
              key={value}
              className={`segment cursor-pointer gap-1.5 has-focus-visible:outline-2 has-focus-visible:outline-accent ${theme === value ? "segment-on" : ""}`}
            >
              <input type="radio" name="theme" value={value} checked={theme === value} onChange={() => chooseTheme(value)} className="sr-only" />
              <Glyph size={15} weight={theme === value ? "fill" : "regular"} aria-hidden /> {label}
            </label>
          ))}
        </div>
      </fieldset>
    </Group>
  );
}

/** Themes for the whole app: applied at once, kept on the account so other devices follow. Gender, if given, only
    decides which five come first. */
function Themes({ gender, saved }: { gender: Me["gender"]; saved: PaletteId }) {
  const [palette, setPalette] = useState<PaletteId>(saved);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const first = gender === "man" ? "man" : "woman";
  const themes = [...PALETTES.filter((p) => p.group === first), ...PALETTES.filter((p) => p.group !== first)];

  const choose = (id: PaletteId) => {
    const before = palette;
    setPalette(id);
    applyPalette(id);
    start(async () => {
      const result = await saveSettings({ palette: id });
      if (!result.ok) {
        setPalette(before);
        applyPalette(before);
        setError(result.error);
      } else setError(null);
    });
  };

  return (
    <Group title="Themes" note="Changes the colours of the whole app, on every device you sign in on.">
      <fieldset className="px-3 py-4">
        <legend className="sr-only">Theme</legend>
        <div className="grid grid-cols-5 gap-x-1 gap-y-4">
          {themes.map((p) => (
            <label key={p.id} className="group flex cursor-pointer flex-col items-center gap-2 text-center">
              <input type="radio" name="palette" value={p.id} checked={palette === p.id} onChange={() => choose(p.id)} className="peer sr-only" />
              {/* The chosen palette is already applied, so ringing it in the accent rings it in its own colour. */}
              <span
                className="grid size-11 place-items-center rounded-full ring-1 ring-line transition-shadow peer-checked:ring-[2.5px] peer-checked:ring-accent peer-checked:ring-offset-[2.5px] peer-checked:ring-offset-raised peer-focus-visible:outline-2 peer-focus-visible:outline-offset-[6px] peer-focus-visible:outline-accent"
                style={{ background: `linear-gradient(135deg, ${p.swatch[0]} 0 55%, ${p.swatch[1]} 55% 100%)` }}
                aria-hidden
              >
                {palette === p.id && <Check size={18} weight="bold" className="text-white drop-shadow" />}
              </span>
              <span className={`text-caption ${palette === p.id ? "font-semibold text-ink" : "text-ink-soft"}`}>{p.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="px-4 pb-3 text-subhead text-danger">
          {error}
        </p>
      )}
    </Group>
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
    <div>
      <div className="row">
        <Icon icon={Bell} tile="bg-sys-red" />
        <span className="min-w-0 flex-1">
          <span id="checkins-label" className="block text-body">
            Let Lifelog check in
          </span>
          <span id="checkins-detail" className="block text-subhead text-ink-faint">
            One question a day, and a look back at your week on Saturdays
          </span>
        </span>
        <Switch on={enabled} id="checkins" onClick={toggle} />
      </div>
      {error && (
        <p role="alert" className="px-4 pb-3 text-subhead text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** The iOS switch: green when on, a white knob that slides across. Named by `${id}-label`, described by `${id}-detail`. */
function Switch({ on, id, onClick, disabled = false }: { on: boolean; id: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-detail`}
      onClick={onClick}
      disabled={disabled}
      className={`h-[31px] w-[51px] shrink-0 rounded-full p-[2px] transition-colors duration-200 disabled:opacity-50 ${on ? "bg-sys-green" : "bg-fill-strong"}`}
    >
      <motion.span
        initial={false}
        animate={{ x: on ? 20 : 0 }}
        transition={SPRING}
        className="block size-[27px] rounded-full bg-white shadow-[0_3px_8px_rgb(0_0_0/0.15),0_1px_1px_rgb(0_0_0/0.16)]"
      />
    </button>
  );
}

/** Whether this browser can show notifications, and if not, why. iPads say they are Macs, but Macs have no touch screen. */
function pushState(): "ready" | "blocked" | "install" | "unsupported" {
  if (pushSupported()) return Notification.permission === "denied" ? "blocked" : "ready";
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return apple ? "install" : "unsupported";
}

const PUSH_DETAIL = {
  ready: "Lifelog's questions arrive here, even when the app is closed",
  blocked: "Blocked for Lifelog. Allow notifications in this browser's settings",
  install: "Add Lifelog to your Home Screen first: tap Share, then Add to Home Screen",
  unsupported: "This browser can't show notifications",
};

/** Push notifications on this device (lib/push.ts): what makes a question bring you back to the app. */
function Notifications({ pushKey }: { pushKey: string }) {
  const state = useSyncExternalStore(noop, pushState, () => null);
  const [on, setOn] = useState<boolean | null>(null); // null until the browser says
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (state !== "ready" && state !== "blocked") return;
    currentPush()
      .then((sub) => setOn(sub !== null))
      .catch(() => setOn(false));
  }, [state]);

  // Asking for permission has to start right in the tap, so nothing is awaited before subscribePush.
  const toggle = () =>
    start(async () => {
      setError(null);
      try {
        if (on) {
          const sub = await currentPush();
          await sub?.unsubscribe();
          if (sub) await removePush(sub.endpoint);
          setOn(false);
          return;
        }
        const sub = await subscribePush(pushKey);
        if (!sub) return; // they said no; the row now says it's blocked
        const result = await savePush(sub.toJSON());
        if (!result.ok) {
          await sub.unsubscribe();
          setError(result.error);
        } else setOn(true);
      } catch {
        setError("Couldn't change notifications. Try again.");
      }
    });

  return (
    <div>
      <div className="row">
        <Icon icon={BellRinging} tile="bg-sys-pink" />
        <span className="min-w-0 flex-1">
          <span id="push-label" className="block text-body">
            Notifications on this device
          </span>
          <span id="push-detail" className="block text-subhead text-ink-faint">
            {state ? PUSH_DETAIL[state] : PUSH_DETAIL.ready}
          </span>
        </span>
        <Switch on={on === true} id="push" onClick={toggle} disabled={state !== "ready" || on === null || pending} />
      </div>
      {error && (
        <p role="alert" className="px-4 pb-3 text-subhead text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

type PinMode = "set" | "change" | "off" | null;

function Passcode({ enabled }: { enabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PinMode>(null);
  const [current, setCurrent] = useState("");
  const [pin, setPinValue] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const choose = (m: PinMode) => {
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
      const result = mode === "off" ? await disablePin(current) : await setPin(pin, mode === "change" ? current : undefined);
      if (!result.ok) return setStatus({ ok: false, text: result.error });
      setStatus({ ok: true, text: mode === "off" ? "Passcode turned off" : "Passcode saved" });
      setMode(null);
    });

  return (
    <Disclosure
      icon={LockSimple}
      tile="bg-sys-gray"
      title="Passcode"
      detail={enabled ? "Locks again when you close the browser" : "Lock the journal behind 4 to 8 digits"}
      badge={enabled ? "On" : "Off"}
      open={open}
      onToggle={() => { setOpen(!open); choose(!open && !enabled ? "set" : null); }}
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
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={pending} className={`btn btn-sm ${mode === "off" ? "btn-danger" : "btn-filled"}`}>
              {pending ? "Saving..." : mode === "off" ? "Turn off passcode" : "Save passcode"}
            </button>
            <button type="button" onClick={() => (enabled ? choose(null) : setOpen(false))} className="btn btn-gray btn-sm">
              Cancel
            </button>
          </div>
        </form>
      ) : enabled ? (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => start(() => lockNow())} className="btn btn-filled btn-sm">
            <LockSimple size={16} weight="fill" aria-hidden /> Lock now
          </button>
          <button onClick={() => choose("change")} className="btn btn-gray btn-sm">
            Change passcode
          </button>
          <button onClick={() => choose("off")} className="btn btn-gray btn-sm">
            Turn off
          </button>
        </div>
      ) : null}
      <div className="mt-3">
        <Status status={status} />
      </div>
      <p className="mt-3 max-w-[60ch] text-footnote text-ink-faint">Forgot it? Your account password unlocks the journal and removes the passcode.</p>
    </Disclosure>
  );
}

function PinField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label htmlFor={id} className={fieldLabel}>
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
        className={`${field} tracking-[0.4em]`}
      />
    </div>
  );
}

function Password() {
  const [state, action] = useActionState<FormState, FormData>(changePassword, null);
  const [open, setOpen] = useState(false);
  return (
    <Disclosure icon={Key} tile="bg-sys-orange" title="Password" detail="Changing it signs out your other devices" open={open} onToggle={() => setOpen(!open)}>
      {/* Fields in a grouped list are clear; the panel gives them the grey fill back. */}
      <form action={action} className="flex max-w-sm flex-col gap-4 [--field-bg:var(--surface-sunken)]">
        <PasswordField label="Current password" name="current" autoComplete="current-password" required />
        <PasswordField label="New password" name="new" autoComplete="new-password" required minLength={10} hint="At least 10 characters." />
        <PasswordField label="Type the new one again" name="confirm" autoComplete="new-password" required minLength={10} />
        <FormMessage state={state} />
        <Submit pendingText="Saving...">Save new password</Submit>
      </form>
    </Disclosure>
  );
}

function deviceName(ua: string) {
  const os = /iPhone|iPad/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Mac OS/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return browser ? `${browser} on ${os}` : os;
}

const DEVICES_SHOWN = 5;

function Devices({ devices }: { devices: Device[] }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [state, setState] = useState<FormState>(null);
  const [pending, start] = useTransition();
  return (
    <Disclosure
      icon={DeviceMobile}
      tile="bg-sys-blue"
      title="Signed-in devices"
      detail="Sign out anywhere you don't recognise"
      badge={String(devices.length)}
      open={open}
      onToggle={() => setOpen(!open)}
    >
      <ul className="-mt-2 divide-y-[0.5px] divide-line">
        {(all ? devices : devices.slice(0, DEVICES_SHOWN)).map((d) => {
          const Glyph = /iPhone|Android/.test(d.user_agent) ? DeviceMobile : Desktop;
          return (
            <li key={d.id} className="flex min-h-14 items-center gap-3 py-2.5">
              <Glyph size={22} className="shrink-0 text-ink-faint" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-body">
                  {deviceName(d.user_agent)}
                  {d.current && <span className="ml-2 whitespace-nowrap text-footnote font-medium text-accent">This device</span>}
                </p>
                <p className="text-subhead text-ink-faint tabular-nums">
                  Last active {new Date(d.last_used_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  {d.ip ? `, ${d.ip}` : ""}
                </p>
              </div>
              {!d.current && (
                <button onClick={() => start(async () => setState(await endDevice(d.id)))} disabled={pending} className="btn btn-gray btn-sm text-danger">
                  Sign out
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {!all && devices.length > DEVICES_SHOWN && (
        <button onClick={() => setAll(true)} className="btn btn-plain btn-sm -ml-2 mt-1">
          Show all {devices.length}
        </button>
      )}
      <div className="mt-3 empty:hidden">
        <FormMessage state={state} />
      </div>
      <form action={signOutEverywhere} className="mt-1">
        <button className="btn btn-plain btn-sm -ml-2 text-danger">Sign out of every device</button>
      </form>
    </Disclosure>
  );
}

function Danger() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <Group title="Delete account">
      <Disclosure
        icon={Trash}
        tile="bg-sys-red"
        title="Delete my account"
        detail="Your chats and everything Lifelog remembers. This can't be undone."
        danger
        open={open}
        onToggle={() => { setOpen(!open); setPassword(""); setError(null); }}
      >
        <p className="text-headline">Delete everything for good? Enter your password to confirm.</p>
        <div className="mt-3 max-w-sm">
          <label htmlFor="delete-password" className={fieldLabel}>
            Password
          </label>
          <input
            id="delete-password"
            type="password"
            autoComplete="current-password"
            value={password}
            maxLength={128}
            onChange={(e) => setPassword(e.target.value)}
            className="field bg-sunken transition-shadow focus:ring-2 focus:ring-sys-red"
          />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={() => start(async () => { const r = await deleteAccount(password); if (!r.ok) setError(r.error); })}
            disabled={pending || !password}
            className="btn btn-danger btn-sm"
          >
            {pending ? "Deleting..." : "Yes, delete it all"}
          </button>
          <button onClick={() => setOpen(false)} className="btn btn-gray btn-sm">
            Cancel
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-subhead text-danger">
            {error}
          </p>
        )}
      </Disclosure>
    </Group>
  );
}
