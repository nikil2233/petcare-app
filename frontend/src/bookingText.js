export const REASONS = {
  checkup: 'Check-up',
  vaccination: 'Vaccination',
  sick: 'Not feeling well',
  grooming: 'Grooming',
  other: 'Something else',
};

export const SLOTS = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

export const SLOT_START = { morning: '09:00', afternoon: '14:00', evening: '18:00' };

export const APPT_DECLINE = {
  fully_booked: 'We are fully booked that day',
  closed: 'We are closed that day',
  cannot_treat: 'We cannot treat this animal',
  other: 'Other reason',
};

export function apptStatus(a, forClinic) {
  switch (a.status) {
    case 'requested': return forClinic ? 'New request' : 'Waiting for the clinic';
    case 'confirmed': return 'Confirmed';
    case 'completed': return 'Completed';
    case 'declined': return 'Declined by the clinic';
    default: return 'Cancelled';
  }
}

export function formatDay(isoDate) {
  // isoDate is YYYY-MM-DD; build it as a local date so the day never shifts.
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function formatDateTime(iso) {
  return new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function todayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
}
