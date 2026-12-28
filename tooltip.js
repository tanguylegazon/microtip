/*!
 * microtip is licensed under the MIT License.
 * Copyright (c) 2026 Tanguy Bonandrini
 * https://github.com/tanguylegazon/microtip/blob/main/LICENSE
 */

(() => {
    const init = () => {
        const hover = matchMedia("(hover: hover) and (pointer: fine)").matches;
        if (document.querySelector(".ui-tooltip")) return;

        const bubble = Object.assign(document.createElement("div"), { className: "ui-tooltip", hidden: true });
        let bubbleId = "ui-tooltip";
        for (let index = 2; document.getElementById(bubbleId); index++) bubbleId = "ui-tooltip-" + index;
        bubble.id = bubbleId;
        const style = bubble.style;
        const data = bubble.dataset;
        const clamp = (v, min, max) => v < min ? min : v > max ? max : v;
        const text = (e) => (e?.dataset.tooltip || e?.getAttribute("aria-label") || "").trim();
        const pick = (e) => e.target.closest?.(".tooltip");
        const delay = 500;
        const leaveDelay = 100;
        const gapDelay = 300;
        const hideDelay = 150;
        const gap = 10;
        const pad = 12;

        let active = null;
        let described = null;
        let mode = 0;
        let crossing = false;
        let showTimer = 0;
        let hideTimer = 0;
        let frame = 0;

        bubble.setAttribute("role", "tooltip");
        bubble.setAttribute("aria-hidden", "true");
        document.body.appendChild(bubble);

        const describe = (element) => {
            if (!element.dataset.tooltip) return;
            const ids = (element.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
            if (!ids.includes(bubble.id)) {
                element.setAttribute("aria-describedby", [...ids, bubble.id].join(" "));
                described = element;
            }
        };
        const undescribe = () => {
            if (!described) return;
            const ids = (described.getAttribute("aria-describedby") || "").split(/\s+/).filter(id => id && id !== bubble.id);
            ids.length ? described.setAttribute("aria-describedby", ids.join(" ")) : described.removeAttribute("aria-describedby");
            described = null;
        };
        const cancelHide = () => {
            clearTimeout(hideTimer);
            crossing = false;
        };

        const place = () => {
            frame = 0;
            if (!active) return;
            if (!active.isConnected) return hide();

            const rect = active.getBoundingClientRect();
            const width = bubble.offsetWidth;
            const height = bubble.offsetHeight;
            const center = rect.left + rect.width / 2;
            const roomBelow = innerHeight - rect.bottom - gap - pad;
            const roomAbove = rect.top - gap - pad;
            const below = roomBelow >= height || roomBelow >= roomAbove;
            const ideal = center - width / 2;
            const min = pad;
            const max = innerWidth - width - pad;
            const computed = getComputedStyle(bubble);
            const borderStart = parseFloat(computed.borderLeftWidth) || 0;
            const borderEnd = parseFloat(computed.borderRightWidth) || 0;
            const contentWidth = width - borderStart - borderEnd;
            const arrowSize = parseFloat(getComputedStyle(bubble, "::before").width) || 10;
            const radius = parseFloat(computed.borderTopLeftRadius) || 0;
            const arrow = Math.min(Math.max(arrowSize, radius) + 2, contentWidth / 2);
            const low = Math.max(min, center - borderStart - contentWidth + arrow);
            const high = Math.min(max, center - borderStart - arrow);
            const left = clamp(ideal, low <= high ? low : min, low <= high ? high : max);
            const arrowLeft = clamp(center - left - borderStart, arrow, contentWidth - arrow);

            data.side = below ? "bottom" : "top";
            style.left = left + "px";
            style.top = (below ? Math.min(rect.bottom + gap, innerHeight - height - pad) : Math.max(pad, rect.top - height - gap)) + "px";
            Math.abs(left - ideal) < .5
                ? style.removeProperty("--_tooltip-arrow-left")
                : style.setProperty("--_tooltip-arrow-left", arrowLeft + "px");
        };

        const queue = () => active && !frame && (frame = requestAnimationFrame(place));

        const show = (element, nextMode) => {
            const value = text(element);
            if (!value || !element.isConnected) return;

            clearTimeout(showTimer);
            cancelHide();
            if (active !== element) {
                undescribe();
                observer.disconnect();
                active = element;
                describe(element);
                observer.observe(document, { childList: true, subtree: true });
                observer.observe(element, { attributes: true, attributeFilter: ["data-tooltip"] });
            }
            mode = nextMode;
            if (mode === 0) data.hoverable = "";
            else delete data.hoverable;
            bubble.textContent = value;
            bubble.hidden = false;
            bubble.setAttribute("aria-hidden", "false");
            place();
            requestAnimationFrame(() => active === element && (data.visible = "true"));
        };

        const hide = () => {
            clearTimeout(showTimer);
            cancelHide();
            frame && cancelAnimationFrame(frame);
            frame = 0;
            observer.disconnect();
            undescribe();
            active = null;
            mode = 0;
            delete data.hoverable;
            delete data.visible;
            hideTimer = setTimeout(() => {
                bubble.hidden = true;
                bubble.setAttribute("aria-hidden", "true");
            }, hideDelay);
        };
        const observer = new MutationObserver(records => {
            if (!active) return;
            if (!active.isConnected) return hide();
            if (!records.some(record => record.target === active && record.attributeName === "data-tooltip")) return;
            const value = text(active);
            if (!active.dataset.tooltip || !value) return hide();
            describe(active);
            if (bubble.textContent !== value) {
                bubble.textContent = value;
                queue();
            }
        });

        const inGap = ({ clientX: x, clientY: y }) => {
            const trigger = active.getBoundingClientRect();
            const tip = bubble.getBoundingClientRect();
            const low = data.side === "bottom" ? trigger.bottom : tip.bottom;
            const high = data.side === "bottom" ? tip.top : trigger.top;
            return x >= Math.max(trigger.left, tip.left) && x <= Math.min(trigger.right, tip.right)
                && y >= low && y <= high;
        };
        const queueHide = (event) => {
            cancelHide();
            // Allow slow travel across the actual gap without retaining a tooltip elsewhere.
            crossing = active !== null && inGap(event);
            hideTimer = setTimeout(hide, crossing ? gapDelay : leaveDelay);
        };

        if (hover) {
            document.addEventListener("mouseover", (event) => {
                if (bubble.contains(event.target)) {
                    if (active && mode === 0) {
                        clearTimeout(showTimer);
                        cancelHide();
                    }
                    return;
                }
                const element = pick(event);
                if (!element || mode || element.contains(event.relatedTarget)) return;
                if (element === active) {
                    cancelHide();
                    return;
                }
                if (active) hide();
                clearTimeout(showTimer);
                showTimer = setTimeout(() => {
                    if (element.isConnected && element.matches(":hover")) show(element, 0);
                }, delay);
            });

            document.addEventListener("mouseout", (event) => {
                if (mode) return;
                if (bubble.contains(event.target)) {
                    if (active && !bubble.contains(event.relatedTarget) && !active.contains(event.relatedTarget))
                        queueHide(event);
                    return;
                }
                const element = pick(event);
                if (!element || element.contains(event.relatedTarget)) return;
                clearTimeout(showTimer);
                if (element === active && !bubble.contains(event.relatedTarget)) queueHide(event);
            });

            document.addEventListener("mousemove", event => {
                if (crossing) queueHide(event);
            }, { passive: true });
        }

        document.addEventListener("focusin", (event) => {
            const element = pick(event);
            if (!element) return;
            requestAnimationFrame(() => {
                const focused = document.activeElement;
                element.contains(focused) && focused.matches(":focus-visible") && show(element, 2);
            });
        });

        document.addEventListener("focusout", (event) => {
            const element = pick(event);
            if (element === active && mode === 2 && !element.contains(event.relatedTarget)) hide();
        });

        document.addEventListener("pointerup", (event) => {
            if (event.pointerType === "mouse") return;
            const element = pick(event);
            if (!element) return mode === 1 && hide();
            element === active && mode === 1 && !bubble.hidden ? hide() : show(element, 1);
        });

        document.addEventListener("keydown", (event) => event.key === "Escape" && active && hide());
        document.addEventListener("visibilitychange", () => document.hidden && hide());
        document.addEventListener("scroll", queue, { passive: true, capture: true });
        addEventListener("resize", queue);
        addEventListener("blur", hide);
    };

    document.readyState === "loading"
        ? document.addEventListener("DOMContentLoaded", init, { once: true })
        : init();
})();
