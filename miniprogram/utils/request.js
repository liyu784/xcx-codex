function createRequestError(code, message, cause) {
  const error = new Error(message);
  error.code = code;
  error.isRequestError = true;
  if (cause) {
    error.cause = cause;
  }
  return error;
}

function callFunction(name, data = {}) {
  if (!wx.cloud || typeof wx.cloud.callFunction !== 'function') {
    return Promise.reject(createRequestError(
      'CLOUD_UNAVAILABLE',
      '当前环境不支持云开发，请升级微信基础库'
    ));
  }

  return wx.cloud.callFunction({ name, data })
    .then((response) => {
      const result = response && response.result;
      if (!result || typeof result.code !== 'string') {
        throw createRequestError('INVALID_RESPONSE', '服务返回数据异常，请稍后重试');
      }
      if (result.code !== 'OK') {
        throw createRequestError(
          result.code,
          result.message || '操作未完成，请稍后重试'
        );
      }
      return result.data;
    })
    .catch((error) => {
      if (error && error.isRequestError) {
        throw error;
      }
      throw createRequestError(
        'REQUEST_FAILED',
        '云服务连接失败，请检查网络后重试',
        error
      );
    });
}

function getBootstrap() {
  return callFunction('getBootstrap', {});
}

function submitOrder(payload) {
  return callFunction('submitOrder', payload);
}

function getMyOrders(params = {}) {
  return callFunction('getMyOrders', {
    cursor: params.cursor || null,
    limit: params.limit || 20
  });
}

function getOrderDetail(orderId) {
  return callFunction('getOrderDetail', { orderId });
}

function getErrorMessage(error, fallback = '操作未完成，请稍后重试') {
  return error && typeof error.message === 'string' && error.message
    ? error.message
    : fallback;
}

module.exports = {
  callFunction,
  getBootstrap,
  submitOrder,
  getMyOrders,
  getOrderDetail,
  getErrorMessage
};
