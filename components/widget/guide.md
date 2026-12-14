## When to use

- Something the reader learns by changing a value and watching what follows: a slider that moves a chart, a small simulation, a calculator.
- Put a sentence before the widget that says what to try.

## When not to use

- For something that does not change as the reader plays with it. A picture, a table or a Mermaid diagram shows it with less code, and prints as it is.
- For data from the internet: a widget cannot make requests. Save the data as a CSV or JSON file in the note's folder instead.

## The file

A widget is an HTML file in the note's folder, usually in `widgets/`. It holds only what goes in the body of a page: elements, a `<style>` and a `<script>`. The app makes the page around it, with the app's fonts, colour tokens and controls, and runs it in a sandbox:

```html
<div class="controls">
  <div class="control">
    <label for="loss">อัตราการสูญหาย</label>
    <input id="loss" type="range" min="0" max="20" value="10">
    <output id="loss-out" for="loss"></output>
  </div>
</div>
<svg id="chart" viewBox="0 0 520 140" aria-hidden="true"></svg>

<style>
  body { display: grid; gap: 16px; }
  .controls { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px 14px; font-size: .8333rem; }
  /* each control is a row of the same columns, so labels, sliders and values line up however many there are */
  .control { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; row-gap: 8px; }
  .controls output { font-family: var(--font-mono); font-weight: 600; min-width: 3.5ch; text-align: right; }
  /* on a phone the label and value share a row, and the slider takes the next */
  @media (max-width: 520px) {
    .controls { grid-template-columns: 1fr auto; }
    .control input { grid-column: 1 / -1; grid-row: 2; }
  }
  .bar { fill: var(--bar); }
  .bar.chosen { fill: var(--pen); }
</style>

<script>
  const slider = document.getElementById('loss');
  // The average time to connect at an RTT of 50 ms, when a lost SYN or SYN-ACK waits a 1 s timeout.
  const time = (loss) => 50 + (1 / (1 - loss) ** 2 - 1) * 1000;
  const draw = () => {
    const chosen = Number(slider.value);
    let bars = '';
    for (let i = 0; i <= 20; i++) {
      const h = (time(i / 100) / time(0.2)) * 140;
      bars += `<rect class="bar${i === chosen ? ' chosen' : ''}" x="${i * 25}" y="${140 - h}" width="20" height="${h}" rx="3"/>`;
    }
    document.getElementById('chart').innerHTML = bars;
    document.getElementById('loss-out').textContent = `${chosen}%`;
  };
  slider.addEventListener('input', draw);
  draw();
</script>
```

- Colours come from the app's tokens: `var(--ink)` for text, `var(--ink-2)` for secondary text, `var(--pen)` for what stands out, `var(--bar)` for chart bars, `var(--rule)` for lines. The widget sits on the frame's colour, so set no background.
- Text sizes are in `rem`; `1rem` is the size of the note's text.
- `<input type="range">`, `<input type="checkbox">`, `<button>` and `<select>` already look like the app's controls; leave them unstyled apart from their layout.
- Put any `:hover` style of your own inside `@media (hover: hover) { … }`: a phone keeps it on whatever was tapped last.
- The frame is about 770px wide on a computer and about 310px on a phone, so lay the widget out for both. Give each slider, with its label and value, a `.control` of its own, as above, for any number of them.
- An SVG with only a `viewBox`, like the chart above, shrinks to the frame's width, and its text with it: on a phone, to about 5px. Put labels in HTML around such an SVG, or measure the frame and draw at its width, as the D3 chart below does.
- `libs=["name"]` loads `vendor/name.js` before the file. Only libraries already in `vendor/` can be used; adding one needs the owner's approval.
- The sandbox blocks requests of any kind, including pictures and fonts from other sites, and storage such as `localStorage`. Keep state in variables, and draw pictures as SVG or on a canvas.

## Data, the theme and paper

The script gets `kb`, through which the app hands it what it cannot fetch itself:

- `kb.onData((data) => …)` gets the file that `data` names. A CSV file comes as an array of objects keyed by its header row, with every value as text, and a JSON file as what it holds. When the file changes, the callback runs again with the new data, so draw from scratch each time.
- `kb.onTheme(({ mode, fontSize }) => …)` runs when the reader changes the theme or the text size. `mode` is `light` or `dark`, and `fontSize` is the note's text size in pixels, which is also `1rem`. The tokens already follow the theme, so a widget whose colours are all `var(--…)` in its CSS needs no callback; one that writes colours or sizes into its SVG, as D3 does, draws again here.
- `kb.onExport(() => …)` returns a picture of the widget as it is now, which paper shows above the text inside the tag: an `<svg>` element as text, or a PNG data URL. The helper switches the widget to the light theme and runs the `kb.onTheme` callbacks just before, so draw in them at once, not in a timer. The picture stands on its own, so its colours and font are values, not `var(--…)` or classes.

The data and the theme arrive after the script has run and before the widget shows. A chart with D3 (`libs=["d3"]`) from a CSV file whose columns are `loss` and `time`:

```html
<div id="chart"></div>

<script>
  const chart = d3.select('#chart');
  let rows = [];
  // Colours and the font go into the SVG as values, so the picture for paper stands on its own.
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const draw = () => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const width = chart.node().clientWidth;
    const height = 12 * rem;
    const margin = { top: rem, right: rem, bottom: 2 * rem, left: 3.5 * rem };
    const x = d3.scaleLinear([0, d3.max(rows, (d) => d.loss)], [margin.left, width - margin.right]);
    const y = d3.scaleLinear([0, d3.max(rows, (d) => d.time)], [height - margin.bottom, margin.top]).nice();
    chart.selectChildren().remove();
    const svg = chart.append('svg')
      .attr('width', width).attr('height', height).attr('viewBox', `0 0 ${width} ${height}`)
      .attr('color', token('--ink-2')).attr('font-family', getComputedStyle(document.body).fontFamily).attr('font-size', 0.75 * rem);
    // d3 gives each axis its own font, which would hide the page's.
    svg.append('g').attr('transform', `translate(0,${height - margin.bottom})`)
      .call(d3.axisBottom(x).ticks(5).tickFormat((d) => `${d}%`)).attr('font-family', null).attr('font-size', null);
    svg.append('g').attr('transform', `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).ticks(4).tickFormat((d) => `${d} ms`)).attr('font-family', null).attr('font-size', null);
    svg.append('path').datum(rows)
      .attr('fill', 'none').attr('stroke', token('--pen')).attr('stroke-width', 2.5)
      .attr('d', d3.line((d) => x(d.loss), (d) => y(d.time)));
  };

  kb.onData((data) => {
    // Every value in a CSV file is text.
    rows = data.map((row) => ({ loss: Number(row.loss), time: Number(row.time) }));
    draw();
  });
  kb.onTheme(draw);
  addEventListener('resize', draw);
  kb.onExport(() => new XMLSerializer().serializeToString(chart.select('svg').node()));
</script>
```

- The chart measures the frame and draws again when it changes width, so its text keeps the note's size on a phone.
- `XMLSerializer` writes the SVG with its namespace, which a picture on its own needs.

## The rest of the tag

- `data` names a CSV or JSON file in the note's folder, such as `data/loss.csv`, for `kb.onData`.
- `height` is about how tall the widget is on a computer, in pixels. The page keeps that much room while the widget loads, then the frame takes the widget's own height, up to 1600px.
- The text between `{% widget %}` and `{% /widget %}` is the caption under the widget, and what paper shows under the picture from `kb.onExport`, or in place of the widget without one. Say what the widget shows, in a sentence or two with its numbers.

## Checking it

`npx --no kb check` reads the data file as the widget gets it and reports the line where it cannot, but it does not run the script, so open the note in the app at about 1280px and about 390px wide, try every control, and read the text in the widget at both widths.

Some browsers that agents drive block frames, which leaves the widget on "กำลังโหลด widget". There, open the widget's own document at both of its widths, about 770px and about 310px: `/widgets/` and the file's path from the repository root, such as `http://127.0.0.1:4747/widgets/notes/networking/tcp-handshake/widgets/packet-loss.html`, with `+d3` before `.html` for `libs=["d3"]`. Only the note sends data and the theme, so a widget that draws only in `kb.onData` or `kb.onTheme` stays empty there. Tell the owner which way you checked it and what you could not see.

## Common mistakes

- A script that fails. Open the note in the app, which shows the error and its line in the file in place of the widget. Safari hides the details of an error thrown as the script first runs, so look in Chrome.
- A whole page with `<html>`, `<head>` or `<body>`, or a `<script src>` to a website. The file is only the body's content, and libraries come from `vendor/`.
- Font sizes in `px`, which do not follow the note's text size.
- Numbers from a CSV file used as text: `'10' + 5` is `'105'`. Convert them with `Number()`.
- Drawing new data on top of the old: `kb.onData` runs again when the file changes.
- A picture from `kb.onExport` that uses `var(--…)` or the widget's classes, which mean nothing on paper.
- A widget with neither text inside the tag nor a picture from `kb.onExport`, which `kb check` reports: paper cannot run the script.
