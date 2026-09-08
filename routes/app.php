<?php

use App\Http\Controllers\App\WelcomeController;
use App\Http\Controllers\SecurityTxtController;
use Illuminate\Support\Facades\Route;

/*
| The user app. Inertia pages on the `web` session guard. A route returns a page and
| a write returns a redirect, so nothing here carries an `/api` prefix.
*/

Route::get('/', WelcomeController::class)->name('app.home');

// A security.txt covers only the host it is fetched from, so every host
// publishes its own. This one carries the real attack surface.
Route::get('/.well-known/security.txt', SecurityTxtController::class)->name('app.security-txt');
