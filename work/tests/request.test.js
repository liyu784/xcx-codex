const test = require('node:test');
const assert = require('node:assert/strict');

const { callFunction, getBootstrap, getErrorMessage } = require('../../miniprogram/utils/request');

function mockWx(t, callFunction) {
  const originalWx = global.wx;
  global.wx = { cloud: { callFunction } };
  t.after(() => { global.wx = originalWx; });
}

test('云函数 OK 响应返回 data 并固定调用 getBootstrap', async (t) => {
  const calls = [];
  mockWx(t, (options) => {
    calls.push(options);
    return Promise.resolve({ result: { code: 'OK', message: '成功', data: { store: {} } } });
  });

  const data = await getBootstrap();
  assert.deepEqual(data, { store: {} });
  assert.deepEqual(calls, [{ name: 'getBootstrap', data: {} }]);
});

test('业务错误保留服务端中文 message 和错误码', async (t) => {
  mockWx(t, () => Promise.resolve({
    result: { code: 'STORE_NOT_CONFIGURED', message: '门店尚未初始化', data: null }
  }));

  await assert.rejects(
    () => callFunction('getBootstrap'),
    (error) => error.code === 'STORE_NOT_CONFIGURED' && error.message === '门店尚未初始化'
  );
});

test('网络异常和异常响应均转换为可读中文提示', async (t) => {
  mockWx(t, (options) => {
    if (options.name === 'network-error') return Promise.reject(new Error('socket failed'));
    return Promise.resolve({ result: null });
  });

  await assert.rejects(
    () => callFunction('network-error'),
    (error) => error.code === 'REQUEST_FAILED' && error.message === '云服务连接失败，请检查网络后重试'
  );
  await assert.rejects(
    () => callFunction('invalid-response'),
    (error) => error.code === 'INVALID_RESPONSE' && error.message === '服务返回数据异常，请稍后重试'
  );
  assert.equal(getErrorMessage(null, '默认提示'), '默认提示');
});
