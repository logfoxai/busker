import {busk} from '@logfox/busker';
import {wireCremaMock} from './mock.js';

export function initCremaDemo(): void {
    const root = document.querySelector<HTMLElement>('[data-mock]');

    if (!root) return;

    wireCremaMock(root);

    busk(root, {
        steps: [
            {click: '[data-bean="huila"]', wait: 1600},
            {click: '[data-plan="duo"]', wait: 1600},
            {click: '[data-checkout]', wait: 1600},
            {click: '[data-close]'},
        ],
        clickTargets: ['[data-bean], [data-plan], [data-checkout], [data-close]'],
    });
}
