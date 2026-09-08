<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Http\Response;

class SecurityTxtController extends Controller
{
    /**
     * RFC 9116 requires an expiry and treats the file as invalid once it passes, which
     * leaves researchers with a channel that looks published and is not. The RFC also
     * recommends staying under a year.
     *
     * SecurityTxtTest fails a month before this date, so the reminder is a red build
     * rather than a calendar entry someone has to still be receiving.
     */
    public const EXPIRES = '2027-06-30T00:00:00Z';

    /**
     * A security.txt covers only the host it was fetched from, never a sibling or a
     * parent, so every host we serve gets its own naming itself in Canonical.
     *
     * The scheme is fixed rather than read from the request: the RFC requires https, and
     * behind a proxy the request scheme reflects the origin hop rather than the browser.
     */
    public function __invoke(Request $request): Response
    {
        $body = collect([
            'Contact: mailto:security@syoksheet.com',
            'Expires: '.self::EXPIRES,
            'Preferred-Languages: en',
            'Canonical: https://'.$request->getHost().'/.well-known/security.txt',
        ])->implode("\n")."\n";

        return response($body)->header('Content-Type', 'text/plain; charset=utf-8');
    }
}
