// SPDX-License-Identifier: AGPL-3.0-or-later
// The only pages allowed to put this app in a frame and send it grooves. Exact addresses, no wildcards.
export const HOSTS = ['http://localhost:8602', 'https://music.seancoleman.org'];
// While the app itself runs on this computer, so may the page around a lesson (?lesson=1) or the music site's Strudel page (?site=1), on any port. Otherwise only HOSTS.
// A page of the app's own address may frame a lesson too: listen.html plays its sounds that way.
const HERE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
export const mayFrame = (origin, lesson) => HOSTS.includes(origin) || (lesson && origin === location.origin) || (lesson && HERE.test(location.origin) && HERE.test(origin));
