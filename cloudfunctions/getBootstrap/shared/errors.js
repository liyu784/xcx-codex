const { fail } = require('./response');

class BusinessError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BusinessError';
    this.code = code;
  }
}

function sanitizeLogReason(error) {
  const reason = error && error.message ? error.message : '未知错误';
  return String(reason)
    .replace(/(access[_-]?token|secret|password|private[_-]?key|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=[已隐藏]')
    .replace(/AKIA[0-9A-Z]{16}/g, '[已隐藏]')
    .slice(0, 500);
}

function handleError(error, details = {}) {
  const isBusinessError = error instanceof BusinessError;
  const code = isBusinessError ? error.code : 'INTERNAL_ERROR';
  const message = isBusinessError ? error.message : '服务暂时不可用，请稍后重试';
  const logEntry = {
    functionName: details.functionName || 'unknown',
    code,
    reason: sanitizeLogReason(error)
  };

  if (details.orderId) {
    logEntry.orderId = details.orderId;
  }

  console.error(`[云函数错误] ${JSON.stringify(logEntry)}`);
  return fail(code, message);
}

module.exports = {
  BusinessError,
  handleError,
  sanitizeLogReason
};

