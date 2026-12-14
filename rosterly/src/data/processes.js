// Operational processes. `defaultLoad` is the % of one person's day a seat usually takes.
export const processes = [
  { id: 'cs', code: 'CS', name: 'Customer Support', description: 'Inbound tickets, chat and calls: order status, returns, product questions.', color: '#338ced', defaultLoad: 55, defaultCalendarId: 'ALL_DAYS', status: 'active' },
  { id: 'acc', code: 'ACC', name: 'Abandoned Cart Conversion', description: 'Outbound calls and WhatsApp nudges to shoppers who left items in cart.', color: '#e76624', defaultLoad: 25, defaultCalendarId: 'NO_HOLIDAYS', status: 'active' },
  { id: 'ret', code: 'RET', name: 'Retention', description: 'Win-back, subscription saves and repeat-purchase campaigns.', color: '#00a888', defaultLoad: 25, defaultCalendarId: 'MON_SAT', status: 'active' },
  { id: 'ndr', code: 'NDR', name: 'Non-Delivery Report', description: 'Failed-delivery follow-ups with customers and courier partners.', color: '#d28e05', defaultLoad: 20, defaultCalendarId: 'MON_SAT', status: 'active' },
  { id: 'oms', code: 'OMS', name: 'Order Management', description: 'Order edits, cancellations, address fixes and RTO prevention.', color: '#e24d8b', defaultLoad: 25, defaultCalendarId: 'MON_SAT', status: 'active' },
  { id: 'esc', code: 'ESC', name: 'Customer Escalations', description: 'Social media complaints, chargebacks and senior-level escalations.', color: '#9887ef', defaultLoad: 20, defaultCalendarId: 'MON_FRI', status: 'active' },
];

export const shifts = [
  { id: 'GEN', name: 'General', start: '09:00', end: '18:00' },
  { id: 'MOR', name: 'Morning', start: '07:00', end: '16:00' },
  { id: 'EVE', name: 'Evening', start: '14:00', end: '22:00' },
];
