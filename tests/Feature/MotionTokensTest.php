<?php

/**
 * Svelte transitions run in JavaScript and cannot read a CSS custom property, so the
 * durations are written twice. Nothing else notices when the two drift apart, and the
 * symptom is a transition that no longer matches the CSS beside it.
 */
it('keeps the javascript durations in step with the tokens', function () {
    $scss = (string) file_get_contents(resource_path('scss/_semantic.scss'));
    $motion = (string) file_get_contents(resource_path('ts/lib/motion.ts'));

    preg_match_all('/--duration-([a-z]+):\s*(\d+)ms/', $scss, $tokens);
    preg_match_all('/^\s{2}([a-z]+):\s*(\d+),$/m', $motion, $constants);

    $fromScss = array_combine($tokens[1], array_map(intval(...), $tokens[2]));
    $fromTypeScript = array_combine($constants[1], array_map(intval(...), $constants[2]));

    ksort($fromScss);
    ksort($fromTypeScript);

    expect($fromTypeScript)->toBe($fromScss);
});
