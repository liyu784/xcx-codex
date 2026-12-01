const cartStore = require('../../utils/cart');
const { buildMenuView, normalizeBootstrap } = require('../../utils/menu-model');
const { getBootstrap, getErrorMessage } = require('../../utils/request');

Page({
  data: {
    loading: true,
    hasMenu: false,
    loadError: '',
    store: {},
    categories: [],
    activeCategoryId: '',
    visibleItems: [],
    hasMenuContent: false,
    totalQuantity: 0,
    totalAmountText: '0.00',
    unavailableCount: 0
  },

  onShow() {
    if (this.menuData) {
      this.renderCart();
    }
    this.loadMenu();
  },

  async onPullDownRefresh() {
    try {
      await this.loadMenu();
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  async loadMenu() {
    const requestId = (this.requestId || 0) + 1;
    this.requestId = requestId;
    if (!this.menuData) {
      this.setData({ loading: true, loadError: '' });
    }

    try {
      const response = await getBootstrap();
      if (requestId !== this.requestId) return;
      this.menuData = normalizeBootstrap(response);
      this.imageErrors = {};
      this.renderCart();
      this.setData({
        loading: false,
        hasMenu: true,
        loadError: ''
      });
      wx.setNavigationBarTitle({ title: this.menuData.store.storeName });
    } catch (error) {
      if (requestId !== this.requestId) return;
      const message = getErrorMessage(error, '菜单加载失败，请稍后重试');
      this.setData({
        loading: false,
        hasMenu: Boolean(this.menuData),
        loadError: this.menuData ? '' : message
      });
      if (this.menuData) {
        wx.showToast({ title: message, icon: 'none' });
      }
    }
  },

  renderCart(cart = cartStore.readCart(), activeCategoryId = this.data.activeCategoryId) {
    if (!this.menuData) return;
    const view = buildMenuView(this.menuData, cart, activeCategoryId, this.imageErrors || {});
    this.setData({
      store: this.menuData.store,
      categories: view.categories,
      activeCategoryId: view.activeCategoryId,
      visibleItems: view.visibleItems,
      hasMenuContent: view.hasMenuContent,
      totalQuantity: view.cart.totalQuantity,
      totalAmountText: view.cart.totalAmountText,
      unavailableCount: view.cart.unavailableCount
    });
  },

  onSelectCategory(event) {
    const categoryId = event.currentTarget.dataset.id;
    if (!categoryId || categoryId === this.data.activeCategoryId) return;
    this.renderCart(cartStore.readCart(), categoryId);
  },

  onIncrease(event) {
    this.changeQuantity(event.currentTarget.dataset.id, 1);
  },

  onDecrease(event) {
    this.changeQuantity(event.currentTarget.dataset.id, -1);
  },

  changeQuantity(menuItemId, difference) {
    const item = this.menuData && this.menuData.items.find((entry) => entry._id === menuItemId);
    if (!item) return;
    if (difference > 0 && item.soldOut) {
      wx.showToast({ title: '该菜品已售罄', icon: 'none' });
      return;
    }

    try {
      const cart = cartStore.changeQuantity(menuItemId, difference);
      this.renderCart(cart);
    } catch (error) {
      wx.showToast({ title: getErrorMessage(error, '购物车保存失败，请重试'), icon: 'none' });
    }
  },

  onImageError(event) {
    const menuItemId = event.currentTarget.dataset.id;
    if (!menuItemId || !this.imageErrors) return;
    this.imageErrors[menuItemId] = true;
    this.renderCart();
  },

  onOpenConfirm() {
    if (this.data.totalQuantity === 0) {
      wx.showToast({ title: '请先选择菜品', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: '/pages/order/confirm/index' });
  },

  onOpenOrders() {
    wx.navigateTo({ url: '/pages/order/list/index' });
  }
});
