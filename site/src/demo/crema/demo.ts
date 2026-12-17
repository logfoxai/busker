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
        // Every step's click target is already clickable for the visitor; list only the other things they can click.
        clickTargets: ['[data-nav-item], [data-bean], [data-plan]'],
    });

}
