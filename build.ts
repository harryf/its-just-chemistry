// Bundles src/main.ts and inlines it into one file: index.html. Open it from disk, no server.
const out = await Bun.build({ entrypoints: ["src/main.ts"], minify: true, target: "browser" });
if (!out.success) {
  for (const l of out.logs) console.error(l);
  process.exit(1);
}
const js = (await out.outputs[0].text()).replace(/<\/script/g, "<\\/script");
const html = (await Bun.file("src/index.html").text()).replace("/*__JS__*/", () => js);
await Bun.write("index.html", html);
console.log(`index.html ${(html.length / 1024).toFixed(1)} kB`);
