const cartStore = require('../../../utils/cart');
const { buildConfirmation, normalizeBootstrap } = require('../../../utils/menu-model');
const { createClientToken } = require('../../../utils/id');
const { getBootstrap, submitOrder, getErrorMessage } = require('../../../utils/request');

function countPriceChanges(previousMenu, nextMenu, cart) {
  if (!previousMenu) return 0;
  const previousPrices = new Map(previousMenu.items.map((item) => [item._id, item.price]));
  return nextMenu.items.filter((item) => (
    cart[item._id] > 0 &&
    previousPrices.has(item._id) &&
    previousPrices.get(item._id) !== item.price
  )).length;
}

Page({
  data: {
    loading: true,
    hasData: false,
    loadError: '',
    store: {},
    items: [],
    totalQuantity: 0,
    totalAmountText: '0.00',
    unavailableCount: 0,
    tableOptions: [],
    tableIndex: 0,
    tableNo: '',
    remark: '',
    remarkLength: 0,
    checkMessage: '',
    latestChecked: false,
    submitting: false,
    submitError: ''
  },

  onLoad() {
    this.loadConfirmation();
  },

  async onPullDownRefresh() {
    try {
      await this.loadConfirmation();
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  async loadConfirmation() {
    const requestId = (this.requestId || 0) + 1;
    this.requestId = requestId;
    if (!this.menuData) {
      this.setData({ loading: true, loadError: '' });
    }

    try {
      const response = await getBootstrap();
      if (requestId !== this.requestId) return;
      const nextMenu = normalizeBootstrap(response);
      const cart = cartStore.readCart();
      const priceChanges = countPriceChanges(this.menuData, nextMenu, cart);
      this.menuData = nextMenu;
      this.imageErrors = {};
      this.renderConfirmation(cart);
      this.setData({
        loading: false,
        hasData: true,
        loadError: '',
        latestChecked: true,
        checkMessage: priceChanges > 0
          ? `${priceChanges} 项菜品价格已更新，请核对`
          : '已核对最新菜品状态和价格'
      });
    } catch (error) {
      if (requestId !== this.requestId) return;
      const message = getErrorMessage(error, '订单信息核对失败，请稍后重试');
      this.setData({
        loading: false,
        hasData: Boolean(this.menuData),
        latestChecked: false,
        loadError: this.menuData ? '' : message,
        checkMessage: this.menuData ? '刷新失败，当前保留上次核对结果' : ''
      });
      if (this.menuData) {
        wx.showToast({ title: message, icon: 'none' });
      }
    }
  },

  renderConfirmation(cart = cartStore.readCart()) {
    if (!this.menuData) return;
    const confirmation = buildConfirmation(this.menuData, cart, this.imageErrors || {});
    const tableOptions = this.menuData.store.allowTableNos;
    const tableIndex = tableOptions.indexOf(this.data.tableNo);
    const tableNo = tableIndex >= 0 ? this.data.tableNo : '';
    if (confirmation.items.length > 0) {
      this.ensureClientToken();
    } else {
      this.clientToken = null;
    }

    this.setData({
      store: this.menuData.store,
      items: confirmation.items,
      totalQuantity: confirmation.totalQuantity,
      totalAmountText: confirmation.totalAmountText,
      unavailableCount: confirmation.unavailableCount,
      tableOptions,
      tableIndex: Math.max(0, tableIndex),
      tableNo
    });
  },

  ensureClientToken() {
    if (!this.clientToken) {
      this.clientToken = createClientToken();
    }
    return this.clientToken;
  },

  onIncrease(event) {
    const menuItemId = event.currentTarget.dataset.id;
    const item = this.data.items.find((entry) => entry._id === menuItemId);
    if (!item) return;
    if (item.unavailable) {
      wx.showToast({ title: '该菜品当前不可加购', icon: 'none' });
      return;
    }
    this.changeQuantity(menuItemId, 1);
  },

  onDecrease(event) {
    this.changeQuantity(event.currentTarget.dataset.id, -1);
  },

  onRemoveItem(event) {
    try {
      const cart = cartStore.setQuantity(event.currentTarget.dataset.id, 0);
      this.renderConfirmation(cart);
      wx.showToast({ title: '已移除', icon: 'none' });
    } catch (error) {
      wx.showToast({ title: getErrorMessage(error, '移除失败，请重试'), icon: 'none' });
    }
  },

  changeQuantity(menuItemId, difference) {
    try {
      const cart = cartStore.changeQuantity(menuItemId, difference);
      this.renderConfirmation(cart);
    } catch (error) {
      wx.showToast({ title: getErrorMessage(error, '购物车保存失败，请重试'), icon: 'none' });
    }
  },

  onTableChange(event) {
    const tableIndex = Number(event.detail.value);
    const tableNo = this.data.tableOptions[tableIndex];
    if (!tableNo) return;
    this.setData({ tableIndex, tableNo });
  },

  onRemarkInput(event) {
    const remark = String(event.detail.value || '').slice(0, 100);
    this.setData({ remark, remarkLength: remark.length });
  },

  getSubmitError() {
    if (!this.menuData || !this.data.latestChecked) return '请先重新核对菜品状态和价格';
    if (!this.data.store.isOpen) return '门店已打烊，暂不可下单';
    if (this.data.items.length === 0 || this.data.totalQuantity === 0) return '购物车为空，请先选择菜品';
    if (this.data.unavailableCount > 0) return '请先移除已售罄或下架菜品';
    if (!this.data.tableNo) return '请选择桌号';
    if (this.data.remark.length > 100) return '订单备注不能超过 100 个字符';
    return '';
  },

  async onSubmitOrder() {
    if (this.data.submitting) return;
    const validationError = this.getSubmitError();
    if (validationError) {
      this.setData({ submitError: validationError });
      wx.showToast({ title: validationError, icon: 'none' });
      return;
    }

    const payload = {
      clientToken: this.ensureClientToken(),
      tableNo: this.data.tableNo,
      items: this.data.items.map((item) => ({
        menuItemId: item.menuItemId,
        quantity: item.quantity
      })),
      remark: this.data.remark
    };
    this.setData({ submitting: true, submitError: '' });

    try {
      const order = await submitOrder(payload);
      let clearWarning = '';
      try {
        cartStore.clearCart();
      } catch (error) {
        clearWarning = '订单已创建，请手动清理本地购物车';
      }
      this.clientToken = null;
      this.setData({ submitting: false, submitError: '' });
      if (clearWarning) {
        wx.showToast({ title: clearWarning, icon: 'none' });
      }
      wx.redirectTo({
        url: `/pages/order/detail/index?orderId=${encodeURIComponent(order.orderId)}`
      });
    } catch (error) {
      const message = getErrorMessage(error, '下单失败，请使用当前页面重试');
      this.setData({ submitting: false, submitError: message });
      wx.showToast({ title: message, icon: 'none' });
    }
  },

  onImageError(event) {
    const menuItemId = event.currentTarget.dataset.id;
    if (!menuItemId || !this.imageErrors) return;
    this.imageErrors[menuItemId] = true;
    this.renderConfirmation();
  },

  onBackMenu() {
    if (getCurrentPages().length > 1) {
      wx.navigateBack({ delta: 1 });
      return;
    }
    wx.reLaunch({ url: '/pages/menu/index' });
  }
});
