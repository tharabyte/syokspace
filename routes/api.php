<?php

use App\Http\Controllers\Api\V1\IndexController;
use App\Http\Controllers\SecurityTxtController;
use Illuminate\Support\Facades\Route;

/*
| The sold API. JSON via Sanctum bearer tokens. No `/api` prefix: the host says it.
| `/v1` carries `user:api` token routes; `/admin/v1` will carry `admin:api` ones.
*/

Route::prefix('v1')->group(function () {
    Route::get('/', IndexController::class)->name('api.v1.index');
});

// A security.txt covers only the host it is fetched from, so every host
// publishes its own. This one carries the real attack surface.
Route::get('/.well-known/security.txt', SecurityTxtController::class)->name('api.security-txt');
