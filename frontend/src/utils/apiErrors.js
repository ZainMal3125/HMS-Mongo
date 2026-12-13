/**
 * Parses an Axios error from the HMS backend into a top-level message
 * and a field-keyed map of validation errors from `details[]`.
 */
export function parseApiError(err, fallbackMessage = 'Request failed. Please try again.') {
  const responseData = err?.response?.data;
  const fieldErrors = {};

  if (Array.isArray(responseData?.details)) {
    for (const item of responseData.details) {
      if (item?.field && item?.message && !fieldErrors[item.field]) {
        fieldErrors[item.field] = item.message;
      }
    }
  }

  let message = responseData?.message || err?.message || fallbackMessage;

  // Map common 409 conflict messages to their corresponding fields when details[] is absent
  if (err?.response?.status === 409 && Object.keys(fieldErrors).length === 0) {
    const lower = String(message).toLowerCase();
    if (lower.includes('email')) {
      fieldErrors.email = message;
    } else if (lower.includes('license')) {
      fieldErrors.licenseNumber = message;
    } else if (lower.includes('code') && lower.includes('name')) {
      fieldErrors.code = message;
    } else if (lower.includes('medicine') && lower.includes('name')) {
      fieldErrors.name = message;
    }
  }

  if (Object.keys(fieldErrors).length > 0 && message === 'Validation failed') {
    const firstFieldError = Object.values(fieldErrors)[0];
    message = `Please fix the highlighted errors (${firstFieldError}).`;
  }

  return { message, fieldErrors };
}
