import {fileURLToPath} from 'node:url';
import {defineConfig, mergeConfig} from 'astro/config';
import ossDocs from '@logfox/oss-docs';

export default defineConfig(
    mergeConfig(
        ossDocs({
            name: 'busker',
            site: 'https://busker.logfox.ai',
            repo: 'logfoxai/busker',
            description:
                'Drive a fake product UI with a routine, not a stopwatch. The cursor clicks, so the page changes through your own handlers — and visitors can take over.',
            ogImageAlt: 'busker — scripted cursor demos that click',
            search: {
                lead: 'Search routines, markup, the API, styling, and more.',
                suggestions: ['routines', 'markup', 'steps', 'cursor', 'styling'],
            },
            sidebar: [
                {
                    label: 'Introduction',
                    items: [
                        {label: 'Getting started', slug: 'getting-started'},
                        {label: 'Skill & prompts', slug: 'coding-agents'},
                        {label: 'Markup', slug: 'markup'},
                    ],
                },
                {
                    label: 'Routines',
                    items: [
                        {label: 'Click-driven routines', slug: 'routines'},
                        {label: 'When a visitor takes over', slug: 'taking-over'},
                    ],
                },
                {
                    label: 'Reference',
                    items: [
                        {label: 'API reference', slug: 'api-reference'},
                        {label: 'Styling', slug: 'styling'},
                    ],
                },
                {
                    label: 'Project',
                    items: [{label: 'Development', slug: 'development'}],
                },
            ],
        }),
        {
            vite: {
                // The demo imports the package by name, as readers will; this points it at the source.
                resolve: {
                    alias: {'@logfox/busker': fileURLToPath(new URL('../src/index.ts', import.meta.url))},
                },
            },
        },
    ),
);
