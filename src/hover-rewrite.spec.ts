import {test} from 'kizu';
import {rewriteHoverSelector} from './hover-rewrite.ts';

test('rewriteHoverSelector: :hover also matches the demo hover class', (assert) => {

    assert.equal(rewriteHoverSelector('.btn:hover'), '.btn:is(:hover, .is-hover)');
    assert.equal(rewriteHoverSelector('.row:hover .title'), '.row:is(:hover, .is-hover) .title');

});

test('rewriteHoverSelector: :active also matches the demo press class', (assert) => {

    assert.equal(rewriteHoverSelector('.btn:active'), '.btn:is(:active, .is-pressed)');

});

test('rewriteHoverSelector: every selector in a list and every token in a selector', (assert) => {

    assert.equal(
        rewriteHoverSelector('a:hover, b:active:hover'),
        'a:is(:hover, .is-hover), b:is(:active, .is-pressed):is(:hover, .is-hover)',
    );
    assert.equal(rewriteHoverSelector('li:not(:hover)'), 'li:not(:is(:hover, .is-hover))');
    assert.equal(rewriteHoverSelector('&:hover'), '&:is(:hover, .is-hover)');

});

test('rewriteHoverSelector: leaves other pseudo-classes that start the same way', (assert) => {

    assert.equal(rewriteHoverSelector(':active-view-transition'), ':active-view-transition');
    assert.equal(rewriteHoverSelector('.x:hovered'), '.x:hovered');

});

test('rewriteHoverSelector: leaves strings, attribute selectors, and escaped class names', (assert) => {

    assert.equal(rewriteHoverSelector('[data-x=":hover"]'), '[data-x=":hover"]');
    assert.equal(rewriteHoverSelector('[title*=\':active\'] b'), '[title*=\':active\'] b');
    assert.equal(rewriteHoverSelector('a[href]:hover'), 'a[href]:is(:hover, .is-hover)');
    assert.equal(
        rewriteHoverSelector('.hover\\:underline:hover'),
        '.hover\\:underline:is(:hover, .is-hover)',
    );

});

test('rewriteHoverSelector: selectors that already pair the demo classes are left alone', (assert) => {

    assert.equal(rewriteHoverSelector('.btn:is(:hover, .is-hover)'), '.btn:is(:hover, .is-hover)');
    assert.equal(rewriteHoverSelector('.btn:active, .btn.is-pressed'), '.btn:active, .btn.is-pressed');

});

test('rewriteHoverSelector: selectors without :hover or :active come back unchanged', (assert) => {

    assert.equal(rewriteHoverSelector('.btn:focus-visible'), '.btn:focus-visible');

});
