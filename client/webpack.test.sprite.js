import 'dotenv/config';
import webpackConfig from './webpack.config.js';

// Build a separate webpack config for testing,
// which uses the same config as the main webpack.config.js,
// but with a different entry point (app.test.js)
// and output filename (bundle.test.js).
// This allows us to run tests without affecting the main build configuration.
// usage: webpack --config webpack.test.sprite.js

/** @type {import('webpack').Configuration} */
const config = {
	...webpackConfig,
	...{
		entry: {
			sprite: './src/sprite.test.js',
		}
	}
}

export default config;
