export const BASE_PATH = '/youdooart';
export const withBase = path => BASE_PATH + path.replace(/\/(?=\?|$)/, '');
export const owner = decodeURIComponent(document.body.dataset.owner);
export const storageKey = key => 'youdooart:' + owner + ':' + key;
