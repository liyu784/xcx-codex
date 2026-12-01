const cloud = require('wx-server-sdk');
const {
  ok,
  BusinessError,
  handleError,
  getOpenId,
  money
} = require('./shared');
const { toSubmitResult } = require('./order-shared/order-view');
const { getBusinessEvent } = require('./order-shared/event');
const { normalizePayload } = require('./validation');
const {
  getOrderId,
  findIdempotentOrder,
  findOrderAfterConflict,
  isDuplicateError
} = require('./idempotency');
const { generateOrderNo } = require('./order-number');
const { LIMITS } = require('./constants');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

async function getOpenStore() {
  let result;
  try {
    result = await db.collection('store_config').doc('main').get();
  } catch (error) {
    if (error && (error.errCode === -1 || error.code === 'DOCUMENT_NOT_FOUND')) {
      throw new BusinessError('STORE_NOT_CONFIGURED', '门店尚未初始化');
    }
    throw error;
  }
  const store = result.data;
  if (!store || typeof store.isOpen !== 'boolean' || !Array.isArray(store.allowTableNos)) {
    throw new BusinessError('STORE_CONFIG_INVALID', '门店配置不完整');
  }
  if (!store.isOpen) {
    throw new BusinessError('STORE_CLOSED', '门店已打烊，暂不可下单');
  }
  return store;
}

async function buildSnapshots(items) {
  const ids = items.map((item) => item.menuItemId);
  const result = await db.collection('menu_item')
    .where({ _id: db.command.in(ids) })
    .limit(LIMITS.MAX_DISTINCT_ITEMS)
    .get();
  const latestItems = new Map((result.data || []).map((item) => [item._id, item]));

  return items.map((item) => {
    const latest = latestItems.get(item.menuItemId);
    if (!latest) {
      throw new BusinessError('ITEM_NOT_FOUND', '部分菜品不存在，请刷新菜单');
    }
    if (latest.enabled !== true) {
      throw new BusinessError('ITEM_DISABLED', `${latest.name}已下架`);
    }
    if (latest.soldOut) {
      throw new BusinessError('ITEM_SOLD_OUT', `${latest.name}已售罄`);
    }
    if (!Number.isSafeInteger(latest.price) || latest.price < 0) {
      throw new BusinessError('ITEM_PRICE_INVALID', `${latest.name}价格异常，请联系门店`);
    }
    return {
      menuItemId: latest._id,
      name: latest.name,
      price: latest.price,
      quantity: item.quantity,
      subtotal: money.multiplyMoney(latest.price, item.quantity)
    };
  });
}

async function createOrder(payload, openId, snapshots, totalAmount) {
  const orderId = getOrderId(payload.clientToken);
  for (let attempt = 0; attempt < LIMITS.MAX_ORDER_NO_ATTEMPTS; attempt += 1) {
    const now = db.serverDate();
    const order = {
      _id: orderId,
      orderNo: generateOrderNo(),
      userOpenId: openId,
      clientToken: payload.clientToken,
      tableNo: payload.tableNo,
      items: snapshots,
      remark: payload.remark,
      totalAmount,
      orderStatus: 'PENDING',
      payStatus: 'UNPAID',
      createdAt: now,
      updatedAt: now
    };

    try {
      await db.collection('orders').add({ data: order });
      return order;
    } catch (error) {
      if (!isDuplicateError(error)) throw error;
      const existing = await findOrderAfterConflict(db, payload.clientToken, openId);
      if (existing) return existing;
      if (attempt === LIMITS.MAX_ORDER_NO_ATTEMPTS - 1) {
        throw new BusinessError('INTERNAL_ERROR', '订单创建失败，请使用原标识重试');
      }
    }
  }
  throw new BusinessError('INTERNAL_ERROR', '订单创建失败，请使用原标识重试');
}

exports.main = async (event) => {
  let orderId = '';
  try {
    const openId = getOpenId(cloud);
    const businessEvent = getBusinessEvent(event);
    const payload = normalizePayload(businessEvent || {});
    orderId = getOrderId(payload.clientToken);

    const existing = await findIdempotentOrder(db, payload.clientToken, openId);
    if (existing) {
      return ok(toSubmitResult(existing));
    }

    const store = await getOpenStore();
    if (!store.allowTableNos.includes(payload.tableNo)) {
      throw new BusinessError('INVALID_TABLE_NO', '桌号不在门店允许范围内');
    }

    const snapshots = await buildSnapshots(payload.items);
    const totalAmount = money.sumMoney(snapshots.map((item) => item.subtotal));
    const order = await createOrder(payload, openId, snapshots, totalAmount);
    return ok(toSubmitResult(order));
  } catch (error) {
    return handleError(error, { functionName: 'submitOrder', orderId });
  }
};
