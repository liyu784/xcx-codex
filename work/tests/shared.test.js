const test = require('node:test');
const assert = require('node:assert/strict');

const shared = require('../../cloudfunctions/getBootstrap/shared');

function createStaffDb(records) {
  return {
    collection(name) {
      assert.equal(name, 'staff');
      let query = {};
      let queryLimit = 20;
      const builder = {
        where(value) {
          query = value;
          return builder;
        },
        limit(value) {
          queryLimit = value;
          return builder;
        },
        async get() {
          const data = records.filter((record) => Object.keys(query).every((key) => record[key] === query[key]));
          return { data: data.slice(0, queryLimit) };
        }
      };
      return builder;
    }
  };
}

test('统一成功和失败响应结构', () => {
  assert.deepEqual(shared.ok(), { code: 'OK', message: '成功', data: {} });
  assert.deepEqual(shared.fail('INVALID_PARAMS', '参数错误'), {
    code: 'INVALID_PARAMS',
    message: '参数错误',
    data: null
  });
});

test('OPENID 只读取微信上下文，缺失时拒绝继续', () => {
  const cloud = { getWXContext: () => ({ OPENID: 'customer-a' }) };
  assert.equal(shared.getOpenId(cloud), 'customer-a');

  const missingCloud = { getWXContext: () => ({}) };
  assert.throws(
    () => shared.getOpenId(missingCloud),
    (error) => error.code === 'UNAUTHORIZED'
  );
});

test('有效店员通过服务端白名单鉴权', async () => {
  const cloud = { getWXContext: () => ({ OPENID: 'staff-open-id' }) };
  const db = createStaffDb([
    { _id: 'other', openId: 'other-open-id', role: 'STAFF', active: true, name: '其他店员' },
    { _id: 'disabled', openId: 'staff-open-id', role: 'STAFF', active: false, name: '停用店员' },
    { _id: 'wrong-role', openId: 'staff-open-id', role: 'ADMIN', active: true, name: '错误角色' },
    { _id: 'valid', openId: 'staff-open-id', role: 'STAFF', active: true, name: '前台' }
  ]);

  const staff = await shared.requireStaff(cloud, db);
  assert.equal(staff._id, 'valid');
  assert.equal(staff.name, '前台');
});

test('无有效白名单记录的顾客不能通过店员鉴权', async () => {
  const cloud = { getWXContext: () => ({ OPENID: 'customer-open-id' }) };
  const db = createStaffDb([
    { _id: 'disabled', openId: 'customer-open-id', role: 'STAFF', active: false }
  ]);

  await assert.rejects(
    () => shared.requireStaff(cloud, db),
    (error) => error.code === 'FORBIDDEN'
  );
});

test('金额计算只接受安全整数分', () => {
  assert.equal(shared.money.multiplyMoney(1800, 2), 3600);
  assert.equal(shared.money.sumMoney([3600, 3200]), 6800);
  assert.equal(shared.money.multiplyMoney(0, 2), 0);
  assert.throws(() => shared.money.assertMoney(0.01), (error) => error.code === 'INVALID_PARAMS');
  assert.throws(() => shared.money.assertMoney(-1), (error) => error.code === 'INVALID_PARAMS');
  assert.throws(() => shared.money.multiplyMoney(1800, 1.5), (error) => error.code === 'INVALID_PARAMS');
  assert.throws(
    () => shared.money.sumMoney([Number.MAX_SAFE_INTEGER, 1]),
    (error) => error.code === 'INVALID_PARAMS'
  );
});

test('分页参数校验默认值、上限和游标', () => {
  assert.deepEqual(shared.validate.parsePagination(), { cursor: null, limit: 20 });
  assert.deepEqual(
    shared.validate.parsePagination({ cursor: ' cursor-a ', limit: 30 }),
    { cursor: 'cursor-a', limit: 30 }
  );
  for (const limit of [0, -1, 1.5, 51, '20']) {
    assert.throws(
      () => shared.validate.parsePagination({ limit }),
      (error) => error.code === 'INVALID_PARAMS'
    );
  }
  assert.throws(
    () => shared.validate.parsePagination({ cursor: '' }),
    (error) => error.code === 'INVALID_PARAMS'
  );
});

test('内部异常不暴露给调用方，日志隐藏常见敏感字段', (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const response = shared.handleError(new Error('数据库失败 password=plain-text'), {
    functionName: 'shared-test',
    orderId: 'order-test'
  });

  assert.equal(response.code, 'INTERNAL_ERROR');
  assert.equal(response.message, '服务暂时不可用，请稍后重试');
  assert.equal(response.data, null);
  const logText = errors.mock.calls[0].arguments[0];
  assert.match(logText, /shared-test/);
  assert.match(logText, /order-test/);
  assert.doesNotMatch(logText, /plain-text/);
});

