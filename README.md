# uptime-kuma-steps

Cucumber step definitions for Uptime Kuma, the self-hosted monitoring tool, for
[webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built on Playwright and
Cucumber-js.

Uptime Kuma watches sites and services (monitors), keeps their heartbeats, and shows them on its dashboard, on status
pages and in its maintenance windows; its pages change over a socket, without a page load. The steps work on them as a
person sees them, by the names a person reads, and wait on what the app itself says (a monitor's badge, its heartbeats,
a toast, the socket's connection), never for a fixed time. No step phrase names the app.

The steps, their features, the two test sites and CI come with the first release, `2.0.0`.
