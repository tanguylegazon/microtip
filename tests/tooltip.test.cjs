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
    let notify;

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

    function element(label, rect) {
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
            getBoundingClientRect: () => rect,
            closest: selector => selector === ".tooltip" && label ? item : null,
            contains: node => node === item || node?.parent === item,
            matches: selector => selector === ":hover" && item.hovered,
        };
        return item;
    }

    const target = element("Copy link", { left: 100, right: 140, top: 100, bottom: 130, width: 40 });
    const other = element("Edit document", { left: 230, right: 270, top: 100, bottom: 130, width: 40 });
    const background = element(null);
    let bubble;
    const document = {
        readyState: "complete",
        querySelector: () => null,
        getElementById: () => null,
        createElement: () => element(null, { left: 70, right: 170, top: 140, bottom: 168, width: 100 }),
        body: { appendChild: node => { bubble = node; } },
        addEventListener: (type, handler) => listeners.set(type, handler),
    };

    vm.runInNewContext(source, {
        document,
        matchMedia: () => ({ matches: true }),
        MutationObserver: class {
            constructor(callback) { notify = records => { if (this.observing) callback(records); }; }
            observe() { this.observing = true; }
            disconnect() { this.observing = false; }
        },
        setTimeout: schedule,
        clearTimeout: id => timers.delete(id),
        requestAnimationFrame: callback => schedule(callback, 16),
        cancelAnimationFrame: id => timers.delete(id),
        addEventListener() {},
        getComputedStyle: () => ({ width: "10", borderLeftWidth: "1", borderRightWidth: "1",
            borderTopLeftRadius: "10" }),
        innerWidth: 800, innerHeight: 600,
    }, { filename: "tooltip.js" });

    const dispatch = (type, target, relatedTarget = null, details = {}) =>
        listeners.get(type)({ target, relatedTarget, ...details });

    return {
        target, other, bubble, background, advance, dispatch, notify,
        enter(element = target, relatedTarget = null) {
            element.hovered = true;
            dispatch("mouseover", element, relatedTarget);
        },
        leave(element = target, relatedTarget = null, details = {}) {
            element.hovered = false;
            dispatch("mouseout", element, relatedTarget, details);
        },
        move(x, y) {
            dispatch("mousemove", background, null, { clientX: x, clientY: y });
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

test("slow pointer travel across the narrow gap and over the bubble keeps it open", () => {
    const f = fixture();
    f.enter();
    f.advance(520);
    f.leave(f.target, f.background, { clientX: 120, clientY: 131 });
    for (const y of [133, 136, 139]) {
        f.advance(200);
        assertVisible(f.bubble, f.target, "Copy link");
        f.move(120, y);
    }
    f.enter(f.bubble, f.background);
    f.advance(1000);
    assertVisible(f.bubble, f.target, "Copy link");
    f.leave(f.bubble, f.background, { clientX: 180, clientY: 159 });
    f.advance(250);
    assertHidden(f);
});

test("stationary gap and nearby pointer movement outside the actual gap dismiss", () => {
    for (const x of [120, 141]) {
        const f = fixture();
        f.enter();
        f.advance(520);
        f.leave(f.target, f.background, { clientX: x, clientY: 131 });
        f.advance(x === 120 ? 450 : 250);
        assertHidden(f);
    }
    const f = fixture();
    f.enter();
    f.advance(520);
    f.leave(f.target, f.background, { clientX: 120, clientY: 131 });
    f.advance(200);
    f.move(141, 135);
    f.advance(90);
    f.move(142, 135);
    f.advance(160);
    assertHidden(f);
});

test("direct movement between trigger and bubble does not schedule dismissal", () => {
    const f = fixture();
    f.enter();
    f.advance(520);
    f.leave(f.target, f.bubble);
    f.enter(f.bubble, f.target);
    f.advance(1000);
    assertVisible(f.bubble, f.target, "Copy link");
    f.leave(f.bubble, f.target);
    f.enter(f.target, f.bubble);
    f.advance(1000);
    assertVisible(f.bubble, f.target, "Copy link");
    f.leave();
    f.advance(250);
    assertHidden(f);
});

test("Escape dismisses while crossing the gap or directly hovering the bubble", () => {
    for (const overBubble of [false, true]) {
        const f = fixture();
        f.enter();
        f.advance(520);
        f.leave(f.target, f.background, { clientX: 120, clientY: 131 });
        if (overBubble) f.enter(f.bubble, f.background);
        f.dispatch("keydown", f.background, null, { key: "Escape" });
        f.advance(300);
        assertHidden(f);
    }
});

test("switching from an already visible tooltip does not retain its old content", () => {
    const f = fixture();
    f.enter();
    f.advance(520);
    f.leave();
    f.enter(f.other);
    f.advance(250);
    assertHidden(f);
    f.advance(270);
    assertVisible(f.bubble, f.other, "Edit document");
});

test("detached active elements are dismissed and their owned descriptions cleaned up", () => {
    const f = fixture();
    f.enter();
    f.advance(520);
    f.notify([{ type: "childList" }]);
    assertVisible(f.bubble, f.target, "Copy link");
    f.target.isConnected = false;
    f.notify([{ type: "childList" }]);
    f.advance(150);
    assertHidden(f);
});

test("deleting tooltip data removes only the owned ARIA reference", () => {
    const f = fixture();
    f.target.setAttribute("aria-describedby", "hint");
    f.enter();
    f.advance(520);
    assert.equal(f.target.getAttribute("aria-describedby"), "hint ui-tooltip");
    f.target.setAttribute("aria-describedby", "hint ui-tooltip external");
    delete f.target.dataset.tooltip;
    f.notify([{ target: f.target, attributeName: "data-tooltip" }]);
    f.advance(150);
    assert.equal(f.bubble.hidden, true);
    assert.equal(f.target.getAttribute("aria-describedby"), "hint external");
    f.enter(f.other);
    f.advance(520);
    assertVisible(f.bubble, f.other, "Edit document");
    assert.equal(f.target.getAttribute("aria-describedby"), "hint external");
});

test("an existing description token is not owned by the tooltip", () => {
    const f = fixture();
    f.target.setAttribute("aria-describedby", "hint ui-tooltip");
    f.enter();
    f.advance(520);
    f.leave();
    f.advance(250);
    assert.equal(f.bubble.hidden, true);
    assert.equal(f.target.getAttribute("aria-describedby"), "hint ui-tooltip");
});

test("changing a visible tooltip updates its content without restarting the hover delay", () => {
    const f = fixture();
    f.enter();
    f.advance(520);
    f.target.dataset.tooltip = "Link copied";
    f.notify([{ target: f.target, attributeName: "data-tooltip" }]);
    assertVisible(f.bubble, f.target, "Link copied");
    f.leave();
    f.advance(250);
    assertHidden(f);
});

test("adding explicit tooltip text to an aria-label fallback associates its description", () => {
    const f = fixture();
    delete f.target.dataset.tooltip;
    f.target.setAttribute("aria-label", "Copy link");
    f.enter();
    f.advance(520);
    assert.equal(f.bubble.textContent, "Copy link");
    assert.equal(f.target.getAttribute("aria-describedby"), null);
    f.target.dataset.tooltip = "Copy link";
    f.notify([{ target: f.target, attributeName: "data-tooltip" }]);
    assertVisible(f.bubble, f.target, "Copy link");
    f.leave();
    f.advance(250);
    assertHidden(f);
});
