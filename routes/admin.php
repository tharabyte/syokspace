<?php

use App\Http\Controllers\Admin\WelcomeController;
use Illuminate\Support\Facades\Route;

/*
| The admin panel. Inertia pages on the `admin` session guard, kept separate from the
| user guard both ways. No SSR: it is behind a login and never crawled.
*/

Route::get('/', WelcomeController::class)->name('admin.home');
