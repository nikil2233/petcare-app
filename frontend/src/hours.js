// Opening hours: {"mon": ["09:00","17:00"], "sun": null}. Times are Sri Lanka time.
export const DAYS = [
  { id: 'mon', label: 'Monday' },
  { id: 'tue', label: 'Tuesday' },
  { id: 'wed', label: 'Wednesday' },
  { id: 'thu', label: 'Thursday' },
  { id: 'fri', label: 'Friday' },
  { id: 'sat', label: 'Saturday' },
  { id: 'sun', label: 'Sunday' },
];

const KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function colomboNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t).value;
  return { day: get('weekday').slice(0, 3).toLowerCase(), time: get('hour').replace('24', '00') + ':' + get('minute') };
}

// Returns null when the clinic has not set hours, otherwise {open, text}.
export function openStatus(hours, now = new Date()) {
  if (!hours || Object.keys(hours).length === 0) return null;
  const { day, time } = colomboNow(now);
  const today = hours[day];
  if (today && time >= today[0] && time < today[1]) {
    return { open: true, text: 'Open now, closes ' + today[1] };
  }
  if (today && time < today[0]) return { open: false, text: 'Closed, opens today ' + today[0] };
  for (let i = 1; i <= 7; i += 1) {
    const key = KEYS[(KEYS.indexOf(day) + i) % 7];
    if (hours[key]) {
      const label = DAYS.find((d) => d.id === key).label;
      return { open: false, text: 'Closed, opens ' + (i === 1 ? 'tomorrow' : label) + ' ' + hours[key][0] };
    }
  }
  return { open: false, text: 'Closed' };
}
