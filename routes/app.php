<?php

use App\Http\Controllers\App\WelcomeController;
use Illuminate\Support\Facades\Route;

/*
| The user app. Inertia pages on the `web` session guard. A route returns a page and
| a write returns a redirect, so nothing here carries an `/api` prefix.
*/

Route::get('/', WelcomeController::class)->name('app.home');
