const { getOpenId } = require('./context');
const { BusinessError } = require('./errors');

async function requireStaff(cloud, db) {
  const openId = getOpenId(cloud);
  const result = await db.collection('staff')
    .where({
      openId,
      role: 'STAFF',
      active: true
    })
    .limit(1)
    .get();

  if (!Array.isArray(result.data) || result.data.length === 0) {
    throw new BusinessError('FORBIDDEN', '当前账号无店员操作权限');
  }

  return result.data[0];
}

module.exports = {
  requireStaff
};

