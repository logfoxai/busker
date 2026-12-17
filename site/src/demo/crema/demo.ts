import {busk} from '@logfox/busker';
import {wireCremaMock} from './mock.js';

export function initCremaDemo(): void {
    const root = document.querySelector<HTMLElement>('[data-mock]');

    if (!root) return;

    wireCremaMock(root);

    busk(root, {
        start: [0.55, 0.3],
        steps: [
            {wait: 900},
            {click: '[data-bean="huila"]', wait: 1500},
            {click: '[data-plan="duo"]', wait: 2200},
            {click: '[data-checkout]', wait: 2600},
            {click: '[data-close]', wait: 900},
        ],
        clickTargets: ['[data-bean], [data-plan], [data-checkout], [data-close]'],
    });
}
