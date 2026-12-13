import {test} from 'kizu';
import {
    DEFAULT_MOTION,
    easeInOutCubic,
    glideDurationMs,
    positionAt,
} from './timeline.ts';

test('glideDurationMs: time grows with each doubling of distance, not with distance', (assert) => {

    const times = [0, 10, 100, 300, 1000, 1400].map((px) => glideDurationMs(px));

    assert.equal(times, [200, 239, 417, 570, 764, 820]);

});

test('glideDurationMs: one pixel further never takes less time', (assert) => {

    const quicker = Array.from({length: 2000}, (_, px) => px).filter(
        (px) => glideDurationMs(px + 1) < glideDurationMs(px),
    );

    assert.equal(quicker, []);

});

test('glideDurationMs: motion.glide sets the base and the time per doubling', (assert) => {

    assert.equal(glideDurationMs(0, {glide: {base: 100, perDoubling: 50}}), 100);
    assert.equal(glideDurationMs(40, {glide: {base: 100, perDoubling: 50}}), 150);
    assert.equal(glideDurationMs(120, {glide: {perDoubling: 0}}), DEFAULT_MOTION.glide.base);

});

test('easeInOutCubic: still at both ends, halfway at halfway', (assert) => {

    assert.equal(easeInOutCubic(0), 0);
    assert.equal(easeInOutCubic(0.5), 0.5);
    assert.equal(easeInOutCubic(1), 1);

});

test('positionAt: parks on the target once the glide is done', (assert) => {

    assert.equal(positionAt([0, 0], [10, 20], 1), [10, 20]);
    assert.equal(positionAt([0, 0], [10, 20], 2), [10, 20]);
    assert.equal(positionAt([0, 0], [10, 20], 0), [0, 0]);

});

test('positionAt: default easing sits between start and end at halfway through time', (assert) => {

    const mid = positionAt([0, 0], [10, 20], 0.5);

    assert.equal(mid[0] > 3 && mid[0] < 9, true);
    assert.equal(mid[1] > 6 && mid[1] < 18, true);

});
