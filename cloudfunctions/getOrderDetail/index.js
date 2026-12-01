const cloud = require('wx-server-sdk');
const {
  ok,
  BusinessError,
  handleError,
  getOpenId,
  requireStaff,
  validate
} = require('./shared');
const { toOrderDetail } = require('./order-shared/order-view');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  let orderId = '';
  try {
    const openId = getOpenId(cloud);
    validate.assertObject(event || {});
    const invalidField = Object.keys(event || {}).find((key) => key !== 'orderId');
    if (invalidField) {
      throw new BusinessError('INVALID_PARAMS', `不支持的参数：${invalidField}`);
    }
    orderId = validate.assertNonEmptyString(event.orderId, '订单 ID', 64);

    let result;
    try {
      result = await db.collection('orders').doc(orderId).get();
    } catch (error) {
      if (error && (error.errCode === -1 || error.code === 'DOCUMENT_NOT_FOUND')) {
        throw new BusinessError('ORDER_NOT_FOUND', '订单不存在');
      }
      throw error;
    }
    const order = result.data;
    if (!order) {
      throw new BusinessError('ORDER_NOT_FOUND', '订单不存在');
    }
    if (order.userOpenId !== openId) {
      await requireStaff(cloud, db);
    }
    return ok(toOrderDetail(order));
  } catch (error) {
    return handleError(error, { functionName: 'getOrderDetail', orderId });
  }
};
