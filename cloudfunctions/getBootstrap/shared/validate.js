const { BusinessError } = require('./errors');

function invalid(message) {
  throw new BusinessError('INVALID_PARAMS', message);
}

function assertObject(value, fieldName = '参数') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    invalid(`${fieldName}必须为对象`);
  }
  return value;
}

function assertNonEmptyString(value, fieldName, maxLength = 100) {
  if (typeof value !== 'string' || !value.trim()) {
    invalid(`${fieldName}不能为空`);
  }
  const normalized = value.trim();
  if (normalized.length > maxLength) {
    invalid(`${fieldName}不能超过 ${maxLength} 个字符`);
  }
  return normalized;
}

function assertInteger(value, fieldName, options = {}) {
  const min = options.min === undefined ? 0 : options.min;
  const max = options.max === undefined ? Number.MAX_SAFE_INTEGER : options.max;
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    invalid(`${fieldName}必须是 ${min} 至 ${max} 之间的整数`);
  }
  return value;
}

function parsePagination(params = {}, options = {}) {
  assertObject(params);
  const defaultLimit = options.defaultLimit || 20;
  const maxLimit = options.maxLimit || 50;
  const limit = params.limit === undefined || params.limit === null
    ? defaultLimit
    : assertInteger(params.limit, '分页数量', { min: 1, max: maxLimit });
  let cursor = null;

  if (params.cursor !== undefined && params.cursor !== null) {
    cursor = assertNonEmptyString(params.cursor, '分页游标', 128);
  }

  return { cursor, limit };
}

module.exports = {
  assertObject,
  assertNonEmptyString,
  assertInteger,
  parsePagination
};

