// Leave types: planned | sick | compoff | unplanned. Status: pending | approved | rejected.
const l = (id, emp, type, startDate, endDate, status, reason, extra = {}) => ({
  id, employeeId: `emp-${emp}`, type, startDate, endDate, status, reason,
  requestedAt: extra.requestedAt || '2026-12-05', decidedAt: status === 'pending' ? null : extra.decidedAt || '2026-12-08',
  decidedBy: status === 'pending' ? null : 'Operations Manager', note: extra.note || '',
});

export const leaves = [
  l('lv-01', '05', 'compoff', '2027-01-08', '2027-01-08', 'approved', "Comp-off for working New Year's Day"),
  l('lv-02', '16', 'planned', '2027-01-11', '2027-01-13', 'approved', 'Family function in Jaipur'),
  l('lv-03', '23', 'planned', '2027-01-19', '2027-01-22', 'approved', "Sister's wedding", { requestedAt: '2026-11-20' }),
  l('lv-04', '29', 'sick', '2027-01-07', '2027-01-07', 'approved', 'Fever — doctor advised rest', { requestedAt: '2027-01-07', decidedAt: '2027-01-07' }),
  l('lv-05', '03', 'planned', '2027-01-20', '2027-01-20', 'approved', 'Bank and passport appointments'),
  l('lv-06', '09', 'planned', '2027-01-25', '2027-01-27', 'pending', 'Trip to Goa with family', { requestedAt: '2026-12-10' }),
  l('lv-07', '06', 'planned', '2027-01-15', '2027-01-15', 'pending', 'Medical appointment', { requestedAt: '2026-12-11' }),
  l('lv-08', '04', 'planned', '2027-01-28', '2027-01-29', 'pending', 'College convocation', { requestedAt: '2026-12-11' }),
  l('lv-09', '28', 'compoff', '2027-01-23', '2027-01-23', 'pending', 'Worked an extra Saturday during the December sale', { requestedAt: '2026-12-09' }),
  l('lv-10', '14', 'planned', '2027-01-27', '2027-01-28', 'rejected', 'Short break', { note: 'Spicetrail Republic Day sale runs Jan 26–28; please pick another week.' }),
  l('lv-11', '19', 'unplanned', '2027-01-05', '2027-01-05', 'approved', 'Power outage at home', { requestedAt: '2027-01-05', decidedAt: '2027-01-05' }),
  l('lv-12', '12', 'planned', '2026-12-28', '2026-12-31', 'approved', 'Year-end vacation', { requestedAt: '2026-11-15' }),
  l('lv-13', '32', 'planned', '2027-02-08', '2027-02-10', 'pending', 'Exams', { requestedAt: '2026-12-12' }),
];
