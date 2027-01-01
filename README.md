# MyHub web client

The React web app of MyHub, a video site that a creator runs under their own name: library and player, accounts,
checkout and the admin panel.

**Start here:** the backend repository, https://github.com/mariuszbyahoo/myhub-api, is the main page of the project
(features, architecture, live instance).

## Stack

React 18 (Create React App), MUI, React Router, react-hook-form, i18next (English and Polish), hls.js. Tests with Jest
and React Testing Library, browser suites with Playwright. Production image: nginx in Docker.

## Run it locally

Start the API first, as described in the
[backend README](https://github.com/mariuszbyahoo/myhub-api#run-it-locally), including the step that registers this
client. Then, with Node 20:

```bash
npm ci
npm start
```

The app serves https://localhost:44495 and talks to the API on https://localhost:7034 (`.env.development`).
`.env.production` holds placeholder values: set your own hosts and client id before building for production.

## Tests

| Suites | Tests | Line coverage | Branch coverage |
| --- | --- | --- | --- |
| 109 passed | 1,380 passed, 1 skipped | 73.3 % (4,445 of 6,067 lines) | 68.5 % |

```bash
CI=true npm run test:coverage
```

The skipped test compares the page-engine fixtures with the backend's copy. It runs only when the backend is checked
out next to this repository in a folder named `CreativeCookies.VideoHosting`.

## Author

Mariusz Budzisz, [linkedin.com/in/mbudzisz](https://www.linkedin.com/in/mbudzisz)

Project site: [promo.myhub.com.pl](https://promo.myhub.com.pl). Paid installation is available; the software itself is free.

## License

[MIT](LICENSE). The bundled Inter font notice is in `brand-assets/myhub/source/OFL-Inter.txt`.

## AI training / text and data mining

Rights to use this repository for text and data mining and AI model training
are reserved. See [NOTICE](./NOTICE).
