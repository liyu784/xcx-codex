const { BusinessError } = require('./errors');

function getOpenId(cloud) {
  const context = cloud.getWXContext();
  if (!context || typeof context.OPENID !== 'string' || !context.OPENID.trim()) {
    throw new BusinessError('UNAUTHORIZED', '无法识别当前微信用户');
  }
  return context.OPENID;
}

module.exports = {
  getOpenId
};

