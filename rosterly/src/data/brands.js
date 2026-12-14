// 20 fictional D2C brands. 17 are run by one dedicated employee (85%),
// 3 have a small team: Glowberry (split + shared processes), FitFuel (3 people
// sharing a CS queue that needs 2 seats) and Auralite (3 people, one also runs
// Mindful Mornings).
export const brands = [
  { id: 'brd-glw', code: 'GLW', name: 'Glowberry Skincare', podId: 'pod-alpha', industry: 'Beauty & personal care', tier: 'Growth', status: 'active', since: '2023-06-01', accountManager: 'Ananya Iyer' },
  { id: 'brd-urn', code: 'URN', name: 'UrbanNest Home', podId: 'pod-alpha', industry: 'Home & living', tier: 'Growth', status: 'active', since: '2023-02-15' },
  { id: 'brd-pnp', code: 'PNP', name: 'Petal & Pine', podId: 'pod-alpha', industry: 'Gifting', tier: 'Starter', status: 'active', since: '2025-02-20' },
  { id: 'brd-brh', code: 'BRH', name: 'Brewhaus Coffee', podId: 'pod-alpha', industry: 'Food & beverage', tier: 'Starter', status: 'active', since: '2024-11-15' },
  { id: 'brd-ftf', code: 'FTF', name: 'FitFuel Nutrition', podId: 'pod-beta', industry: 'Health & nutrition', tier: 'Enterprise', status: 'active', since: '2023-04-10' },
  { id: 'brd-lmc', code: 'LMC', name: 'Loomcraft Apparel', podId: 'pod-beta', industry: 'Fashion', tier: 'Growth', status: 'active', since: '2024-03-20' },
  { id: 'brd-kdt', code: 'KDT', name: 'Kiddo Tales', podId: 'pod-beta', industry: 'Kids & toys', tier: 'Starter', status: 'active', since: '2025-01-08' },
  { id: 'brd-spt', code: 'SPT', name: 'Spicetrail Foods', podId: 'pod-beta', industry: 'Packaged food', tier: 'Growth', status: 'active', since: '2023-10-12' },
  { id: 'brd-aur', code: 'AUR', name: 'Auralite Electronics', podId: 'pod-gamma', industry: 'Consumer electronics', tier: 'Enterprise', status: 'active', since: '2023-04-05' },
  { id: 'brd-vlh', code: 'VLH', name: 'Velvet Hue Cosmetics', podId: 'pod-gamma', industry: 'Beauty & personal care', tier: 'Growth', status: 'active', since: '2024-02-07' },
  { id: 'brd-trt', code: 'TRT', name: 'Terra Threads', podId: 'pod-gamma', industry: 'Sustainable fashion', tier: 'Starter', status: 'active', since: '2025-03-12' },
  { id: 'brd-mfm', code: 'MFM', name: 'Mindful Mornings', podId: 'pod-gamma', industry: 'Wellness', tier: 'Starter', status: 'active', since: '2024-10-16' },
  { id: 'brd-zst', code: 'ZST', name: 'Zestly Beverages', podId: 'pod-delta', industry: 'Beverages', tier: 'Growth', status: 'active', since: '2024-05-15' },
  { id: 'brd-nmb', code: 'NMB', name: 'Nimbus Sleep', podId: 'pod-delta', industry: 'Mattresses & sleep', tier: 'Growth', status: 'active', since: '2023-08-01' },
  { id: 'brd-clc', code: 'CLC', name: 'Crafted Leather Co.', podId: 'pod-delta', industry: 'Accessories', tier: 'Starter', status: 'active', since: '2024-08-21' },
  { id: 'brd-blb', code: 'BLB', name: 'Bloom Botanics', podId: 'pod-delta', industry: 'Plants & gardening', tier: 'Starter', status: 'active', since: '2025-01-22' },
  { id: 'brd-hhd', code: 'HHD', name: 'Hearth & Home Decor', podId: 'pod-omega', industry: 'Home décor', tier: 'Growth', status: 'active', since: '2024-04-03' },
  { id: 'brd-pwp', code: 'PWP', name: 'PawPal Pet Care', podId: 'pod-omega', industry: 'Pet care', tier: 'Growth', status: 'active', since: '2024-09-18' },
  { id: 'brd-slw', code: 'SLW', name: 'Solace Wellness', podId: 'pod-omega', industry: 'Wellness', tier: 'Starter', status: 'active', since: '2024-01-24' },
  { id: 'brd-tbo', code: 'TBO', name: 'Trailblaze Outdoors', podId: 'pod-omega', industry: 'Outdoor gear', tier: 'Growth', status: 'active', since: '2023-03-29' },
];

// A brand-process is the unit that needs coverage: its own calendar, shift,
// minimum staff (with optional weekday overrides) and per-seat load.
const bp = (brand, proc, calendarId, opts = {}) => ({
  id: `bp-${brand}-${proc}`,
  brandId: `brd-${brand}`,
  processId: proc,
  calendarId,
  shiftId: opts.shiftId || 'GEN',
  minStaff: opts.minStaff ?? 1,
  dayMins: opts.dayMins || {},
  load: opts.load ?? { cs: 55, acc: 25, ret: 25, ndr: 20, oms: 25, esc: 20 }[proc],
  active: true,
  notes: opts.notes || '',
});

export const brandProcesses = [
  // Alpha
  bp('glw', 'cs', 'ALL_DAYS', { dayMins: { 1: 2 }, notes: 'Monday backlog after the weekend needs two agents.' }),
  bp('glw', 'ret', 'MON_SAT'),
  bp('glw', 'acc', 'NO_HOLIDAYS'),
  bp('glw', 'ndr', 'MON_SAT'),
  bp('urn', 'cs', 'ALL_DAYS', { notes: 'Client SLA: 365-day support including holidays.' }),
  bp('urn', 'acc', 'NO_HOLIDAYS'),
  bp('urn', 'ndr', 'MON_SAT'),
  bp('pnp', 'cs', 'MON_SAT'),
  bp('pnp', 'acc', 'MON_SAT'),
  bp('brh', 'cs', 'NO_HOLIDAYS'),
  bp('brh', 'oms', 'MON_SAT'),
  // Beta
  bp('ftf', 'cs', 'ALL_DAYS', { shiftId: 'MOR', minStaff: 2, dayMins: { 0: 1 }, notes: 'High volume: two seats daily, one on Sundays.' }),
  bp('ftf', 'esc', 'MON_FRI'),
  bp('lmc', 'cs', 'MON_SAT'),
  bp('lmc', 'ret', 'MON_FRI'),
  bp('lmc', 'ndr', 'MON_SAT'),
  bp('kdt', 'cs', 'ALL_DAYS'),
  bp('kdt', 'acc', 'NO_HOLIDAYS'),
  bp('spt', 'cs', 'NO_HOLIDAYS'),
  bp('spt', 'oms', 'NO_HOLIDAYS'),
  bp('spt', 'ndr', 'MON_SAT'),
  // Gamma
  bp('aur', 'cs', 'ALL_DAYS', { load: 70, notes: 'Largest queue in the pod.' }),
  bp('aur', 'esc', 'MON_SAT'),
  bp('aur', 'oms', 'MON_SAT'),
  bp('aur', 'acc', 'NO_HOLIDAYS'),
  bp('vlh', 'cs', 'NO_HOLIDAYS'),
  bp('vlh', 'acc', 'NO_HOLIDAYS'),
  bp('vlh', 'ret', 'MON_SAT'),
  bp('trt', 'cs', 'MON_SAT'),
  bp('trt', 'ndr', 'MON_SAT'),
  bp('mfm', 'cs', 'MON_FRI', { load: 45 }),
  bp('mfm', 'acc', 'MON_FRI'),
  // Delta
  bp('zst', 'cs', 'ALL_DAYS', { shiftId: 'MOR' }),
  bp('zst', 'ndr', 'NO_HOLIDAYS', { shiftId: 'MOR' }),
  bp('nmb', 'cs', 'ALL_DAYS'),
  bp('nmb', 'ret', 'MON_SAT'),
  bp('nmb', 'esc', 'MON_FRI'),
  bp('clc', 'cs', 'MON_SAT'),
  bp('clc', 'oms', 'MON_SAT'),
  bp('blb', 'cs', 'NO_HOLIDAYS'),
  bp('blb', 'acc', 'NO_HOLIDAYS'),
  // Omega
  bp('hhd', 'cs', 'MON_SAT'),
  bp('hhd', 'acc', 'MON_SAT'),
  bp('hhd', 'ndr', 'MON_SAT'),
  bp('pwp', 'cs', 'ALL_DAYS'),
  bp('pwp', 'oms', 'NO_HOLIDAYS'),
  bp('slw', 'cs', 'NO_HOLIDAYS'),
  bp('slw', 'ret', 'NO_HOLIDAYS'),
  bp('tbo', 'cs', 'MON_SAT', { shiftId: 'MOR' }),
  bp('tbo', 'acc', 'MON_FRI'),
  bp('tbo', 'esc', 'MON_SAT', { shiftId: 'EVE', notes: 'Social escalations peak in the evening.' }),
];

// Who works on what. allocation omitted = the process seat load.
const a = (emp, bpId) => ({ id: `asg-${emp}-${bpId.slice(3)}`, employeeId: `emp-${emp}`, bpId });

export const assignments = [
  // Glowberry: Sneha + Rahul share CS; Rahul also runs Retention; Pooja runs ACC + NDR.
  a('02', 'bp-glw-cs'), a('03', 'bp-glw-cs'), a('03', 'bp-glw-ret'), a('04', 'bp-glw-acc'), a('04', 'bp-glw-ndr'),
  // Single-resource brands (one dedicated owner for every process)
  a('05', 'bp-urn-cs'), a('05', 'bp-urn-acc'), a('05', 'bp-urn-ndr'),
  a('06', 'bp-pnp-cs'), a('06', 'bp-pnp-acc'),
  a('07', 'bp-brh-cs'), a('07', 'bp-brh-oms'),
  // FitFuel: three agents share one CS queue that needs two seats; Karan also handles escalations.
  a('09', 'bp-ftf-cs'), a('10', 'bp-ftf-cs'), a('11', 'bp-ftf-cs'), a('11', 'bp-ftf-esc'),
  a('12', 'bp-lmc-cs'), a('12', 'bp-lmc-ret'), a('12', 'bp-lmc-ndr'),
  a('13', 'bp-kdt-cs'), a('13', 'bp-kdt-acc'),
  a('14', 'bp-spt-cs'), a('14', 'bp-spt-oms'), a('14', 'bp-spt-ndr'),
  // Auralite: Varun on CS, Riya on ESC + OMS, Harsh on ACC (Harsh also owns Mindful Mornings).
  a('16', 'bp-aur-cs'), a('17', 'bp-aur-esc'), a('17', 'bp-aur-oms'), a('18', 'bp-aur-acc'),
  a('18', 'bp-mfm-cs'), a('18', 'bp-mfm-acc'),
  a('19', 'bp-vlh-cs'), a('19', 'bp-vlh-acc'), a('19', 'bp-vlh-ret'),
  a('20', 'bp-trt-cs'), a('20', 'bp-trt-ndr'),
  a('22', 'bp-zst-cs'), a('22', 'bp-zst-ndr'),
  a('23', 'bp-nmb-cs'), a('23', 'bp-nmb-ret'), a('23', 'bp-nmb-esc'),
  a('24', 'bp-clc-cs'), a('24', 'bp-clc-oms'),
  a('25', 'bp-blb-cs'), a('25', 'bp-blb-acc'),
  a('28', 'bp-hhd-cs'), a('28', 'bp-hhd-acc'), a('28', 'bp-hhd-ndr'),
  a('29', 'bp-pwp-cs'), a('29', 'bp-pwp-oms'),
  a('30', 'bp-slw-cs'), a('30', 'bp-slw-ret'),
  a('31', 'bp-tbo-cs'), a('31', 'bp-tbo-acc'), a('31', 'bp-tbo-esc'),
];
