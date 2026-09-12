/**
 * Tiny hash-based client-side router.
 *
 * Register patterns with `router.on(pattern, handler)`.
 * Patterns support named params: `/recipe/:id`.
 * Start listening with `router.start()`.
 */

export class Router {
  constructor() {
    this.routes = [];
    this._onHashChange = this._onHashChange.bind(this);
  }

  /** Register a route. Pattern: `/recipe/:id` or `/` */
  on(pattern, handler) {
    const keys = [];
    const regexStr = pattern
      .replace(/:([^/]+)/g, (_, key) => {
        keys.push(key);
        return '([^/]+)';
      })
      .replace(/\//g, '\\/');

    this.routes.push({
      regex: new RegExp(`^${regexStr}$`),
      keys,
      handler,
    });

    return this;
  }

  start() {
    window.addEventListener('hashchange', this._onHashChange);
    // Fire immediately for the initial load
    if (!window.location.hash) {
      window.location.hash = '#/';
    } else {
      this._onHashChange();
    }
  }

  _onHashChange() {
    const hash = window.location.hash.slice(1) || '/';
    const [path] = hash.split('?');

    for (const route of this.routes) {
      const match = path.match(route.regex);
      if (match) {
        const params = {};
        route.keys.forEach((key, i) => {
          params[key] = decodeURIComponent(match[i + 1]);
        });
        route.handler(params);
        return;
      }
    }

    // No match — could render a 404, but for now just navigate home
    window.location.hash = '#/';
  }
}
