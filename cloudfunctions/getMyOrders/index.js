const cloud = require('wx-server-sdk');
const {
  ok,
  BusinessError,
  handleError,
  getOpenId,
  validate
} = require('./shared');
const { toOrderSummary } = require('./order-shared/order-view');
const { encodeCursor, decodeCursor } = require('./order-shared/cursor');
const { getBusinessEvent } = require('./order-shared/event');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

function validateEvent(event) {
  validate.assertObject(event || {});
  const invalidField = Object.keys(event || {}).find((key) => !['cursor', 'limit'].includes(key));
  if (invalidField) {
    throw new BusinessError('INVALID_PARAMS', `不支持的参数：${invalidField}`);
  }
}

exports.main = async (event) => {
  try {
    const openId = getOpenId(cloud);
    const businessEvent = getBusinessEvent(event);
    validateEvent(businessEvent || {});
    const { cursor, limit } = validate.parsePagination(businessEvent || {}, {
      defaultLimit: 20,
      maxLimit: 50
    });
    const decodedCursor = decodeCursor(cursor);
    const command = db.command;
    let condition = { userOpenId: openId };
    if (decodedCursor) {
      condition = command.and([
        { userOpenId: openId },
        command.or([
          { createdAt: command.lt(decodedCursor.createdAt) },
          { createdAt: decodedCursor.createdAt, _id: command.lt(decodedCursor.orderId) }
        ])
      ]);
    }

    const result = await db.collection('orders')
      .where(condition)
      .orderBy('createdAt', 'desc')
      .orderBy('_id', 'desc')
      .limit(limit + 1)
      .get();
    const records = Array.isArray(result.data) ? result.data : [];
    const hasMore = records.length > limit;
    const page = records.slice(0, limit);
    const nextCursor = hasMore && page.length > 0 ? encodeCursor(page[page.length - 1]) : null;

    return ok({
      items: page.map(toOrderSummary),
      nextCursor,
      hasMore
    });
  } catch (error) {
    return handleError(error, { functionName: 'getMyOrders' });
  }
};
