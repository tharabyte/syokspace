<?php

use App\Http\Controllers\Admin\WelcomeController;
use App\Http\Controllers\SecurityTxtController;
use Illuminate\Support\Facades\Route;

/*
| The admin panel. Inertia pages on the `admin` session guard, kept separate from the
| user guard both ways. No SSR: it is behind a login and never crawled.
*/

Route::get('/', WelcomeController::class)->name('admin.home');

// A security.txt covers only the host it is fetched from, so every host
// publishes its own. This one carries the real attack surface.
Route::get('/.well-known/security.txt', SecurityTxtController::class)->name('admin.security-txt');
