// Staff workflow and relationship fields can only originate in the CRM.
export function publicQuoteConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return config;
  const clean = { ...config };
  for (const key of ['manualCustomerId', 'manualAdminId', 'manualRequestFingerprint',
    'manualPaymentPlan', 'manualBookingSource', 'sourceEnquiryId', 'bookingContactRoles']) {
    delete clean[key];
  }
  return clean;
}
