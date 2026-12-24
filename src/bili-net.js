// Bilibili CDN rejects requests without a bilibili Referer. Extension-initiated requests
// (background: tabId -1, plus our own download page tab) get the header added via DNR.
import { api } from './settings.js';

const RULE_ID = 4201;
export const CDN_DOMAINS = ['bilivideo.com', 'bilivideo.cn', 'akamaized.net', 'hdslb.com', 'szbdyd.com'];

export async function ensureRefererRule(extraTabIds = []) {
  await api.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [RULE_ID],
    addRules: [{
      id: RULE_ID,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [{ header: 'referer', operation: 'set', value: 'https://www.bilibili.com/' }],
      },
      condition: { tabIds: [-1, ...extraTabIds], requestDomains: CDN_DOMAINS },
    }],
  });
}
