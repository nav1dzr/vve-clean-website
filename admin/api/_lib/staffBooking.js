// Match the enquiry-link guard in the database. Campaign names alone
// are not proof that a customer was chosen by a member of staff.
export function isStaffBooking(row) {
  return row?.first_source === 'admin_manual' && row.request_key == null;
}
