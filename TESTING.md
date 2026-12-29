# Miruro checks

Run these commands from the repository root with Node.js installed.

```sh
node --check Miruro/module.js
node tests/modules.cjs
```

The tests check the manifest, script URL, four Shirox entry points and error handling with the network offline. Live playback in Shirox is outside the scope of these checks.
