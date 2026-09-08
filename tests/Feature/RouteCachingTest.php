<?php

use Illuminate\Routing\Route as RoutingRoute;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;

/**
 * The deploy runs route:cache. A route it cannot serialize fails the deploy at that
 * step, and nothing else in the suite would notice, because every route works fine
 * uncached in local development and in CI.
 */
it('can cache every registered route', function () {
    expect(Artisan::call('route:cache'))->toBe(0);
})->after(fn () => Artisan::call('route:clear'));

/**
 * A closure route does cache, because Laravel serializes it, but the serialization is
 * signed with APP_KEY: rotating the key leaves the cache unreadable until it is rebuilt.
 * A controller is cached by name and has no such tie.
 *
 * Only our own routes are checked. Laravel's health check and storage routes are
 * closures we do not control, and they cache without complaint.
 */
it('routes to controllers rather than closures', function () {
    $closures = collect(Route::getRoutes()->getRoutes())
        ->filter(fn (RoutingRoute $route) => Str::startsWith($route->getName() ?? '', [
            'public.', 'app.', 'admin.', 'api.',
        ]))
        ->filter(fn (RoutingRoute $route) => $route->getAction('uses') instanceof Closure)
        ->map(fn (RoutingRoute $route) => $route->uri())
        ->values()
        ->all();

    expect($closures)->toBe([]);
});
