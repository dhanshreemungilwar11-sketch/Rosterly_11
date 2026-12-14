// 32 employees across 5 pods. Weekday numbers: 0 = Sunday … 6 = Saturday.
// skills = processes the person is trained on (used for backup eligibility).
// baseLoad = % of the day spent on non-queue duties (pod leads supervise).
// availability = calendar id for the days the person can work at all.
const ALL = ['cs', 'acc', 'ret', 'ndr', 'oms', 'esc'];

const e = (n, name, podId, role, skills, preferredOffDays, extra = {}) => {
  const id = `emp-${String(n).padStart(2, '0')}`;
  const [first, last] = name.toLowerCase().split(' ');
  return {
    id,
    code: `EMP-${String(n).padStart(3, '0')}`,
    name,
    email: `${first}.${last}@orbitcx.io`,
    podId,
    role,
    skills,
    preferredOffDays,
    baseLoad: role === 'Pod Lead' ? 45 : 0,
    availability: 'ALL_DAYS',
    weeklyOffs: null, // null = company default
    status: 'active',
    joinDate: extra.joinDate || '2024-06-03',
    phone: extra.phone || `+91 98${String(10000000 + n * 7919).slice(0, 8)}`,
    location: extra.location || 'Pune',
    ...extra,
  };
};

export const employees = [
  // Alpha
  e(1, 'Ananya Iyer', 'pod-alpha', 'Pod Lead', ALL, [6], { joinDate: '2022-03-14' }),
  e(2, 'Sneha Kulkarni', 'pod-alpha', 'Associate', ['cs', 'ret', 'acc'], [3], { joinDate: '2024-01-08' }),
  e(3, 'Rahul Verma', 'pod-alpha', 'Senior Associate', ['cs', 'ret', 'esc'], [1], { joinDate: '2023-05-22' }),
  e(4, 'Pooja Nambiar', 'pod-alpha', 'Associate', ['acc', 'ndr', 'cs'], [0], { joinDate: '2024-09-02' }),
  e(5, 'Rohan Mehta', 'pod-alpha', 'Senior Associate', ['cs', 'acc', 'ndr', 'oms'], [0], { joinDate: '2023-02-13' }),
  e(6, 'Ishita Jain', 'pod-alpha', 'Associate', ['cs', 'acc'], [0], { joinDate: '2025-02-17' }),
  e(7, 'Aditya Rao', 'pod-alpha', 'Associate', ['cs', 'oms', 'ndr'], [2], { joinDate: '2024-11-11' }),
  // Beta
  e(8, 'Vikram Singh', 'pod-beta', 'Pod Lead', ALL, [0], { joinDate: '2021-11-01', location: 'Nagpur' }),
  e(9, 'Nikhil Joshi', 'pod-beta', 'Associate', ['cs', 'esc'], [2], { joinDate: '2024-04-15', location: 'Nagpur' }),
  e(10, 'Tanvi Shah', 'pod-beta', 'Associate', ['cs', 'ret'], [4], { joinDate: '2024-07-01', location: 'Nagpur' }),
  e(11, 'Karan Malhotra', 'pod-beta', 'Senior Associate', ['cs', 'esc', 'oms'], [6], { joinDate: '2023-08-07', location: 'Nagpur' }),
  e(12, 'Divya Menon', 'pod-beta', 'Associate', ['cs', 'ret', 'ndr'], [0], { joinDate: '2024-03-18', location: 'Nagpur' }),
  e(13, 'Siddharth Nair', 'pod-beta', 'Associate', ['cs', 'acc'], [6], { joinDate: '2025-01-06', location: 'Nagpur' }),
  e(14, 'Neha Agarwal', 'pod-beta', 'Senior Associate', ['cs', 'oms', 'ndr'], [3], { joinDate: '2023-10-09', location: 'Nagpur' }),
  // Gamma
  e(15, 'Meera Pillai', 'pod-gamma', 'Pod Lead', ALL, [6], { joinDate: '2022-01-17', location: 'Mumbai' }),
  e(16, 'Varun Kapoor', 'pod-gamma', 'Senior Associate', ['cs', 'esc'], [5], { joinDate: '2023-04-03', location: 'Mumbai' }),
  e(17, 'Riya Sharma', 'pod-gamma', 'Associate', ['esc', 'oms', 'cs'], [0], { joinDate: '2024-06-24', location: 'Mumbai' }),
  e(18, 'Harsh Vardhan', 'pod-gamma', 'Associate', ['cs', 'acc', 'ret'], [0], { joinDate: '2024-10-14', location: 'Mumbai' }),
  e(19, 'Aman Gupta', 'pod-gamma', 'Associate', ['cs', 'acc', 'ret'], [4], { joinDate: '2024-02-05', location: 'Mumbai' }),
  e(20, 'Shruti Bhatt', 'pod-gamma', 'Associate', ['cs', 'ndr', 'acc'], [0], { joinDate: '2025-03-10', location: 'Mumbai' }),
  // Delta
  e(21, 'Arjun Deshmukh', 'pod-delta', 'Pod Lead', ['cs', 'acc', 'ret', 'ndr', 'oms'], [6], { joinDate: '2022-06-20' }),
  e(22, 'Prakash Kumar', 'pod-delta', 'Associate', ['cs', 'ndr'], [0], { joinDate: '2024-05-13' }),
  e(23, 'Sakshi Patil', 'pod-delta', 'Senior Associate', ['cs', 'ret', 'esc'], [3], { joinDate: '2023-07-31' }),
  e(24, 'Manish Tiwari', 'pod-delta', 'Associate', ['cs', 'oms', 'ret'], [0], { joinDate: '2024-08-19' }),
  e(25, 'Anjali Desai', 'pod-delta', 'Associate', ['cs', 'acc'], [5], { joinDate: '2025-01-20' }),
  e(26, 'Farhan Qureshi', 'pod-delta', 'Relief Associate', ['cs', 'acc', 'ndr'], [2], { joinDate: '2024-12-02' }),
  // Omega
  e(27, 'Kavya Reddy', 'pod-omega', 'Pod Lead', ALL, [6], { joinDate: '2022-09-05', location: 'Hyderabad' }),
  e(28, 'Yash Thakur', 'pod-omega', 'Associate', ['cs', 'acc', 'ndr'], [0], { joinDate: '2024-04-01', location: 'Hyderabad' }),
  e(29, 'Simran Kaur', 'pod-omega', 'Associate', ['cs', 'oms'], [1], { joinDate: '2024-09-16', location: 'Hyderabad' }),
  e(30, 'Rajat Saxena', 'pod-omega', 'Associate', ['cs', 'ret'], [4], { joinDate: '2024-01-22', location: 'Hyderabad' }),
  e(31, 'Deepika Chauhan', 'pod-omega', 'Senior Associate', ['cs', 'acc', 'esc'], [0], { joinDate: '2023-03-27', location: 'Hyderabad' }),
  e(32, 'Tara Fernandes', 'pod-omega', 'Relief Associate', ['cs', 'oms', 'ret', 'acc'], [3], { joinDate: '2025-04-07', location: 'Hyderabad', availability: 'MON_FRI' }),
];
