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

export const BOARD_DECLINE = {
  full: 'We are full on those dates',
  closed: 'We are closed on those dates',
  cannot_take: 'We cannot take this animal',
  other: 'Other reason',
};

export function boardStatus(b, forShelter) {
  switch (b.status) {
    case 'requested': return forShelter ? 'New request' : 'Waiting for the shelter';
    case 'accepted': return 'Accepted';
    case 'completed': return 'Completed';
    case 'declined': return 'Declined by the shelter';
    default: return 'Cancelled';
  }
}

// Dates are YYYY-MM-DD strings handled as local dates so a day never shifts.
function parseIso(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDaysIso(iso, days) {
  const d = parseIso(iso);
  d.setDate(d.getDate() + days);
  const pad = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

export function nightsBetween(startIso, endIso) {
  const ms = parseIso(endIso) - parseIso(startIso);
  return Math.max(Math.round(ms / 86400000), 1);
}

export const HANDOFF_DECLINE = {
  full: 'We are full',
  cannot_take: 'We cannot take this animal',
  too_far: 'Too far for us',
  other: 'Other reason',
};

export function handoffStatus(h, forShelter) {
  switch (h.status) {
    case 'requested': return forShelter ? 'New request' : 'Waiting for the shelter';
    case 'accepted': return forShelter ? 'Accepted, animal on the way' : 'Shelter accepted';
    case 'completed': return 'Animal arrived';
    case 'declined': return 'Declined';
    default: return 'Cancelled';
  }
}
