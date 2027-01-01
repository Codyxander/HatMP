// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from 'cf/config';

export default defineConfig({
	worker: {
		name: 'hatmp',
		compatibilityDate: '2026-12-21',
		workersDev: false,
		previewUrls: false,
		domains: [
			'hatmp.com',
		],
	},
});
