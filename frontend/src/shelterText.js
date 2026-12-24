export const ANIMAL_LABELS = { dog: 'Dogs', cat: 'Cats', other: 'Other animals' };

export const FACILITY_OPTIONS = [
  'Indoor kennels',
  'Outdoor play area',
  'Air conditioning',
  'Daily walks',
  'Vet on call',
  'Grooming',
  'Daily photo updates',
  '24-hour care',
];

export function price(value) {
  return value == null ? 'Ask the shelter' : 'Rs. ' + Number(value).toLocaleString('en-US') + ' per day';
}
