## When to use

- Something the reader learns by changing a value and watching what follows: a slider that moves a chart, a small simulation, a calculator.
- Put a sentence before the widget that says what to try.

## When not to use

- For something that does not change as the reader plays with it. A picture, a table or a Mermaid diagram shows it with less code, and prints as it is.
- For data from the internet: a widget cannot make requests. Save the data as a CSV or JSON file in the note's folder instead.

## The file

A widget is an HTML file in the note's folder, usually in `widgets/`. It holds only what goes in the body of a page: elements, a `<style>` and a `<script>`. The app makes the page around it, with the app's fonts, colour tokens and controls, and runs it in a sandbox. Each example at the end of this page is a whole widget with its files: start from the one closest to what you need.

- Colours come from the app's tokens: `var(--ink)` for text, `var(--ink-2)` for secondary text, `var(--pen)` for what stands out, `var(--bar)` for chart bars, `var(--rule)` for lines. The widget sits on the frame's colour, so set no background.
- Text sizes are in `rem`; `1rem` is the size of the note's text.
- `<input type="range">`, `<input type="checkbox">`, `<button>` and `<select>` already look like the app's controls; leave them unstyled apart from their layout.
- Put any `:hover` style of your own inside `@media (hover: hover) { … }`: a phone keeps it on whatever was tapped last.
- The frame is about 770px wide on a computer and about 310px on a phone, so lay the widget out for both. Give each slider, with its label and value, a `.control` of its own, as the slider example does, for any number of them.
- An SVG with only a `viewBox`, like the bars of the slider example, shrinks to the frame's width, and its text with it: on a phone, to about 5px. Put labels in HTML around such an SVG, or measure the frame and draw at its width, as the chart example does.
- `libs=["name"]` loads `vendor/name.js` before the file. Only libraries already in `vendor/` can be used; adding one needs the owner's approval.
- The sandbox blocks requests of any kind, including pictures and fonts from other sites, and storage such as `localStorage`. Keep state in variables, and draw pictures as SVG or on a canvas.

## Data, the theme and paper

The script gets `kb`, through which the app hands it what it cannot fetch itself:

- `kb.onData((data) => …)` gets the file that `data` names. A CSV file comes as an array of objects keyed by its header row, with every value as text, and a JSON file as what it holds. When the file changes, the callback runs again with the new data, so draw from scratch each time.
- `kb.onTheme(({ mode, fontSize }) => …)` runs when the reader changes the theme or the text size. `mode` is `light` or `dark`, and `fontSize` is the note's text size in pixels, which is also `1rem`. The tokens already follow the theme, so a widget whose colours are all `var(--…)` in its CSS needs no callback; one that writes colours or sizes into its SVG, as D3 does, draws again here.
- `kb.onExport(() => …)` returns a picture of the widget as it is now, which paper shows above the text inside the tag: an `<svg>` element as text, with a `viewBox` or a `width` and `height` in pixels, or a PNG data URL. The widget gets the light theme just before, on a dark page too, and its `kb.onTheme` callbacks run, so draw in them at once, not in a timer. The picture stands on its own, so its colours and font are values, not `var(--…)` or classes; the font is `Bai Jamjuree`, and 18px in the picture is as tall as the note's text. Draw a canvas for it without `devicePixelRatio`, which makes the picture larger from a sharper screen. Give one for every widget that draws something, such as a chart: a reader exports the note as a PDF after playing, and gets what they left. Paper has no controls, so write the values they chose in the picture. A widget that only calculates needs just the text inside its tag.

The data and the theme arrive after the script has run and before the widget shows. The chart example draws a CSV file with D3 (`libs=["d3"]`) in both callbacks, and returns its SVG from `kb.onExport`.

## The rest of the tag

- `data` names a CSV or JSON file in the note's folder, such as `data/loss.csv`, for `kb.onData`.
- `height` is about how tall the widget is on a computer, in pixels. The page keeps that much room while the widget loads, then the frame takes the widget's own height, up to 1600px.
- The text between `{% widget %}` and `{% /widget %}` is the caption under the widget, and what paper shows under the picture from `kb.onExport`, or in place of the widget without one. Say what the widget shows, in a sentence or two with its numbers.

## Checking it

`npx --no kb check` reads the data file as the widget gets it and reports the line where it cannot, but it does not run the script, so open the note in the app at about 1280px and about 390px wide, try every control, and read the text in the widget at both widths.

Then see it on paper: open the note's address with `?export=pdf` after it, such as `http://127.0.0.1:4747/tcp-handshake/?export=pdf`, which shows the pages of the PDF, or export from the … menu of the note to get the widget as you left it. Read the picture's text, and check that its numbers match the text under it.

Some browsers that agents drive block frames, which leaves the widget on "กำลังโหลด widget" even after ten seconds on the screen. There, open the widget's own document at both of its widths, about 770px and about 310px: `/widgets/` and the file's path from the repository root, such as `http://127.0.0.1:4747/widgets/notes/networking/tcp-handshake/widgets/packet-loss.html`, with `+d3` before `.html` for `libs=["d3"]`. Only the note sends data and the theme, so a widget that draws only in `kb.onData` or `kb.onTheme` stays empty there. The PDF of such a browser has a box with an error in place of the picture too. Tell the owner which way you checked it and what you could not see.

## Common mistakes

- A script that fails. Open the note in the app, which shows the error and its line in the file in place of the widget. Safari hides the details of an error thrown as the script first runs, so look in Chrome.
- A whole page with `<html>`, `<head>` or `<body>`, or a `<script src>` to a website. The file is only the body's content, and libraries come from `vendor/`.
- Font sizes in `px`, which do not follow the note's text size.
- Numbers from a CSV file used as text: `'10' + 5` is `'105'`. Convert them with `Number()`.
- Drawing new data on top of the old: `kb.onData` runs again when the file changes.
- A picture from `kb.onExport` that uses `var(--…)` or the widget's classes, which mean nothing on paper.
- A widget with neither text inside the tag nor a picture from `kb.onExport`, which `kb check` reports: paper cannot run the script.
