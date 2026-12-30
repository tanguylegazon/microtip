const {readFileSync, writeFileSync} = require("node:fs");
const {transform} = require("lightningcss");

const filename = "tooltip.css";
const {code} = transform({filename, code: readFileSync(filename), minify: true});
writeFileSync("tooltip.min.css", code);
