// A holiday with no brandIds applies to every brand. Whether a brand actually closes
// depends on each process's calendar (365-day processes keep running).
const ALPHA_DELTA = ['brd-glw', 'brd-urn', 'brd-pnp', 'brd-brh', 'brd-zst', 'brd-nmb', 'brd-clc', 'brd-blb'];

export const holidays = [
  { id: 'hol-xmas-26', name: 'Christmas Day', date: '2026-12-25', type: 'National', brandIds: [], description: 'National public holiday.' },
  { id: 'hol-ny-27', name: "New Year's Day", date: '2027-01-01', type: 'Company', brandIds: [], description: 'Company-declared holiday. 365-day processes stay staffed; those employees earn a comp-off.' },
  { id: 'hol-sankranti-27', name: 'Makar Sankranti', date: '2027-01-14', type: 'Regional', brandIds: ALPHA_DELTA, description: 'Regional holiday for Maharashtra-based client accounts (Alpha and Delta brands).' },
  { id: 'hol-republic-27', name: 'Republic Day', date: '2027-01-26', type: 'National', brandIds: [], description: 'National public holiday.' },
  { id: 'hol-holi-27', name: 'Holi', date: '2027-03-22', type: 'National', brandIds: [], description: 'National public holiday.' },
];
