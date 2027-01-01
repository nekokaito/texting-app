import React, { useState, useMemo } from "react";
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Button, Surface, useTheme } from "react-native-paper";
import AppIcon from "../AppIcon";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const DAY_NAMES = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

// format date string for display
function formatDisplayDate(isoString) {
  if (!isoString) return "No deadline set";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "No deadline set";
  return d.toLocaleString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// zero-dependency date and time picker working identically across iOS, Android, and Web
export default function DueDatePickerField({
  value,
  onChange,
  label = "Due Date & Time",
  disabled = false,
}) {
  const theme = useTheme();
  const { colors } = theme;

  const [modalVisible, setModalVisible] = useState(false);

  // current working date state in modal
  const initialDate = useMemo(() => {
    if (value) {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + 7);
    fallback.setHours(23, 59, 0, 0);
    return fallback;
  }, [value]);

  const [pickerYear, setPickerYear] = useState(initialDate.getFullYear());
  const [pickerMonth, setPickerMonth] = useState(initialDate.getMonth());
  const [pickerDay, setPickerDay] = useState(initialDate.getDate());

  // 12-hour time state
  const rawHours = initialDate.getHours();
  const [pickerHour, setPickerHour] = useState(
    rawHours % 12 === 0 ? 12 : rawHours % 12,
  );
  const [pickerMinute, setPickerMinute] = useState(initialDate.getMinutes());
  const [pickerAmPm, setPickerAmPm] = useState(rawHours >= 12 ? "PM" : "AM");

  // synchronize picker with incoming value when modal opens
  const openPicker = () => {
    if (disabled) return;
    Keyboard.dismiss();
    const current = value ? new Date(value) : null;
    const target =
      current && !Number.isNaN(current.getTime()) ? current : new Date();
    if (!value) {
      target.setDate(target.getDate() + 7);
      target.setHours(23, 59, 0, 0);
    }
    setPickerYear(target.getFullYear());
    setPickerMonth(target.getMonth());
    setPickerDay(target.getDate());
    const h = target.getHours();
    setPickerHour(h % 12 === 0 ? 12 : h % 12);
    setPickerMinute(target.getMinutes());
    setPickerAmPm(h >= 12 ? "PM" : "AM");
    setModalVisible(true);
  };

  // calculate days in selected month
  const daysInMonth = useMemo(() => {
    return new Date(pickerYear, pickerMonth + 1, 0).getDate();
  }, [pickerYear, pickerMonth]);

  // first day of week for current month
  const firstDayOfWeek = useMemo(() => {
    return new Date(pickerYear, pickerMonth, 1).getDay();
  }, [pickerYear, pickerMonth]);

  // month navigation
  const prevMonth = () => {
    if (pickerMonth === 0) {
      setPickerMonth(11);
      setPickerYear((y) => y - 1);
    } else {
      setPickerMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (pickerMonth === 11) {
      setPickerMonth(0);
      setPickerYear((y) => y + 1);
    } else {
      setPickerMonth((m) => m + 1);
    }
  };

  // time steppers
  const adjustHour = (delta) => {
    setPickerHour((prev) => {
      let next = prev + delta;
      if (next > 12) next = 1;
      if (next < 1) next = 12;
      return next;
    });
  };

  const adjustMinute = (delta) => {
    setPickerMinute((prev) => {
      let next = prev + delta;
      if (next >= 60) next = 0;
      if (next < 0) next = 55;
      return next;
    });
  };

  // confirms selection and updates parent
  const handleConfirm = () => {
    Keyboard.dismiss();
    let hour24 = pickerHour % 12;
    if (pickerAmPm === "PM") hour24 += 12;
    const finalDate = new Date(
      pickerYear,
      pickerMonth,
      Math.min(pickerDay, daysInMonth),
      hour24,
      pickerMinute,
      0,
      0,
    );
    onChange(finalDate.toISOString());
    setModalVisible(false);
  };

  // clears deadline
  const handleClear = () => {
    Keyboard.dismiss();
    onChange(null);
    setModalVisible(false);
  };

  const handleCancel = () => {
    Keyboard.dismiss();
    setModalVisible(false);
  };

  const hasValue = Boolean(value);

  return (
    <View style={styles.container}>
      <Text style={[styles.fieldLabel, { color: colors.onSurfaceVariant }]}>
        {label}
      </Text>

      <Surface
        elevation={1}
        style={[
          styles.fieldCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.outlineVariant || colors.outline,
          },
        ]}
      >
        <Pressable
          style={styles.fieldPressable}
          onPress={openPicker}
          disabled={disabled}
        >
          <View style={styles.leftRow}>
            <AppIcon
              name="calendar-outline"
              size={20}
              color={hasValue ? colors.primary : colors.onSurfaceVariant}
            />
            <Text
              style={[
                styles.valueText,
                {
                  color: hasValue ? colors.onSurface : colors.onSurfaceVariant,
                  fontWeight: hasValue ? "600" : "400",
                },
              ]}
            >
              {formatDisplayDate(value)}
            </Text>
          </View>
        </Pressable>

        {hasValue && !disabled && (
          <Pressable
            style={styles.clearIconButton}
            onPress={() => onChange(null)}
            accessibilityLabel="Clear due date"
          >
            <AppIcon
              name="close-circle"
              size={19}
              color={colors.onSurfaceVariant}
            />
          </Pressable>
        )}
      </Surface>

      {/* Date/Time Selector Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={handleCancel}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalContainer,
              { backgroundColor: colors.surface },
            ]}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              showsHorizontalScrollIndicator={false}
            >
              <View style={styles.modalHeader}>
                <Text
                  style={[styles.modalTitle, { color: colors.onSurface }]}
                >
                  Set Due Date & Time
                </Text>
              </View>

              {/* Month Navigation Row */}
              <View style={styles.monthHeaderRow}>
                <Pressable
                  onPress={prevMonth}
                  style={[
                    styles.navArrow,
                    { backgroundColor: colors.surfaceVariant },
                  ]}
                >
                  <AppIcon
                    name="chevron-back"
                    size={18}
                    color={colors.onSurfaceVariant}
                  />
                </Pressable>

                <Text
                  style={[styles.monthYearText, { color: colors.onSurface }]}
                >
                  {MONTH_NAMES[pickerMonth]} {pickerYear}
                </Text>

                <Pressable
                  onPress={nextMonth}
                  style={[
                    styles.navArrow,
                    { backgroundColor: colors.surfaceVariant },
                  ]}
                >
                  <AppIcon
                    name="chevron-forward"
                    size={18}
                    color={colors.onSurfaceVariant}
                  />
                </Pressable>
              </View>

              {/* Day of Week Headers */}
              <View style={styles.calendarGrid}>
                {DAY_NAMES.map((name) => (
                  <Text
                    key={name}
                    style={[
                      styles.dayHeaderCell,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    {name}
                  </Text>
                ))}

                {/* Blank days before month start */}
                {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                  <View key={`empty-${i}`} style={styles.dayCell} />
                ))}

                {/* Days of current month */}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const dayNum = i + 1;
                  const isSelected = dayNum === pickerDay;
                  return (
                    <Pressable
                      key={`day-${dayNum}`}
                      style={[
                        styles.dayCell,
                        isSelected && {
                          backgroundColor: colors.primary,
                          borderRadius: 20,
                        },
                      ]}
                      onPress={() => setPickerDay(dayNum)}
                    >
                      <Text
                        style={[
                          styles.dayText,
                          {
                            color: isSelected
                              ? colors.onPrimary
                              : colors.onSurface,
                            fontWeight: isSelected ? "700" : "500",
                          },
                        ]}
                      >
                        {dayNum}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Time Section */}
              <View
                style={[
                  styles.timeSection,
                  { borderTopColor: colors.outlineVariant || colors.outline },
                ]}
              >
                <Text
                  style={[
                    styles.timeSectionTitle,
                    { color: colors.onSurfaceVariant },
                  ]}
                >
                  Time
                </Text>

                <View style={styles.timeRow}>
                  {/* Hour Control */}
                  <View style={styles.stepperBox}>
                    <Pressable
                      onPress={() => adjustHour(1)}
                      style={[
                        styles.stepperBtn,
                        { backgroundColor: colors.surfaceVariant },
                      ]}
                    >
                      <AppIcon
                        name="chevron-up"
                        size={16}
                        color={colors.onSurface}
                      />
                    </Pressable>
                    <Text
                      style={[styles.stepperVal, { color: colors.onSurface }]}
                    >
                      {String(pickerHour).padStart(2, "0")}
                    </Text>
                    <Pressable
                      onPress={() => adjustHour(-1)}
                      style={[
                        styles.stepperBtn,
                        { backgroundColor: colors.surfaceVariant },
                      ]}
                    >
                      <AppIcon
                        name="chevron-down"
                        size={16}
                        color={colors.onSurface}
                      />
                    </Pressable>
                  </View>

                  <Text
                    style={[styles.timeSeparator, { color: colors.onSurface }]}
                  >
                    :
                  </Text>

                  {/* Minute Control */}
                  <View style={styles.stepperBox}>
                    <Pressable
                      onPress={() => adjustMinute(5)}
                      style={[
                        styles.stepperBtn,
                        { backgroundColor: colors.surfaceVariant },
                      ]}
                    >
                      <AppIcon
                        name="chevron-up"
                        size={16}
                        color={colors.onSurface}
                      />
                    </Pressable>
                    <Text
                      style={[styles.stepperVal, { color: colors.onSurface }]}
                    >
                      {String(pickerMinute).padStart(2, "0")}
                    </Text>
                    <Pressable
                      onPress={() => adjustMinute(-5)}
                      style={[
                        styles.stepperBtn,
                        { backgroundColor: colors.surfaceVariant },
                      ]}
                    >
                      <AppIcon
                        name="chevron-down"
                        size={16}
                        color={colors.onSurface}
                      />
                    </Pressable>
                  </View>

                  {/* AM/PM Switch */}
                  <View
                    style={[
                      styles.amPmContainer,
                      {
                        backgroundColor: colors.surfaceVariant,
                        borderColor: colors.outline,
                      },
                    ]}
                  >
                    <Pressable
                      onPress={() => setPickerAmPm("AM")}
                      style={[
                        styles.amPmSegment,
                        pickerAmPm === "AM" && {
                          backgroundColor: colors.primary,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.amPmText,
                          {
                            color:
                              pickerAmPm === "AM"
                                ? colors.onPrimary
                                : colors.onSurfaceVariant,
                            fontWeight: pickerAmPm === "AM" ? "700" : "500",
                          },
                        ]}
                      >
                        AM
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setPickerAmPm("PM")}
                      style={[
                        styles.amPmSegment,
                        pickerAmPm === "PM" && {
                          backgroundColor: colors.primary,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.amPmText,
                          {
                            color:
                              pickerAmPm === "PM"
                                ? colors.onPrimary
                                : colors.onSurfaceVariant,
                            fontWeight: pickerAmPm === "PM" ? "700" : "500",
                          },
                        ]}
                      >
                        PM
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {/* Quick Presets */}
                <View style={styles.presetsRow}>
                  <Pressable
                    style={[
                      styles.presetChip,
                      { backgroundColor: colors.secondaryContainer },
                    ]}
                    onPress={() => {
                      setPickerHour(11);
                      setPickerMinute(59);
                      setPickerAmPm("PM");
                    }}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        { color: colors.onSecondaryContainer },
                      ]}
                    >
                      11:59 PM
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.presetChip,
                      { backgroundColor: colors.secondaryContainer },
                    ]}
                    onPress={() => {
                      setPickerHour(5);
                      setPickerMinute(0);
                      setPickerAmPm("PM");
                    }}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        { color: colors.onSecondaryContainer },
                      ]}
                    >
                      5:00 PM
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.presetChip,
                      { backgroundColor: colors.secondaryContainer },
                    ]}
                    onPress={() => {
                      setPickerHour(9);
                      setPickerMinute(0);
                      setPickerAmPm("AM");
                    }}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        { color: colors.onSecondaryContainer },
                      ]}
                    >
                      9:00 AM
                    </Text>
                  </Pressable>
                </View>
              </View>

              {/* Action Buttons */}
              <View style={styles.modalActionButtons}>
                <Button mode="text" onPress={handleClear} textColor={colors.error}>
                  Clear
                </Button>
                <View style={{ flex: 1 }} />
                <Button mode="text" onPress={handleCancel}>
                  Cancel
                </Button>
                <Button mode="contained" onPress={handleConfirm}>
                  Done
                </Button>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 6,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  fieldCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  fieldPressable: {
    flex: 1,
  },
  leftRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  valueText: {
    fontSize: 15,
  },
  clearIconButton: {
    padding: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalContainer: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 16,
    padding: 18,
    maxHeight: "90%",
  },
  modalHeader: {
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  monthHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  navArrow: {
    padding: 8,
    borderRadius: 20,
  },
  monthYearText: {
    fontSize: 16,
    fontWeight: "700",
  },
  calendarGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
  },
  dayHeaderCell: {
    width: "14.28%",
    textAlign: "center",
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 8,
  },
  dayCell: {
    width: "14.28%",
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 2,
  },
  dayText: {
    fontSize: 14,
  },
  timeSection: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  timeSectionTitle: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 8,
    textTransform: "uppercase",
  },
  timeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  stepperBox: {
    alignItems: "center",
    width: 52,
  },
  stepperBtn: {
    padding: 6,
    borderRadius: 8,
    width: "100%",
    alignItems: "center",
  },
  stepperVal: {
    fontSize: 20,
    fontWeight: "700",
    paddingVertical: 4,
  },
  timeSeparator: {
    fontSize: 22,
    fontWeight: "700",
  },
  amPmContainer: {
    flexDirection: "column",
    borderRadius: 8,
    borderWidth: 1,
    overflow: "hidden",
    marginLeft: 10,
  },
  amPmSegment: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: "center",
  },
  amPmText: {
    fontSize: 13,
  },
  presetsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    marginTop: 12,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: "600",
  },
  modalActionButtons: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 18,
  },
});
