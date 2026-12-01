const cloudConfig = require('./config/cloud');

App({
  onLaunch() {
    if (!wx.cloud) {
      console.error('[云开发] 当前基础库不支持 wx.cloud，请升级基础库。');
      return;
    }

    const options = { traceUser: true };
    if (cloudConfig.env) {
      options.env = cloudConfig.env;
    }
    wx.cloud.init(options);
  }
});

