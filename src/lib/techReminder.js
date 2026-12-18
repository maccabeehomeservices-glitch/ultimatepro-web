// David 2026-12-18 (3): "Remind the tech" is one time for the whole company, set on
// Settings > Notifications and shown on each tech's profile. Mirrors Android.
// Stored as booking_settings.tech_reminder_minutes via GET/PUT /settings/tech-reminder.
export const TECH_REMINDER_OPTIONS = [
  { value: 0, label: 'Off' },
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 60, label: '1 hour' },
  { value: 120, label: '2 hours' },
];

export function techReminderLabel(minutes) {
  const o = TECH_REMINDER_OPTIONS.find(x => x.value === Number(minutes || 0));
  return o ? o.label : 'Off';
}

// "30 min, by Push, Email" / "Off"
export function reminderLine(minutes, channels) {
  if (!Number(minutes)) return 'Off';
  return `${techReminderLabel(minutes)} before, by ${channels || 'nothing yet'}`;
}
