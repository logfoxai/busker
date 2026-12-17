import logfox from '@logfox/eslint-config';

export default [
    ...logfox,
    {
        ignores: [
            'dist/**',
            'coverage/**',
            'node_modules/**',
            'eslint.config.mjs',
            'assets/**',
            'site/docs-site/**',
            'site/.astro/**',
            'site/astro.config.mjs',
            'site/scripts/**',
            'site/src/content/**',
            'site/assets/**',
        ],
    },
];
