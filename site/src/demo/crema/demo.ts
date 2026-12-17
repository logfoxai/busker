import {busk} from '@logfox/busker';
import {wireCremaMock} from './mock.js';

export function initCremaDemo(): void {
    const root = document.querySelector<HTMLElement>('[data-mock]');

    if (!root) return;

    wireCremaMock(root);

    busk(root, {
        // Where Close sits, so the loop restarts without a return glide.
        start: [0.5, 0.635],
        steps: [
            {click: '[data-bean="huila"]', wait: 1600},
            {click: '[data-plan="duo"]', wait: 1600},
            {click: '[data-checkout]', wait: 1600},
            {click: '[data-close]', wait: 1600},
        ],
        clickTargets: ['[data-bean], [data-plan], [data-checkout], [data-close]'],
    });
}
