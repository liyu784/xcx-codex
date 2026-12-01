const { BusinessError } = require('../shared/errors');
const { toTimestamp } = require('./order-view');

function encodeCursor(order) {
  const content = JSON.stringify({
    createdAt: toTimestamp(order.createdAt),
    orderId: order._id
  });
  return Buffer.from(content, 'utf8').toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function decodeCursor(cursor) {
  if (cursor === null) return null;
  try {
    if (typeof cursor !== 'string' || cursor.length > 128) {
      throw new Error('游标格式错误');
    }
    const normalized = cursor.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
    const parsed = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
    if (!Number.isSafeInteger(parsed.createdAt) || parsed.createdAt < 0 ||
      typeof parsed.orderId !== 'string' || !parsed.orderId || parsed.orderId.length > 64) {
      throw new Error('游标内容错误');
    }
    return {
      createdAt: new Date(parsed.createdAt),
      orderId: parsed.orderId
    };
  } catch (error) {
    throw new BusinessError('INVALID_PARAMS', '分页游标无效');
  }
}

module.exports = {
  encodeCursor,
  decodeCursor
};
