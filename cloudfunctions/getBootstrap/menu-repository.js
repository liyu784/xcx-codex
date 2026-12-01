const { BusinessError } = require('./shared/errors');

const MENU_PAGE_SIZE = 100;

function isDocumentNotFound(error) {
  return error && (error.errCode === -1 || error.code === 'DOCUMENT_NOT_FOUND');
}

async function getStore(db) {
  let result;
  try {
    result = await db.collection('store_config').doc('main').get();
  } catch (error) {
    if (isDocumentNotFound(error)) {
      throw new BusinessError('STORE_NOT_CONFIGURED', '门店尚未初始化，请先创建 store_config/main');
    }
    throw error;
  }

  const store = result.data;
  if (!store || typeof store.storeName !== 'string' || typeof store.isOpen !== 'boolean' || !Array.isArray(store.allowTableNos)) {
    throw new BusinessError('STORE_CONFIG_INVALID', '门店配置不完整，请检查 store_config/main');
  }

  return {
    storeName: store.storeName,
    isOpen: store.isOpen,
    notice: typeof store.notice === 'string' ? store.notice : '',
    allowTableNos: store.allowTableNos
  };
}

async function listEnabled(db, collectionName) {
  const records = [];
  let offset = 0;

  while (true) {
    const result = await db.collection(collectionName)
      .where({ enabled: true })
      .orderBy('sort', 'asc')
      .orderBy('_id', 'asc')
      .skip(offset)
      .limit(MENU_PAGE_SIZE)
      .get();
    const batch = Array.isArray(result.data) ? result.data : [];
    records.push(...batch);

    if (batch.length < MENU_PAGE_SIZE) {
      break;
    }
    offset += batch.length;
  }

  return records;
}

function toCategory(record) {
  return {
    _id: record._id,
    name: record.name,
    sort: record.sort
  };
}

function toMenuItem(record) {
  return {
    _id: record._id,
    categoryId: record.categoryId,
    name: record.name,
    description: typeof record.description === 'string' ? record.description : '',
    imageFileId: typeof record.imageFileId === 'string' ? record.imageFileId : '',
    price: record.price,
    soldOut: record.soldOut === true,
    sort: record.sort
  };
}

async function getMenu(db) {
  const [store, categories, items] = await Promise.all([
    getStore(db),
    listEnabled(db, 'menu_category'),
    listEnabled(db, 'menu_item')
  ]);

  return {
    store,
    categories: categories.map(toCategory),
    items: items.map(toMenuItem)
  };
}

module.exports = {
  getMenu
};

