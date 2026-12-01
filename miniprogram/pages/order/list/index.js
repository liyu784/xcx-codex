const { getMyOrders, getErrorMessage } = require('../../../utils/request');
const { formatOrderSummary } = require('../../../utils/order-format');

const PAGE_SIZE = 20;

Page({
  data: {
    loading: true,
    items: [],
    loadError: '',
    nextCursor: null,
    hasMore: false,
    loadingMore: false,
    loadMoreError: ''
  },

  onLoad() {
    this.refreshOrders();
  },

  onShow() {
    if (this.hasLoaded) {
      this.refreshOrders();
    }
  },

  async onPullDownRefresh() {
    try {
      await this.refreshOrders();
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  async refreshOrders() {
    const requestId = (this.requestId || 0) + 1;
    this.requestId = requestId;
    this.setData({ loadingMore: false, loadMoreError: '' });
    if (this.data.items.length === 0) {
      this.setData({ loading: true, loadError: '' });
    }

    try {
      const response = await getMyOrders({ cursor: null, limit: PAGE_SIZE });
      if (requestId !== this.requestId) return;
      this.hasLoaded = true;
      this.setData({
        loading: false,
        items: response.items.map(formatOrderSummary),
        loadError: '',
        nextCursor: response.nextCursor,
        hasMore: response.hasMore,
        loadMoreError: ''
      });
    } catch (error) {
      if (requestId !== this.requestId) return;
      const message = getErrorMessage(error, '订单列表加载失败，请稍后重试');
      this.setData({ loading: false, loadError: message });
      if (this.data.items.length > 0) {
        wx.showToast({ title: message, icon: 'none' });
      }
    }
  },

  async loadMore() {
    if (this.data.loadingMore || !this.data.hasMore || !this.data.nextCursor) return;
    const requestId = (this.requestId || 0) + 1;
    this.requestId = requestId;
    this.setData({ loadingMore: true, loadMoreError: '' });

    try {
      const response = await getMyOrders({ cursor: this.data.nextCursor, limit: PAGE_SIZE });
      if (requestId !== this.requestId) return;
      this.setData({
        items: [...this.data.items, ...response.items.map(formatOrderSummary)],
        nextCursor: response.nextCursor,
        hasMore: response.hasMore,
        loadingMore: false
      });
    } catch (error) {
      if (requestId !== this.requestId) return;
      this.setData({
        loadingMore: false,
        loadMoreError: getErrorMessage(error, '更多订单加载失败，请重试')
      });
    }
  },

  onReachBottom() {
    this.loadMore();
  },

  onOpenDetail(event) {
    const orderId = event.currentTarget.dataset.id;
    if (!orderId) return;
    wx.navigateTo({ url: `/pages/order/detail/index?orderId=${encodeURIComponent(orderId)}` });
  },

  onBackMenu() {
    if (getCurrentPages().length > 1) {
      wx.navigateBack({ delta: 1 });
      return;
    }
    wx.reLaunch({ url: '/pages/menu/index' });
  }
});
