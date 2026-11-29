// Stable reasons allow the UI to distinguish customer allowances and service failures.
export function aiLimitNotice(reason) {
  switch (reason) {
    case 'session_limit': return { code: 'session_limit', error: 'Your guided AI request allowance has been reached for now. You can still prepare and submit a project using the structured checklist.', customerLimit: true };
    case 'photo_limit': return { code: 'photo_limit', error: 'Your guided AI photo allowance has been reached. You can still continue with the structured checklist and keep your attached photo for the provider.', customerLimit: true };
    case 'monthly_budget': return { code: 'monthly_budget', error: 'The platform AI allowance is temporarily exhausted. You can still prepare and submit your project without live AI. Buying a plan will not resolve this platform limit.', customerLimit: false };
    default: return { code: 'service_unavailable', error: 'Live AI assessment is temporarily unavailable. You can continue using the structured checklist.', customerLimit: false };
  }
}
