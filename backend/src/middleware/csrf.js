const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function csrfProtection(req, res, next) {
  if (!STATE_CHANGING_METHODS.has(req.method)) {
    return next();
  }

  const allowedOrigin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173';
  const origin = req.headers.origin;
  const referer = req.headers.referer;

  if (origin) {
    if (origin !== allowedOrigin) {
      return res.status(403).json({ message: 'CSRF validation failed: invalid origin' });
    }
    return next();
  }

  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (refOrigin !== allowedOrigin) {
        return res.status(403).json({ message: 'CSRF validation failed: invalid referer' });
      }
      return next();
    } catch {
      return res.status(403).json({ message: 'CSRF validation failed: malformed referer' });
    }
  }

  return next();
}
