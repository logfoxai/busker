interface CremaParts {
    root: HTMLElement;
    panel: Element | null;
    summaryPlan: Element | null;
    summaryPrice: Element | null;
}

function showScene(root: HTMLElement, scene: string): void {

    root.querySelectorAll<HTMLElement>('[data-scene]').forEach((el) => {

        el.classList.toggle('is-active', el.dataset.scene === scene);

    });
    const nav =
        root.querySelector<HTMLElement>(`[data-scene="${scene}"]`)?.dataset.nav ?? scene;

    root.querySelectorAll<HTMLElement>('[data-nav-item]').forEach((el) => {

        el.classList.toggle('is-active', el.dataset.navItem === nav);

    });

}

function routeClick({root, panel, summaryPlan, summaryPrice}: CremaParts, target: Element): void {

    const nav = target.closest<HTMLElement>('[data-nav-item]');

    if (nav?.dataset.navItem) {

        showScene(root, nav.dataset.navItem);
        return;

    }

    if (target.closest('[data-bean]')) {

        showScene(root, 'plans');
        return;

    }

    const plan = target.closest<HTMLElement>('[data-plan]');

    if (plan) {

        showScene(root, 'checkout');
        if (plan.dataset.name && summaryPlan) summaryPlan.textContent = plan.dataset.name;
        if (plan.dataset.price && summaryPrice) summaryPrice.textContent = plan.dataset.price;
        return;

    }

    if (target.closest('[data-checkout]')) {

        panel?.classList.add('is-open');
        return;

    }

    if (target.closest('[data-close]')) {

        panel?.classList.remove('is-open');
        showScene(root, 'beans');

    }

}

/** Crema splash mock — click handlers and panel state (not part of busker). */
export function wireCremaMock(root: HTMLElement): void {

    const parts: CremaParts = {
        root,
        panel: root.querySelector('[data-panel]'),
        summaryPlan: root.querySelector('[data-summary-plan]'),
        summaryPrice: root.querySelector('[data-summary-price]'),
    };

    root.addEventListener('click', (event) => {

        if (event.target instanceof Element) routeClick(parts, event.target);

    });

    showScene(root, 'beans');

}
