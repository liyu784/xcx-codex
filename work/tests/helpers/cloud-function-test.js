const Module = require('node:module');
const path = require('node:path');

function loadCloudFunction(relativePath, options) {
  const indexPath = require.resolve(path.resolve(__dirname, '../../..', relativePath));
  const originalLoad = Module._load;
  const cloud = {
    DYNAMIC_CURRENT_ENV: 'dynamic-current-env',
    init() {},
    database: () => options.db,
    getWXContext: () => ({ OPENID: options.openId })
  };

  Module._load = function loadWithCloudMock(request, parent, isMain) {
    if (request === 'wx-server-sdk') return cloud;
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    delete require.cache[indexPath];
    return require(indexPath).main;
  } finally {
    Module._load = originalLoad;
  }
}

function comparable(value) {
  return value instanceof Date ? value.getTime() : value;
}

function matchesExpected(actual, expected) {
  if (expected && expected.$op) {
    if (expected.$op === 'in') return expected.values.map(comparable).includes(comparable(actual));
    if (expected.$op === 'lt') return comparable(actual) < comparable(expected.value);
    if (expected.$op === 'lteq') return comparable(actual) <= comparable(expected.value);
    if (expected.$op === 'gt') return comparable(actual) > comparable(expected.value);
    throw new Error(`未支持的模拟查询操作：${expected.$op}`);
  }
  return comparable(actual) === comparable(expected);
}

function matches(record, condition) {
  if (condition && condition.$op === 'and') {
    return condition.conditions.every((entry) => matches(record, entry));
  }
  if (condition && condition.$op === 'or') {
    return condition.conditions.some((entry) => matches(record, entry));
  }
  return Object.keys(condition || {}).every((key) => matchesExpected(record[key], condition[key]));
}

function createDatabase(options = {}) {
  const collections = {};
  Object.keys(options.collections || {}).forEach((name) => {
    collections[name] = new Map((options.collections[name] || []).map((record) => [record._id, structuredClone(record)]));
  });
  const calls = [];
  let autoId = 0;
  const command = {
    in: (values) => ({ $op: 'in', values }),
    lt: (value) => ({ $op: 'lt', value }),
    lteq: (value) => ({ $op: 'lteq', value }),
    gt: (value) => ({ $op: 'gt', value }),
    and: (conditions) => ({ $op: 'and', conditions }),
    or: (conditions) => ({ $op: 'or', conditions })
  };

  function collection(name) {
    if (!collections[name]) collections[name] = new Map();
    const records = collections[name];
    return {
      doc(id) {
        return {
          async get() {
            calls.push({ collection: name, operation: 'doc.get', id });
            if (!records.has(id)) {
              const error = new Error('document does not exist');
              error.errCode = -1;
              throw error;
            }
            return { data: structuredClone(records.get(id)) };
          }
        };
      },
      async add({ data }) {
        calls.push({ collection: name, operation: 'add', data: structuredClone(data) });
        if (options.addDelay) {
          await new Promise((resolve) => setTimeout(resolve, options.addDelay));
        }
        const duplicate = Array.from(records.values()).find((record) => (
          (data._id && record._id === data._id) ||
          (data.orderNo && record.orderNo === data.orderNo) ||
          (data.clientToken && record.clientToken === data.clientToken)
        ));
        if (duplicate) {
          const error = new Error('E11000 duplicate key');
          error.code = 'DUPLICATE_KEY';
          throw error;
        }
        const _id = data._id || `auto_${autoId += 1}`;
        records.set(_id, structuredClone({ ...data, _id }));
        return { _id };
      },
      where(condition) {
        const query = {
          condition,
          sorting: [],
          offset: 0,
          limitValue: 100,
          orderBy(field, direction) {
            this.sorting.push({ field, direction });
            return this;
          },
          skip(value) {
            this.offset = value;
            return this;
          },
          limit(value) {
            this.limitValue = value;
            return this;
          },
          async get() {
            calls.push({ collection: name, operation: 'where.get', condition, sorting: this.sorting, offset: this.offset, limit: this.limitValue });
            const data = Array.from(records.values())
              .filter((record) => matches(record, this.condition))
              .sort((left, right) => {
                for (const rule of this.sorting) {
                  const leftValue = comparable(left[rule.field]);
                  const rightValue = comparable(right[rule.field]);
                  if (leftValue === rightValue) continue;
                  const result = leftValue < rightValue ? -1 : 1;
                  return rule.direction === 'desc' ? -result : result;
                }
                return 0;
              })
              .slice(this.offset, this.offset + this.limitValue);
            return { data: structuredClone(data) };
          }
        };
        return query;
      }
    };
  }

  return {
    collections,
    calls,
    command,
    collection,
    serverDate: () => new Date(options.now || '2026-12-01T08:00:00.000Z')
  };
}

module.exports = {
  loadCloudFunction,
  createDatabase
};
