import type { PluginTheme } from "@getpaseo/plugin";
import { useState } from "react";
import { Pressable, Text } from "react-native";

export interface Themed {
  theme: PluginTheme;
}

/** A button, or a filter chip when `selected` is set. */
export function Button({
  theme,
  label,
  spokenLabel = label,
  onPress,
  primary = false,
  selected,
  radio = false,
  disabled = false,
}: Themed & {
  label: string;
  /** Name a screen reader reads when several buttons share a label. */
  spokenLabel?: string;
  onPress(): void;
  primary?: boolean;
  selected?: boolean;
  /** One choice of several, rather than an on and off switch. */
  radio?: boolean;
  disabled?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const { accent, accentForeground, border, foreground, foregroundMuted } = theme.colors;
  const chip = selected !== undefined;
  return (
    <Pressable
      role={!chip ? "button" : radio ? "radio" : "checkbox"}
      aria-checked={selected}
      aria-disabled={disabled}
      aria-label={spokenLabel}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={{
        minHeight: chip ? 28 : 32,
        paddingHorizontal: chip ? 10 : 12,
        justifyContent: "center",
        alignItems: "center",
        borderRadius: chip ? 14 : 8,
        borderWidth: 1,
        borderColor: primary ? accent : selected ? foreground : border,
        backgroundColor: primary ? accent : selected ? theme.colors.surface2 : hovered ? theme.colors.surface1 : "transparent",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ fontSize: chip ? 12 : 13, color: primary ? accentForeground : selected === false ? foregroundMuted : foreground }}>{label}</Text>
    </Pressable>
  );
}
