const crypto = require('crypto');
const { BusinessError } = require('./shared/errors');
const { LIMITS } = require('./constants');

function getOrderId(clientToken) {
  const hash = crypto.createHash('sha256').update(clientToken, 'utf8').digest('hex');
  return `order_${hash.slice(0, 24)}`;
}

function isNotFoundError(error) {
  return error && (error.errCode === -1 || error.code === 'DOCUMENT_NOT_FOUND');
}

async function getOrderById(db, orderId) {
  try {
    const result = await db.collection('orders').doc(orderId).get();
    return result.data || null;
  } catch (error) {
    if (isNotFoundError(error)) return null;
    throw error;
  }
}

function assertOrderOwnership(order, clientToken, openId) {
  if (!order) return null;
  if (order.clientToken !== clientToken || order.userOpenId !== openId) {
    throw new BusinessError('DUPLICATE_REQUEST', '请求标识已被使用，请重新下单');
  }
  return order;
}

async function findIdempotentOrder(db, clientToken, openId) {
  const order = await getOrderById(db, getOrderId(clientToken));
  return assertOrderOwnership(order, clientToken, openId);
}

function isDuplicateError(error) {
  const code = String(error && (error.code || error.errCode) || '');
  const message = String(error && (error.errMsg || error.message) || '');
  return code === '11000' || code === 'DUPLICATE_KEY' || /E11000|duplicate(?: key| _id| entry)|重复.*(?:键|索引)/i.test(message);
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function findOrderAfterConflict(db, clientToken, openId) {
  for (let attempt = 0; attempt < LIMITS.MAX_CONFLICT_READS; attempt += 1) {
    const order = await findIdempotentOrder(db, clientToken, openId);
    if (order) return order;
    if (attempt < LIMITS.MAX_CONFLICT_READS - 1) {
      await wait(50 * (attempt + 1));
    }
  }
  return null;
}

module.exports = {
  getOrderId,
  findIdempotentOrder,
  findOrderAfterConflict,
  isDuplicateError
};
