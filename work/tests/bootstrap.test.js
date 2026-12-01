const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

function loadBootstrap(db) {
  const indexPath = require.resolve('../../cloudfunctions/getBootstrap/index.js');
  const originalLoad = Module._load;
  const cloud = {
    DYNAMIC_CURRENT_ENV: 'dynamic-current-env',
    init() {},
    database: () => db
  };

  Module._load = function loadWithCloudMock(request, parent, isMain) {
    if (request === 'wx-server-sdk') {
      return cloud;
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    delete require.cache[indexPath];
    return require(indexPath).main;
  } finally {
    Module._load = originalLoad;
  }
}

function createDatabase(options = {}) {
  const calls = [];
  const collections = {
    menu_category: options.categories || [],
    menu_item: options.items || []
  };

  return {
    calls,
    collection(name) {
      if (name === 'store_config') {
        return {
          doc(id) {
            assert.equal(id, 'main');
            return {
              async get() {
                if (!options.store) {
                  const error = new Error('document does not exist');
                  error.errCode = -1;
                  throw error;
                }
                return { data: options.store };
              }
            };
          }
        };
      }

      assert.ok(collections[name], `未预期的集合：${name}`);
      let query = {};
      let sorting = [];
      let offset = 0;
      let queryLimit = 100;
      const builder = {
        where(value) {
          query = value;
          return builder;
        },
        orderBy(field, direction) {
          sorting.push({ field, direction });
          return builder;
        },
        skip(value) {
          offset = value;
          return builder;
        },
        limit(value) {
          queryLimit = value;
          return builder;
        },
        async get() {
          calls.push({ name, query, sorting, offset, limit: queryLimit });
          if (options.errorCollection === name) {
            throw new Error('模拟数据库读取失败 password=must-be-hidden');
          }
          const data = collections[name]
            .filter((record) => Object.keys(query).every((key) => record[key] === query[key]))
            .sort((left, right) => {
              for (const rule of sorting) {
                if (left[rule.field] === right[rule.field]) continue;
                const result = left[rule.field] < right[rule.field] ? -1 : 1;
                return rule.direction === 'desc' ? -result : result;
              }
              return 0;
            });
          return { data: data.slice(offset, offset + queryLimit) };
        }
      };
      return builder;
    }
  };
}

function validStore(overrides = {}) {
  return {
    _id: 'main',
    storeName: '示例门店',
    isOpen: true,
    notice: '请按订单金额线下扫码付款',
    allowTableNos: ['A01', 'A02'],
    updatedAt: 1796083200000,
    ...overrides
  };
}

test('打烊时仍返回菜单，下架数据被过滤且售罄菜品保留', async () => {
  const db = createDatabase({
    store: validStore({ isOpen: false }),
    categories: [
      { _id: 'category-2', name: '饮品', sort: 2, enabled: true, createdAt: 1 },
      { _id: 'category-hidden', name: '停用', sort: 0, enabled: false },
      { _id: 'category-1', name: '主食', sort: 1, enabled: true, createdAt: 1 }
    ],
    items: [
      { _id: 'item-2', categoryId: 'category-1', name: '牛肉拌面', price: 3200, soldOut: true, enabled: true, sort: 2 },
      { _id: 'item-hidden', categoryId: 'category-1', name: '下架', price: 1000, soldOut: false, enabled: false, sort: 0 },
      { _id: 'item-1', categoryId: 'category-1', name: '卤肉饭', price: 2800, soldOut: false, enabled: true, sort: 1 }
    ]
  });
  const main = loadBootstrap(db);
  const response = await main({});

  assert.equal(response.code, 'OK');
  assert.equal(response.data.store.isOpen, false);
  assert.deepEqual(response.data.categories.map((item) => item._id), ['category-1', 'category-2']);
  assert.deepEqual(response.data.items.map((item) => item._id), ['item-1', 'item-2']);
  assert.equal(response.data.items[1].soldOut, true);
  assert.equal(response.data.categories[0].createdAt, undefined);
  assert.equal(response.data.items[0].enabled, undefined);
  for (const call of db.calls.filter((item) => item.name !== 'store_config')) {
    assert.deepEqual(call.query, { enabled: true });
    assert.equal(call.limit, 100);
  }
});

test('菜单超过单批上限时继续分页读取', async () => {
  const items = Array.from({ length: 101 }, (_, index) => ({
    _id: `item-${String(index).padStart(3, '0')}`,
    categoryId: 'category-1',
    name: `菜品${index}`,
    price: 1000 + index,
    soldOut: false,
    enabled: true,
    sort: 1
  }));
  const db = createDatabase({ store: validStore(), categories: [], items });
  const response = await loadBootstrap(db)({});

  assert.equal(response.code, 'OK');
  assert.equal(response.data.items.length, 101);
  const itemCalls = db.calls.filter((call) => call.name === 'menu_item');
  assert.deepEqual(itemCalls.map((call) => call.offset), [0, 100]);
  assert.deepEqual(itemCalls.map((call) => call.limit), [100, 100]);
});

test('门店主配置缺失时返回明确业务错误', async () => {
  const db = createDatabase({ categories: [], items: [] });
  const response = await loadBootstrap(db)({});

  assert.deepEqual(response, {
    code: 'STORE_NOT_CONFIGURED',
    message: '门店尚未初始化，请先创建 store_config/main',
    data: null
  });
});

test('门店主配置字段不完整时拒绝返回错误结构', async () => {
  const db = createDatabase({
    store: validStore({ allowTableNos: 'A01' }),
    categories: [],
    items: []
  });
  const response = await loadBootstrap(db)({});

  assert.equal(response.code, 'STORE_CONFIG_INVALID');
  assert.equal(response.data, null);
});

test('数据库异常统一脱敏并返回内部错误', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  const db = createDatabase({
    store: validStore(),
    categories: [],
    items: [],
    errorCollection: 'menu_item'
  });
  const response = await loadBootstrap(db)({});

  assert.equal(response.code, 'INTERNAL_ERROR');
  assert.equal(response.message, '服务暂时不可用，请稍后重试');
  assert.equal(response.data, null);
  assert.doesNotMatch(errors.mock.calls[0].arguments[0], /must-be-hidden/);
});

