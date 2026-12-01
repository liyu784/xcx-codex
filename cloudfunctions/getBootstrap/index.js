const cloud = require('wx-server-sdk');
const { ok, handleError } = require('./shared');
const { getMenu } = require('./menu-repository');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

exports.main = async () => {
  try {
    const data = await getMenu(db);
    return ok(data);
  } catch (error) {
    return handleError(error, { functionName: 'getBootstrap' });
  }
};

