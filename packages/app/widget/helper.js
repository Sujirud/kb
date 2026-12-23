// The helper in every widget document. It gives the widget `kb`, through which it gets its data and the page's theme
// and text size from the app, and draws itself for paper; and it tells the app how tall the widget is and what goes
// wrong in it, so the app sizes the frame and shows an error box. The document's origin is opaque, so messages go to
// any origin, and each side takes them only from the other's window.
(() => {
  'use strict';
  const post = (message) => parent.postMessage({ kb: 1, ...message }, '*');
  // The helper's own timers and frames, which the guard below leaves out.
  const { setTimeout, clearTimeout, requestAnimationFrame } = window;

  /** The line in the widget file of a line in this document, whose body starts with the file's first line. */
  const fileLine = (line) => line - Number(document.documentElement.dataset.kbLine) + 1;
  /** The line of the widget file an error was thrown from: the first place in this document on its stack. */
  const stackLine = (error) => {
    const after = typeof error?.stack === 'string' ? error.stack.split(`${location.href}:`)[1] : undefined;
    return after === undefined ? undefined : fileLine(parseInt(after, 10));
  };

  // Each error reaches the app once, with the line of the widget file it happened on when the browser tells it.
  const reported = new WeakSet();
  let reporting = false;
  const report = (error, line = stackLine(error)) => {
    if (typeof error === 'object' && error !== null) {
      if (reported.has(error)) return;
      reported.add(error);
    }
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    post({ type: 'error', message, ...(line > 0 && { line }) });
    // The browser reports a rethrown error to the window in the same task.
    reporting = true;
    setTimeout(() => (reporting = false));
  };

  addEventListener('error', (event) => {
    // A script or picture that could not load fires an error at its element, which the window sees while capturing.
    if (event.target !== window) {
      const url = event.target.src ?? event.target.href?.baseVal;
      if (url) report(`${url} could not be loaded.`);
      return;
    }
    if (event.error === null) {
      // A guard below reported it already, or observers below have just run.
      if (reporting || observing) return;
      // WebKit hides every error that reaches the window of a document with an opaque origin, and nothing guards
      // the script's first run.
      report(`${event.message} This browser hides the error's details from a sandboxed widget; Chrome shows them.`);
      return;
    }
    report(event.error ?? event.message, event.filename === location.href ? fileLine(event.lineno) : undefined);
  }, true);
  addEventListener('unhandledrejection', (event) => report(event.reason));

  // The callbacks a widget hands the browser run inside a guard, which reports their errors before WebKit hides them.
  const guard = (callback) => function (...args) {
    try {
      return callback.apply(this, args);
    } catch (error) {
      report(error);
      throw error;
    }
  };
  const guarded = new WeakMap();
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (typeof listener === 'function' && !guarded.has(listener)) guarded.set(listener, guard(listener));
    return add.call(this, type, guarded.get(listener) ?? listener, options);
  };
  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    return remove.call(this, type, guarded.get(listener) ?? listener, options);
  };
  for (const name of ['setTimeout', 'setInterval', 'requestAnimationFrame']) {
    const original = window[name];
    window[name] = (callback, ...rest) => original.call(window, typeof callback === 'function' ? guard(callback) : callback, ...rest);
  }
  // A widget that changes a size in its ResizeObserver callback, as one that redraws to fit does, makes the browser
  // put the notifications left over off to the next frame, and say so with an error event that is no error of the
  // widget's, in the same task. WebKit hides that message too, so the helper notes that observers have just run.
  let observing = false;
  const Observer = window.ResizeObserver;
  window.ResizeObserver = class extends Observer {
    constructor(callback) {
      const guarded = typeof callback === 'function' ? guard(callback) : callback;
      super(function (...args) {
        observing = true;
        setTimeout(() => (observing = false));
        return guarded.apply(this, args);
      });
    }
  };

  // A callback the helper runs itself has its error reported, and the others still run.
  const run = (callback, value) => {
    try {
      callback(value);
    } catch (error) {
      report(error);
    }
  };
  const callbacks = { theme: [], data: [] };
  // The theme and the data, once the app has sent them; a callback added later gets them at once.
  const latest = {};
  const deliver = (type, value) => {
    latest[type] = value;
    for (const callback of callbacks[type]) run(callback, value);
  };
  const root = document.documentElement;
  let themed;
  const firstTheme = new Promise((resolve) => (themed = resolve));
  // The theme's colours are tokens on the root, and rem follows the size of the note's text.
  const applyTheme = (theme) => {
    root.dataset.theme = theme.mode;
    root.style.fontSize = `${theme.fontSize}px`;
    deliver('theme', theme);
    themed();
  };

  let exporter;
  const needsFunction = (name, callback) => {
    if (typeof callback !== 'function') throw new TypeError(`kb.${name} needs a function.`);
  };
  const register = (type, name) => (callback) => {
    needsFunction(name, callback);
    callbacks[type].push(callback);
    if (type in latest) run(callback, latest[type]);
  };
  window.kb = Object.freeze({
    onData: register('data', 'onData'),
    onTheme: register('theme', 'onTheme'),
    onExport(callback) {
      needsFunction('onExport', callback);
      exporter = callback;
    },
  });

  // A picture may be asked for right after the frame got the size of paper, which reaches this document later than the
  // message does: this waits for the size, and for the two frames in which resize events and observers redraw the
  // widget. A browser that draws no frames, as for a page out of sight, waits half a second.
  const settled = (width) => new Promise((resolve) => {
    const check = () => {
      if (innerWidth === width) requestAnimationFrame(() => requestAnimationFrame(resolve));
    };
    add.call(window, 'resize', check);
    setTimeout(resolve, 500);
    check();
  });

  // The widget as it is now, drawn in the light theme for paper. The theme changes and changes back within one
  // task, so the page never paints it.
  const picture = () => {
    if (exporter === undefined) return null;
    const shown = latest.theme;
    const relight = shown !== undefined && shown.mode !== 'light';
    if (relight) applyTheme(Object.freeze({ ...shown, mode: 'light' }));
    try {
      const image = exporter();
      if (typeof image === 'string' && (/^\s*<svg[\s>]/.test(image) || image.startsWith('data:image/png;base64,'))) return image;
      report('kb.onExport needs a function that returns an <svg> element as text or a PNG data URL.');
    } catch (error) {
      report(error);
    } finally {
      if (relight) applyTheme(shown);
    }
    return null;
  };

  add.call(window, 'message', (event) => {
    const message = event.data;
    if (event.source !== parent || message?.kb !== 1) return;
    if (message.type === 'theme' && ['light', 'dark'].includes(message.mode) && Number.isFinite(message.fontSize) && message.fontSize > 0) {
      const shown = latest.theme;
      // The widget redraws only for a theme or size it is not showing.
      if (shown?.mode === message.mode && shown.fontSize === message.fontSize) return;
      applyTheme(Object.freeze({ mode: message.mode, fontSize: message.fontSize }));
    } else if (message.type === 'data' && 'data' in message) {
      deliver('data', message.data);
    } else if (message.type === 'export') {
      const send = () => post({ type: 'export', image: picture() });
      if (message.width === undefined) send();
      else settled(message.width).then(send);
    }
  });

  // The height goes to the app once the widget has its theme and the fonts have loaded, so the frame shows the
  // widget as it will stay, and then after every change, at most every 50 ms. A timer, not an animation frame:
  // browsers pause those in a frame that is off the screen.
  let timer = 0;
  const measure = () => {
    clearTimeout(timer);
    timer = setTimeout(() => post({ type: 'height', height: Math.ceil(root.getBoundingClientRect().height) }), 50);
  };

  // A slider's filled part is as long as its value, which the base styles read from --p.
  const fill = (input) => {
    const min = input.min === '' ? 0 : Number(input.min);
    const max = input.max === '' ? 100 : Number(input.max);
    input.style.setProperty('--p', `${max > min ? ((input.valueAsNumber - min) / (max - min)) * 100 : 0}%`);
  };
  const isSlider = (target) => target instanceof HTMLInputElement && target.type === 'range';
  add.call(document, 'input', (event) => isSlider(event.target) && fill(event.target), true);

  // By now the widget's script has run and asked for what it needs, so the app may send it.
  add.call(document, 'DOMContentLoaded', () => {
    // A document the app could not make from the widget file says why on its root.
    const problem = root.dataset.kbError;
    if (problem) report(problem);
    document.querySelectorAll('input[type="range"]').forEach(fill);
    post({ type: 'ready' });
    firstTheme.then(() => document.fonts.ready).then(() => new ResizeObserver(measure).observe(root));
  });
})();
