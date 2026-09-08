<?php

use App\Enums\Domain;
use App\Http\Controllers\SecurityTxtController;
use Illuminate\Support\Carbon;

/**
 * RFC 9116 scopes a security.txt to the host it was fetched from: it covers neither a
 * sibling host nor a parent. Serving it only on the apex would leave the sold API, the
 * product and the admin panel, which carry the actual attack surface, with no published
 * way to report anything.
 */
it('serves security.txt on every host', function (Domain $domain) {
    $response = $this->get('https://'.$domain->host().'/.well-known/security.txt');

    $response->assertOk()->assertHeader('Content-Type', 'text/plain; charset=utf-8');

    expect($response->getContent())
        ->toContain('Contact: mailto:security@syoksheet.com')
        ->toContain('Canonical: https://'.$domain->host().'/.well-known/security.txt');
})->with(Domain::cases());

/**
 * The RFC requires an RFC 3339 timestamp. A value Carbon can parse but a scanner cannot,
 * such as a bare date, would otherwise ship unnoticed.
 */
it('states the expiry in the format the rfc requires', function () {
    $body = $this->get('https://'.Domain::Public->host().'/.well-known/security.txt')->getContent();

    preg_match('/^Expires: (.+)$/m', $body, $matches);

    expect($matches[1] ?? '')->toMatch('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/');
});

/**
 * This is the reminder. The RFC treats the file as invalid once the expiry passes, so
 * the build goes red a month out rather than leaving a channel that looks published and
 * answers nowhere.
 */
it('does not expire within the next month', function () {
    $expires = Carbon::parse(SecurityTxtController::EXPIRES);

    expect($expires->isAfter(now()->addMonth()))->toBeTrue(
        "security.txt expires {$expires->toDateString()}. Extend SecurityTxtController::EXPIRES ".
        'and confirm security@syoksheet.com is still monitored.'
    );
});

/**
 * The RFC recommends staying under a year, so a stale file is never long-lived.
 */
it('does not expire more than a year out', function () {
    expect(Carbon::parse(SecurityTxtController::EXPIRES)->isBefore(now()->addYear()))->toBeTrue();
});

/**
 * Researchers and scanners try the bare path too, and it predates the well-known one.
 */
it('redirects the legacy path to the well-known one', function () {
    $this->get('https://'.Domain::Public->host().'/security.txt')
        ->assertRedirect('/.well-known/security.txt');
});
