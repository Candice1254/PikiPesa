import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { border, colors, fonts, radius, spacing, type } from '../theme/tokens';

export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function PrimaryButton({
  title,
  onPress,
  loading,
  disabled,
  variant = 'primary',
  style,
  compact,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'outlineOnDark' | 'danger';
  style?: ViewStyle;
  compact?: boolean;
}) {
  const isDisabled = disabled || loading;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={isDisabled}
      style={[
        styles.button,
        variant === 'primary' && styles.btnPrimary,
        variant === 'secondary' && styles.btnSecondary,
        variant === 'outlineOnDark' && styles.btnOutlineOnDark,
        variant === 'danger' && styles.btnDanger,
        compact && styles.btnCompact,
        isDisabled && styles.btnDisabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={
            variant === 'secondary'
              ? colors.ink
              : variant === 'danger'
              ? colors.danger
              : colors.inkOnDark
          }
        />
      ) : (
        <Text
          numberOfLines={1}
          style={[
            variant === 'primary' && styles.btnPrimaryText,
            variant === 'secondary' && styles.btnSecondaryText,
            variant === 'outlineOnDark' && styles.btnOutlineOnDarkText,
            variant === 'danger' && styles.btnDangerText,
          ]}
        >
          {title}
        </Text>
      )}
    </TouchableOpacity>
  );
}

export function Field({
  label,
  hint,
  prefix,
  error,
  optional,
  ...props
}: TextInputProps & {
  label: string;
  hint?: string;
  prefix?: string;
  error?: string | null;
  optional?: boolean;
}) {
  const [focused, setFocused] = React.useState(false);
  const isEmpty = !props.value;
  const borderColor = error
    ? colors.danger
    : focused
    ? colors.ink
    : optional && isEmpty
    ? colors.border
    : colors.ink;
  const borderWidth = focused ? 2 : border.control;

  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputBox, { borderColor, borderWidth }]}>
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          placeholderTextColor={colors.inkMuted}
          style={[
            styles.input,
            optional && isEmpty && { fontFamily: fonts.serifItalic },
          ]}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          {...props}
        />
      </View>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function PlateField({
  label,
  ...props
}: TextInputProps & { label: string }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.inkSecondary}
        autoCapitalize="characters"
        style={styles.plateInput}
        {...props}
      />
    </View>
  );
}

export function Pill({
  label,
  tone = 'accent',
  bordered,
}: {
  label: string;
  tone?: 'accent' | 'onDark' | 'surface' | 'ink';
  bordered?: boolean;
}) {
  return (
    <View
      style={[
        styles.pill,
        tone === 'accent' && styles.pillAccent,
        tone === 'onDark' && styles.pillOnDark,
        tone === 'surface' && styles.pillSurface,
        tone === 'ink' && styles.pillInk,
        bordered && { borderWidth: border.control, borderColor: colors.ink },
      ]}
    >
      <Text
        style={[
          styles.pillText,
          tone === 'accent' && { color: colors.ink },
          tone === 'onDark' && { color: colors.accent },
          tone === 'surface' && { color: colors.ink },
          tone === 'ink' && { color: colors.accent, fontFamily: fonts.display, fontSize: 14 },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  activeTextColor = colors.bg,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  activeTextColor?: string;
}) {
  return (
    <View style={styles.segTrack}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <TouchableOpacity
            key={opt.value}
            activeOpacity={0.85}
            onPress={() => onChange(opt.value)}
            style={[styles.segBtn, active && styles.segBtnActive]}
          >
            <Text
              style={[
                styles.segText,
                active && { color: activeTextColor },
              ]}
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function ToggleSwitch({
  value,
  onValueChange,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onValueChange(!value)}
      style={[styles.toggleTrack, value ? styles.toggleOn : styles.toggleOff]}
    >
      <View
        style={[
          styles.toggleKnob,
          value ? styles.toggleKnobOn : styles.toggleKnobOff,
        ]}
      />
    </TouchableOpacity>
  );
}

export function BottomSheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          {title ? (
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{title}</Text>
              <TouchableOpacity
                onPress={onClose}
                activeOpacity={0.85}
                style={styles.closeCircle}
                hitSlop={8}
              >
                <Text style={styles.closeGlyph}>✕</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 16,
    borderWidth: border.hairline,
    borderColor: colors.border,
  },
  button: {
    height: 60,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  btnCompact: {
    height: 54,
  },
  btnPrimary: {
    backgroundColor: colors.ink,
  },
  btnSecondary: {
    height: 54,
    backgroundColor: 'transparent',
    borderWidth: border.control,
    borderColor: colors.ink,
  },
  btnOutlineOnDark: {
    height: 48,
    borderRadius: radius.sm,
    backgroundColor: 'transparent',
    borderWidth: border.control,
    borderColor: 'rgba(243, 240, 232, 0.35)',
  },
  btnDanger: {
    height: 52,
    borderRadius: 16,
    backgroundColor: 'transparent',
    borderWidth: border.control,
    borderColor: colors.danger,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  btnPrimaryText: {
    ...type.button,
    color: colors.bg,
  },
  btnSecondaryText: {
    fontFamily: fonts.serifMedium,
    fontSize: 16,
    color: colors.ink,
  },
  btnOutlineOnDarkText: {
    fontFamily: fonts.serifMedium,
    fontSize: 14.5,
    color: colors.inkOnDark,
  },
  btnDangerText: {
    fontFamily: fonts.display,
    fontSize: 18,
    letterSpacing: 0.4,
    color: colors.danger,
  },
  fieldWrap: {
    marginBottom: 14,
  },
  label: {
    ...type.label,
    marginBottom: 6,
  },
  inputBox: {
    height: 52,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  prefix: {
    fontFamily: fonts.serif,
    fontSize: 17,
    color: colors.inkSecondary,
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontFamily: fonts.serif,
    fontSize: 17,
    color: colors.ink,
    paddingVertical: 0,
  },
  plateInput: {
    height: 52,
    borderRadius: 10,
    backgroundColor: colors.accent,
    borderWidth: border.plate,
    borderColor: colors.ink,
    fontFamily: fonts.display,
    fontSize: 22,
    letterSpacing: 1.3,
    color: colors.ink,
    textAlign: 'center',
    paddingHorizontal: 10,
  },
  hint: {
    fontFamily: fonts.serifItalic,
    fontSize: 13.5,
    color: colors.inkSecondary,
    marginTop: 6,
  },
  errorText: {
    fontFamily: fonts.serif,
    fontSize: 13,
    color: colors.danger,
    marginTop: 5,
  },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  pillAccent: {
    backgroundColor: colors.accent,
  },
  pillOnDark: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.accent,
  },
  pillSurface: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillInk: {
    backgroundColor: colors.ink,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  pillText: {
    fontFamily: fonts.serifSemibold,
    fontSize: 12,
  },
  segTrack: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: 16,
    padding: 4,
  },
  segBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: {
    backgroundColor: colors.ink,
  },
  segText: {
    fontFamily: fonts.display,
    fontSize: 15,
    letterSpacing: 0.3,
    color: colors.ink,
  },
  toggleTrack: {
    width: 54,
    height: 32,
    borderRadius: 16,
    padding: 3,
    justifyContent: 'center',
  },
  toggleOn: {
    backgroundColor: colors.ink,
    alignItems: 'flex-end',
  },
  toggleOff: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: border.control,
    borderColor: colors.ink,
    alignItems: 'flex-start',
  },
  toggleKnob: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  toggleKnobOn: {
    backgroundColor: colors.accent,
  },
  toggleKnobOff: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.ink,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(26, 25, 22, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 32,
    maxHeight: '90%',
  },
  handle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 34,
    color: colors.ink,
  },
  closeCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: border.control,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  closeGlyph: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
});
