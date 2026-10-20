import type { IconProps } from "@phosphor-icons/react";
import { Smiley, SmileyBlank, SmileyMeh, SmileySad, SmileyWink } from "@phosphor-icons/react/ssr";

const ICONS = { 1: SmileySad, 2: SmileyMeh, 3: SmileyBlank, 4: Smiley, 5: SmileyWink } as const;

export default function MoodIcon({ value, ...props }: { value: number } & IconProps) {
  const Icon = ICONS[value as keyof typeof ICONS] ?? SmileyBlank;
  return <Icon {...props} />;
}
