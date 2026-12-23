const host = typeof location !== 'undefined' ? location.hostname : '';
const search = typeof location !== 'undefined' ? location.search : '';
const protocol = typeof location !== 'undefined' ? location.protocol : 'https:';

export const REAL = /(^|\.)cajaremota\.com$/.test(host) && !/[?&]demo\b/.test(search);
export const REAL_ADMIN = /(^|\.)cajaremota\.com$/.test(host);
export const ONLINE_PROTO = /^https?:$/.test(protocol);
export const APP_VER = '1.1';
