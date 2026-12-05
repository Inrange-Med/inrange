import { forwardRef, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { Text } from "./Text";
import { color, font, radius, space } from "./theme";

/** A labelled text field; the error names the fix and is read out by screen readers. Inputs are 16pt+ (no iOS zoom). */
export const Field = forwardRef<TextInput, TextInputProps & { label: string; error?: string | null; hint?: string }>(function Field(
  { label, error, hint, style, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text variant="smallStrong" tone="ink">{label}</Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={color.headSoft}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
        style={[styles.input, focused && styles.focused, error ? styles.invalid : null, style]}
      />
      {error ? <Text variant="small" tone="high" accessibilityLiveRegion="polite">{error}</Text> : hint ? <Text variant="small" tone="ink3">{hint}</Text> : null}
    </View>
  );
});

/** An Indian mobile number: a fixed +91 and ten digits. */
export function PhoneField({ value, onChange, error, onSubmit }: { value: string; onChange: (digits: string) => void; error?: string | null; onSubmit?: () => void }) {
  return (
    <View style={styles.wrap}>
      <Text variant="smallStrong" tone="ink">Mobile number</Text>
      <View style={[styles.phone, error ? styles.invalid : null]}>
        <Text variant="bodyStrong" style={styles.cc}>+91</Text>
        <TextInput
          accessibilityLabel="Mobile number, ten digits"
          value={value}
          onChangeText={(t) => onChange(t.replace(/\D/g, "").slice(-10))}
          keyboardType="number-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          maxLength={10}
          placeholder="10-digit number"
          placeholderTextColor={color.headSoft}
          returnKeyType="done"
          onSubmitEditing={onSubmit}
          style={styles.phoneInput}
        />
      </View>
      {error ? <Text variant="small" tone="high" accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}

/** Six boxes over one hidden field, so the system's "from Messages" code suggestion fills it in one tap. */
export function OtpField({ value, onChange, length = 6, error }: { value: string; onChange: (code: string) => void; length?: number; error?: string | null }) {
  const input = useRef<TextInput>(null);
  return (
    <View style={styles.wrap}>
      <Pressable accessibilityRole="none" onPress={() => input.current?.focus()} style={styles.otpRow}>
        {Array.from({ length }, (_, i) => (
          <View key={i} style={[styles.otpBox, i === value.length && styles.focused, error ? styles.invalid : null]}>
            <Text variant="section">{value[i] ?? ""}</Text>
          </View>
        ))}
      </Pressable>
      <TextInput
        ref={input}
        autoFocus
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, "").slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        accessibilityLabel={`The ${length}-digit code`}
        style={styles.hidden}
      />
      {error ? <Text variant="small" tone="high" accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  input: { minHeight: 52, paddingHorizontal: space.lg, borderRadius: 14, backgroundColor: color.paper, borderWidth: 1.5, borderColor: color.hair2, fontFamily: font.regular, fontSize: 17, color: color.ink },
  focused: { borderColor: color.ink },
  invalid: { borderColor: color.high },
  phone: { flexDirection: "row", alignItems: "center", minHeight: 56, borderRadius: 14, backgroundColor: color.paper, borderWidth: 1.5, borderColor: color.hair2, overflow: "hidden" },
  cc: { paddingHorizontal: space.lg, borderRightWidth: 1, borderRightColor: color.hairCard },
  phoneInput: { flex: 1, height: 56, paddingHorizontal: space.lg, fontFamily: font.semibold, fontSize: 19, letterSpacing: 0.5, color: color.ink },
  otpRow: { flexDirection: "row", gap: space.sm, justifyContent: "space-between" },
  otpBox: { flex: 1, height: 58, maxWidth: 52, borderRadius: radius.media - 4, backgroundColor: color.paper, borderWidth: 1.5, borderColor: color.hair2, alignItems: "center", justifyContent: "center" },
  hidden: { position: "absolute", opacity: 0, height: 1, width: 1 },
});
