<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use Inertia\Response;

class WelcomeController extends Controller
{
    public function __invoke(): Response
    {
        return inertia('welcome/Index');
    }
}
