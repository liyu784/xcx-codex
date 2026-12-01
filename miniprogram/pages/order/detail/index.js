const { getOrderDetail, getErrorMessage } = require('../../../utils/request');
const { formatOrderDetail } = require('../../../utils/order-format');

const POLL_INTERVAL = 5000;

Page({
  data: {
    loading: true,
    order: null,
    loadError: '',
    pollError: ''
  },

  onLoad(options) {
    this.orderId = options.orderId || '';
    if (!this.orderId) {
      this.setData({ loading: false, loadError: '缺少订单 ID' });
      return;
    }
    this.loadDetail();
  },

  onShow() {
    this.isVisible = true;
    this.startPolling();
  },

  onHide() {
    this.isVisible = false;
    this.stopPolling();
  },

  onUnload() {
    this.isVisible = false;
    this.unloaded = true;
    this.requestId = (this.requestId || 0) + 1;
    this.stopPolling();
  },

  async onPullDownRefresh() {
    try {
      await this.loadDetail();
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  onRetry() {
    return this.loadDetail(false);
  },

  startPolling() {
    if (this.pollTimer || !this.orderId || this.unloaded) return;
    this.pollTimer = setInterval(() => {
      if (this.isVisible && !this.loadingRequest) {
        this.loadDetail(true);
      }
    }, POLL_INTERVAL);
  },

  stopPolling() {
    if (!this.pollTimer) return;
    clearInterval(this.pollTimer);
    this.pollTimer = null;
  },

  async loadDetail(silent = false) {
    if (!this.orderId || this.loadingRequest || this.unloaded) return;
    const requestId = (this.requestId || 0) + 1;
    this.requestId = requestId;
    this.loadingRequest = true;
    if (!silent && !this.data.order) {
      this.setData({ loading: true, loadError: '' });
    }

    try {
      const response = await getOrderDetail(this.orderId);
      if (requestId !== this.requestId || this.unloaded) return;
      this.setData({
        loading: false,
        order: formatOrderDetail(response),
        loadError: '',
        pollError: ''
      });
    } catch (error) {
      if (requestId !== this.requestId || this.unloaded) return;
      const message = getErrorMessage(error, '订单详情加载失败，请稍后重试');
      this.setData({
        loading: false,
        loadError: this.data.order ? '' : message,
        pollError: this.data.order ? '状态刷新失败，将自动重试' : ''
      });
      if (!silent && this.data.order) {
        wx.showToast({ title: message, icon: 'none' });
      }
    } finally {
      if (requestId === this.requestId) {
        this.loadingRequest = false;
      }
    }
  }
});
