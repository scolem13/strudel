// SPDX-License-Identifier: AGPL-3.0-or-later
// The only pages allowed to put this app in a frame and send it grooves. Exact addresses, no wildcards.
export const HOSTS = ['http://localhost:8602', 'https://music.seancoleman.org'];
// While the app itself runs on this computer, so may the page around a lesson (?lesson=1), on any port. Without ?lesson=1 only HOSTS.
const HERE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
export const mayFrame = (origin, lesson) => HOSTS.includes(origin) || (lesson && HERE.test(location.origin) && HERE.test(origin));
