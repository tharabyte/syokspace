<?php

use App\Http\Controllers\Public\ForOrganizationsController;
use App\Http\Controllers\Public\HomeController;
use App\Http\Controllers\Public\HowItWorksController;
use App\Http\Controllers\Public\PricingController;
use App\Http\Controllers\SecurityTxtController;
use Illuminate\Support\Facades\Route;

/*
| The apex: marketing, public walls, the jobs directory and policy pages. Inertia
| pages, server-rendered, no auth and no session. This is the only domain we render on
| the server, because it is the only one that gets crawled.
*/

Route::get('/', HomeController::class)->name('public.home');
Route::get('/how-it-works', HowItWorksController::class)->name('public.how-it-works');
Route::get('/for-organizations', ForOrganizationsController::class)->name('public.for-organizations');
Route::get('/pricing', PricingController::class)->name('public.pricing');

// RFC 9116 puts the file under /.well-known. The bare path is the legacy location and
// redirects, because researchers and scanners still try both.
Route::get('/.well-known/security.txt', SecurityTxtController::class)->name('public.security-txt');
Route::redirect('/security.txt', '/.well-known/security.txt', 301);
