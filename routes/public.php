<?php

use App\Http\Controllers\Public\HomeController;
use App\Http\Controllers\Public\PricingController;
use Illuminate\Support\Facades\Route;

/*
| The apex: marketing, public walls, the jobs directory and policy pages. Inertia
| pages, server-rendered, no auth and no session. This is the only domain we render on
| the server, because it is the only one that gets crawled.
*/

Route::get('/', HomeController::class)->name('public.home');
Route::get('/pricing', PricingController::class)->name('public.pricing');
