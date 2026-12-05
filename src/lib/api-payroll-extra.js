// Payroll hub calls that Android's PayrollScreens / ReimbursementsScreen / ProfitSimulatorScreen
// use (ApiService.kt "Payroll", "Reimbursements", "Profit simulator"). Same server routes,
// same params and bodies (backend/routes/payroll.js). Kept separate from lib/api.js.
import api from './api';

// Android buildPeriodParams: custom range sends from/to, everything else sends period.
export function buildPeriodParams(period, from, to) {
  if (period === 'custom' && from && to) return { from, to };
  return { period };
}

export const payrollExtraApi = {
  // GET /payroll/summary?period=|from=&to= -> { period: {from,to}, techs: [], totals: {} }
  getSummary: (params) => api.get('/payroll/summary', { params }),

  // GET /payroll/job-report?period=|from=&to=[&tech_id=] -> { period, jobs, totals, total, page, pages }
  getJobReport: (params) => api.get('/payroll/job-report', { params }),

  // POST /payroll/bonuses { user_id, amount, reason }
  addBonus: ({ user_id, amount, reason }) =>
    api.post('/payroll/bonuses', { user_id, amount, reason }),

  // POST /payroll/deductions { user_id, amount, reason, deduction_type }
  addDeduction: ({ user_id, amount, reason, deduction_type = 'other' }) =>
    api.post('/payroll/deductions', { user_id, amount, reason, deduction_type }),

  // GET /payroll/reimbursements?user_id=&status= -> bare array
  getReimbursements: (params = {}) => api.get('/payroll/reimbursements', { params }),

  // POST /payroll/reimbursements/:id/approve
  approveReimbursement: (id) => api.post(`/payroll/reimbursements/${id}/approve`),

  // POST /payroll/reimbursements/:id/pay
  payReimbursement: (id) => api.post(`/payroll/reimbursements/${id}/pay`),

  // POST /payroll/simulate { job_total, material_cost, material_sell_price, material_paid_by, tech_id, job_source }
  // -> { breakdown, note }
  simulate: (body) => api.post('/payroll/simulate', body),

  // GET /users/technicians (simulator tech picker, same as Android repo.getTechnicians)
  getTechnicians: () => api.get('/users/technicians'),
};

export default payrollExtraApi;
