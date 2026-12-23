const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const source = readFileSync(
    process.env.MICROTIP_TEST_SOURCE || path.join(__dirname, "..", "tooltip.js"),
    "utf8"
);

// A minimal event/clock fixture exercises the actual script without real-time sleeps.
function fixture() {
    let time = 0;
    let nextTimer = 0;
    const timers = new Map();
    const listeners = new Map();

    function schedule(callback, delay = 0, ...args) {
        const id = ++nextTimer;
        timers.set(id, { at: time + delay, callback: () => callback(...args) });
        return id;
    }

    function advance(ms) {
        const end = time + ms;
        while (true) {
            const next = [...timers].filter(([, timer]) => timer.at <= end)
                .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
            if (!next) break;
            const [id, timer] = next;
            timers.delete(id);
            time = timer.at;
            timer.callback();
        }
        time = end;
    }

    function element(label) {
        const attributes = new Map();
        const item = {
            dataset: label ? { tooltip: label } : {},
            style: { setProperty() {}, removeProperty() {} },
            hidden: false,
            isConnected: true,
            hovered: false,
            offsetWidth: 100,
            offsetHeight: 28,
            getAttribute: name => attributes.get(name) ?? null,
            setAttribute: (name, value) => attributes.set(name, value),
            removeAttribute: name => attributes.delete(name),
            getBoundingClientRect: () => ({ left: 100, top: 100, bottom: 130, width: 40 }),
            closest: selector => selector === ".tooltip" && label ? item : null,
            contains: node => node === item || node?.parent === item,
            matches: selector => selector === ":hover" && item.hovered,
        };
        return item;
    }

    const target = element("Copy link");
    const other = element("Edit document");
    let bubble;
    const document = {
        readyState: "complete",
        querySelector: () => null,
        getElementById: () => null,
        createElement: () => element(),
        body: { appendChild: node => { bubble = node; } },
        addEventListener: (type, handler) => listeners.set(type, handler),
    };

    vm.runInNewContext(source, {
        document,
        matchMedia: () => ({ matches: true }),
        setTimeout: schedule,
        clearTimeout: id => timers.delete(id),
        requestAnimationFrame: callback => schedule(callback, 16),
        cancelAnimationFrame: id => timers.delete(id),
        addEventListener() {},
        getComputedStyle: () => ({ width: "10", borderLeftWidth: "1", borderRightWidth: "1",
            borderTopLeftRadius: "10" }),
        innerWidth: 800, innerHeight: 600,
    }, { filename: "tooltip.js" });

    const dispatch = (type, target, relatedTarget = null) =>
        listeners.get(type)({ target, relatedTarget });

    return {
        target, other, bubble, advance, dispatch,
        enter(element = target) {
            element.hovered = true;
            dispatch("mouseover", element);
        },
        leave(element = target) {
            element.hovered = false;
            dispatch("mouseout", element);
        },
    };
}

function assertHidden({ bubble, target, other }) {
    assert.equal(bubble.hidden, true);
    assert.equal(bubble.dataset.visible, undefined);
    assert.equal(target.getAttribute("aria-describedby"), null);
    assert.equal(other.getAttribute("aria-describedby"), null);
}

function assertVisible(bubble, target, text) {
    assert.equal(bubble.hidden, false);
    assert.equal(bubble.dataset.visible, "true");
    assert.equal(bubble.textContent, text);
    assert.equal(target.getAttribute("aria-describedby"), bubble.id);
}

test("leaving just before the show delay does not display a stale tooltip", () => {
    for (const dwell of [0, 100, 400, 440, 470, 499]) {
        const f = fixture();
        f.enter();
        f.advance(dwell);
        f.leave();
        f.advance(1000);
        assertHidden(f);
    }
});

test("stationary hover opens normally and leaving dismisses it", () => {
    const f = fixture();
    f.enter();
    f.advance(520);
    assertVisible(f.bubble, f.target, "Copy link");
    f.leave();
    f.advance(300);
    assertHidden(f);
});

test("a stale delayed show cannot display a detached or no-longer-hovered target", () => {
    for (const removed of [true, false]) {
        const f = fixture();
        f.enter();
        f.advance(470);
        if (removed) f.target.isConnected = false;
        else f.target.hovered = false;
        f.advance(1000);
        assertHidden(f);
    }
});

test("movement within the same target preserves its pending show", () => {
    const f = fixture();
    const child = { parent: f.target, closest: () => f.target };
    f.enter();
    f.advance(250);
    f.dispatch("mouseout", f.target, child);
    f.dispatch("mouseover", child, f.target);
    f.advance(270);
    assertVisible(f.bubble, f.target, "Copy link");
    f.leave();
    f.advance(300);
    assertHidden(f);
});

test("moving directly to another target opens only its tooltip", () => {
    const f = fixture();
    f.enter();
    f.advance(470);
    f.leave();
    f.enter(f.other);
    f.advance(50);
    assertHidden(f);
    f.advance(500);
    assertVisible(f.bubble, f.other, "Edit document");
    assert.equal(f.target.getAttribute("aria-describedby"), null);
    f.leave(f.other);
    f.advance(300);
    assertHidden(f);
});
