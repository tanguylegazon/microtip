# microtip

**Thoughtful tooltips for web interfaces.**

A small tooltip component that adds contextual hints to existing HTML elements, with automatic positioning and a
customizable appearance.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://tanguylegazon.github.io/assets/microtip/readme/preview-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="https://tanguylegazon.github.io/assets/microtip/readme/preview-light.png">
  <img alt="Microtip displaying a Copy link tooltip beneath a toolbar icon" src="https://tanguylegazon.github.io/assets/microtip/readme/preview-light.png">
</picture>

## Features

- Tooltips that adapt to available space, with directional arrows.
- A consistent appearance in light and dark themes.
- Support for dynamically added targets.
- Accessible descriptions and reduced-motion and forced-colors support.

## Getting started

Include the stylesheet and script:

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/tanguylegazon/microtip@dist/tooltip.min.css">
<script src="https://cdn.jsdelivr.net/gh/tanguylegazon/microtip@dist/tooltip.min.js" defer></script>
```

For reproducible builds, replace `dist` with a specific commit. Alternatively, download the source files
[`tooltip.css`](tooltip.css) and [`tooltip.js`](tooltip.js) and serve them locally.
Keep `LICENSE` with redistributed files.

## Usage

Add the `tooltip` class and `data-tooltip` to an element:

```html
<button class="tooltip" data-tooltip="Changes are saved on this device.">Save</button>
```

While visible, the tooltip is associated with its target through `aria-describedby`. Tooltip content is plain text,
not interactive content. Tooltips also support targets that receive keyboard focus.

Tooltips appear on hover or visible focus, and toggle on touch. Escape, outside touch interactions, and loss of
window focus dismiss the tooltip; hover tooltips also close when the pointer leaves the target.

## Customization

Override the public properties to match your interface:

```css
.ui-tooltip {
    --tooltip-background: Canvas;
    --tooltip-border-color: currentColor;
    --tooltip-color: CanvasText;
    --tooltip-arrow-size: 10px;
    --tooltip-z-index: 80;
}
```

microtip targets modern browsers with support for `closest()`, `matchMedia()`, optional chaining and `color-mix()`.

## Development

```sh
git clone https://github.com/tanguylegazon/microtip.git
cd microtip
node --test
```

The test suite checks the tooltip interaction lifecycle.

Use a local HTML page referencing `tooltip.css` and `tooltip.js` to try the component. The distribution workflow
uses Node.js 24 and publishes the minified stylesheet and script to the `dist` branch.

To build the distribution assets locally:

```sh
npx --yes csso-cli@4.0.2 -i tooltip.css -o tooltip.min.css --comments first-exclamation
npx --yes terser@5.51.2 tooltip.js -o tooltip.min.js -c -m --comments
```

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
